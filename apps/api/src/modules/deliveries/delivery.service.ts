import {
  DELIVERY_STATUSES,
  ERROR_CODES,
  INTAKE_CHANNELS,
  MEMBERSHIP_STATUSES,
  ORGANIZATION_STATUSES,
  PACKAGE_PRIORITIES,
  PAYMENT_STATUSES,
  TENANT_ROLES,
  assertDeliveryTransition,
  bulkCsvRowSchema,
  haversineDistanceKm,
  type CancelDeliveryInput,
  type CreateApiKeyInput,
  type CreateDeliveryInput,
  type CustomerBookDeliveryInput,
  type CustomerOrderDto,
  type DeliveryDto,
  type DeliveryFilterQueryInput,
  type DeliveryQuoteInput,
  type ExternalIntakeDeliveryInput,
  type PublicTrackingDto,
  type RateDeliveryInput,
  type UpdateDeliveryStatusInput,
} from '@dispatchos/shared';
import type { RoutingAdapter } from '../../core/adapters/routing/routingAdapter.js';
import {
  NoopRealtimeEmitter,
  type RealtimeEmitter,
} from '../../core/realtime/socketGateway.js';
import type { AppEnv } from '../../core/config/env.js';
import {
  toApiKeyPublicDto,
  toCustomerOrderDto,
  toDeliveryDto,
  toPublicTrackingDto,
  type ApiKeyPublicDto,
} from '../../core/db/mappers.js';
import type {
  DeliveryRecord,
  Phase2Repositories,
  UserRecord,
} from '../../core/db/repositories/types.js';
import type { TenantContext } from '../../core/types/express.js';
import { AppError } from '../../core/utils/AppError.js';
import {
  encryptSecret,
  generateOpaqueToken,
  sha256Hex,
} from '../../core/utils/crypto.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { parseCsvToObjects } from './csvParser.js';

const DEFAULT_BASE_FEE_MINOR = 5000; // ₹50.00 fallback if outside active zones
const DEFAULT_PER_KM_FEE_MINOR = 1500; // ₹15.00/km fallback
const DEFAULT_SLA_MINUTES = 60;
const EXPRESS_MULTIPLIER = 1.35;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CSV_ROWS = 200;

export interface ComputedQuote {
  distanceKm: number;
  estimatedMinutes: number;
  routeSource: 'osrm' | 'haversine-fallback';
  zoneId: string | null;
  zoneName: string | null;
  hubId: string | null;
  hubName: string | null;
  baseMinor: number;
  distanceMinor: number;
  expressSurchargeMinor: number;
  totalMinor: number;
  currency: string;
  slaMinutes: number;
}

export interface BulkCsvErrorItem {
  rowNumber: number;
  externalReferenceId?: string;
  errors: string[];
}

export interface BulkCsvResult {
  totalRows: number;
  createdCount: number;
  failedCount: number;
  mode: 'partial' | 'atomic';
  created: DeliveryDto[];
  errors: BulkCsvErrorItem[];
}

export interface PublicOrgListItem {
  id: string;
  name: string;
  slug: string;
  organizationType: string;
  currency: string;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

export class DeliveryService {
  private readonly env: AppEnv;
  private readonly repos: Phase2Repositories;
  private readonly routing: RoutingAdapter;
  private readonly realtime: RealtimeEmitter;
  private readonly onPickedUpOrTransit?: (delivery: DeliveryRecord) => Promise<void>;

  constructor(options: {
    env: AppEnv;
    repos: Phase2Repositories;
    routing: RoutingAdapter;
    realtime?: RealtimeEmitter;
    onPickedUpOrTransit?: (delivery: DeliveryRecord) => Promise<void>;
  }) {
    this.env = options.env;
    this.repos = options.repos;
    this.routing = options.routing;
    this.realtime = options.realtime ?? new NoopRealtimeEmitter();
    this.onPickedUpOrTransit = options.onPickedUpOrTransit;
  }

  public async listPublicOrganizations(): Promise<PublicOrgListItem[]> {
    const result = await this.repos.organizations.listAll({
      page: 1,
      limit: 50,
      status: ORGANIZATION_STATUSES.ACTIVE,
    });
    return result.items.map((org) => ({
      id: org.id,
      name: org.name,
      slug: org.slug,
      organizationType: org.organizationType,
      currency: org.settings.currency,
    }));
  }

  private async resolveHubForPoint(
    organizationId: string,
    point: [number, number],
    preferredHubId?: string | null,
    preferredHubCode?: string | null
  ) {
    if (preferredHubId) {
      const hub = await this.repos.hubs.findByOrgAndId(organizationId, preferredHubId);
      if (!hub) {
        throw new AppError({
          code: ERROR_CODES.HUB_NOT_FOUND,
          message: 'Specified hub was not found in this organization',
        });
      }
      return hub;
    }

    if (preferredHubCode) {
      const hub = await this.repos.hubs.findByOrgAndCode(
        organizationId,
        preferredHubCode
      );
      if (!hub) {
        throw new AppError({
          code: ERROR_CODES.HUB_NOT_FOUND,
          message: `Hub code "${preferredHubCode}" was not found in this organization`,
        });
      }
      return hub;
    }

    const activeHubs = await this.repos.hubs.listByOrganization({
      organizationId,
      page: 1,
      limit: 50,
      isActive: true,
    });
    if (activeHubs.items.length === 0) {
      throw new AppError({
        code: ERROR_CODES.HUB_NOT_FOUND,
        message: 'Organization has no active dispatch hubs configured yet',
      });
    }

    let nearest = activeHubs.items[0]!;
    let minDist = haversineDistanceKm(point, nearest.location.coordinates);
    for (let i = 1; i < activeHubs.items.length; i += 1) {
      const candidate = activeHubs.items[i]!;
      const dist = haversineDistanceKm(point, candidate.location.coordinates);
      if (dist < minDist) {
        minDist = dist;
        nearest = candidate;
      }
    }
    return nearest;
  }

  public async computeQuoteForOrg(params: {
    organizationId: string;
    currency: string;
    pickupCoords: [number, number];
    dropoffCoords: [number, number];
    priority: 'STANDARD' | 'EXPRESS';
    preferredHubId?: string | null;
  }): Promise<ComputedQuote> {
    const [zoneFromPickup, route] = await Promise.all([
      this.repos.zones.findContainingPoint(params.organizationId, params.pickupCoords),
      this.routing.getRoute(params.pickupCoords, params.dropoffCoords),
    ]);
    const matchedZone =
      zoneFromPickup ??
      (await this.repos.zones.findContainingPoint(
        params.organizationId,
        params.dropoffCoords
      ));

    const hub = await this.resolveHubForPoint(
      params.organizationId,
      params.pickupCoords,
      params.preferredHubId ?? matchedZone?.hubId ?? null
    ).catch(() => null);

    const baseMinor = matchedZone?.baseFeeMinor ?? DEFAULT_BASE_FEE_MINOR;
    const perKmMinor = matchedZone?.perKmFeeMinor ?? DEFAULT_PER_KM_FEE_MINOR;
    const distanceMinor = Math.round(route.distanceKm * perKmMinor);
    const subtotalMinor = baseMinor + distanceMinor;
    const expressSurchargeMinor =
      params.priority === PACKAGE_PRIORITIES.EXPRESS
        ? Math.round(subtotalMinor * (EXPRESS_MULTIPLIER - 1))
        : 0;
    const totalMinor = subtotalMinor + expressSurchargeMinor;

    const rawSla = matchedZone?.slaMinutes ?? DEFAULT_SLA_MINUTES;
    const slaMinutes =
      params.priority === PACKAGE_PRIORITIES.EXPRESS
        ? Math.max(20, Math.round(rawSla * 0.75))
        : rawSla;

    return {
      distanceKm: route.distanceKm,
      estimatedMinutes: route.durationMinutes,
      routeSource: route.source,
      zoneId: matchedZone?.id ?? null,
      zoneName: matchedZone?.name ?? null,
      hubId: hub?.id ?? null,
      hubName: hub?.name ?? null,
      baseMinor,
      distanceMinor,
      expressSurchargeMinor,
      totalMinor,
      currency: params.currency,
      slaMinutes,
    };
  }

  public async getQuote(
    input: DeliveryQuoteInput,
    tenant?: TenantContext
  ): Promise<ComputedQuote> {
    let orgId = tenant?.organizationId ?? null;
    let currency = tenant?.organization.settings.currency ?? 'INR';

    if (input.organizationSlug) {
      const org = await this.repos.organizations.findBySlug(input.organizationSlug);
      if (!org || org.status !== ORGANIZATION_STATUSES.ACTIVE) {
        throw new AppError({
          code: ERROR_CODES.ORGANIZATION_NOT_FOUND,
          message: `Active organization "${input.organizationSlug}" was not found`,
        });
      }
      orgId = org.id;
      currency = org.settings.currency;
    }

    if (!orgId) {
      const route = await this.routing.getRoute(
        input.pickupLocation.coordinates,
        input.dropoffLocation.coordinates
      );
      const distanceMinor = Math.round(route.distanceKm * DEFAULT_PER_KM_FEE_MINOR);
      const subtotal = DEFAULT_BASE_FEE_MINOR + distanceMinor;
      const expressSurchargeMinor =
        input.priority === PACKAGE_PRIORITIES.EXPRESS
          ? Math.round(subtotal * (EXPRESS_MULTIPLIER - 1))
          : 0;
      return {
        distanceKm: route.distanceKm,
        estimatedMinutes: route.durationMinutes,
        routeSource: route.source,
        zoneId: null,
        zoneName: null,
        hubId: null,
        hubName: null,
        baseMinor: DEFAULT_BASE_FEE_MINOR,
        distanceMinor,
        expressSurchargeMinor,
        totalMinor: subtotal + expressSurchargeMinor,
        currency,
        slaMinutes:
          input.priority === PACKAGE_PRIORITIES.EXPRESS
            ? Math.round(DEFAULT_SLA_MINUTES * 0.75)
            : DEFAULT_SLA_MINUTES,
      };
    }

    return this.computeQuoteForOrg({
      organizationId: orgId,
      currency,
      pickupCoords: input.pickupLocation.coordinates,
      dropoffCoords: input.dropoffLocation.coordinates,
      priority: input.priority,
    });
  }

  private async persistNewDelivery(params: {
    organizationId: string;
    hubId: string;
    zoneId: string | null;
    customerId: string | null;
    intakeChannel: 'DASHBOARD' | 'CUSTOMER_PORTAL' | 'EXTERNAL_API';
    externalReferenceId: string | null;
    pickup: CreateDeliveryInput['pickup'];
    dropoff: CreateDeliveryInput['dropoff'];
    pkg: CreateDeliveryInput['package'];
    paymentMethod: 'PREPAID' | 'COD';
    quote: ComputedQuote;
    actorId: string | null;
    actorRole: string;
  }): Promise<DeliveryRecord> {
    if (params.externalReferenceId) {
      const duplicate = await this.repos.deliveries.findByOrgAndExternalRef(
        params.organizationId,
        params.externalReferenceId
      );
      if (duplicate) {
        throw new AppError({
          code: ERROR_CODES.DUPLICATE_EXTERNAL_REFERENCE,
          message: `Delivery with externalReferenceId "${params.externalReferenceId}" already exists`,
        });
      }
    }

    const now = new Date();
    const slaDeadlineAt = new Date(now.getTime() + params.quote.slaMinutes * 60_000);
    const trackingToken = generateOpaqueToken(24);

    return this.repos.runInTransaction(async (session) => {
      const created = await this.repos.deliveries.create(
        {
          organizationId: params.organizationId,
          hubId: params.hubId,
          zoneId: params.zoneId,
          customerId: params.customerId,
          intakeChannel: params.intakeChannel,
          trackingToken,
          externalReferenceId: params.externalReferenceId,
          pickup: {
            ...params.pickup,
            contactEmail: params.pickup.contactEmail ?? null,
          },
          dropoff: {
            ...params.dropoff,
            contactEmail: params.dropoff.contactEmail ?? null,
          },
          package: params.pkg,
          pricing: {
            baseMinor: params.quote.baseMinor,
            distanceMinor: params.quote.distanceMinor,
            totalMinor: params.quote.totalMinor,
            currency: params.quote.currency,
            distanceKm: params.quote.distanceKm,
            estimatedMinutes: params.quote.estimatedMinutes,
          },
          paymentMethod: params.paymentMethod,
          paymentStatus: PAYMENT_STATUSES.PENDING,
          deliveryStatus: DELIVERY_STATUSES.QUEUED,
          assignedDriverId: null,
          slaDeadlineAt,
          deliveredAt: null,
          statusHistory: [
            {
              from: null,
              to: DELIVERY_STATUSES.CREATED,
              actorId: params.actorId,
              actorRole: params.actorRole,
              reason: `Created via ${params.intakeChannel}`,
              timestamp: now,
            },
            {
              from: DELIVERY_STATUSES.CREATED,
              to: DELIVERY_STATUSES.QUEUED,
              actorId: params.actorId,
              actorRole: 'SYSTEM',
              reason: 'Queued for dispatch',
              timestamp: now,
            },
          ],
          rating: null,
        },
        session
      );

      await this.repos.subscriptions.incrementDeliveriesCount(
        params.organizationId,
        1,
        session
      );

      await this.repos.outboxEvents.append(
        {
          organizationId: params.organizationId,
          eventType: 'delivery.created',
          aggregateType: 'Delivery',
          aggregateId: created.id,
          payload: {
            deliveryId: created.id,
            hubId: created.hubId,
            zoneId: created.zoneId,
            intakeChannel: created.intakeChannel,
            deliveryStatus: created.deliveryStatus,
            trackingToken: created.trackingToken,
            externalReferenceId: created.externalReferenceId,
          },
        },
        session
      );

      this.realtime.emitDeliveryCreated({
        organizationId: params.organizationId,
        hubId: created.hubId,
        deliveryId: created.id,
        deliveryStatus: created.deliveryStatus,
        priority: created.package.priority,
      });

      return created;
    });
  }

  public async createDashboardDelivery(
    tenant: TenantContext,
    actorUser: UserRecord,
    input: CreateDeliveryInput
  ): Promise<DeliveryDto> {
    if (
      input.hubId &&
      tenant.role === TENANT_ROLES.HUB_MANAGER &&
      !tenant.hubIds.includes(input.hubId)
    ) {
      throw new AppError({
        code: ERROR_CODES.HUB_SCOPE_DENIED,
        message: 'Cannot create delivery for a hub outside your assigned scope',
      });
    }

    const quote = await this.computeQuoteForOrg({
      organizationId: tenant.organizationId,
      currency: tenant.organization.settings.currency,
      pickupCoords: input.pickup.location.coordinates,
      dropoffCoords: input.dropoff.location.coordinates,
      priority: input.package.priority,
      preferredHubId: input.hubId ?? null,
    });

    const hub = await this.resolveHubForPoint(
      tenant.organizationId,
      input.pickup.location.coordinates,
      input.hubId ?? quote.hubId
    );
    if (
      tenant.role === TENANT_ROLES.HUB_MANAGER &&
      !tenant.hubIds.includes(hub.id)
    ) {
      throw new AppError({
        code: ERROR_CODES.HUB_SCOPE_DENIED,
        message: 'Resolved hub is outside your assigned scope',
      });
    }

    const created = await this.persistNewDelivery({
      organizationId: tenant.organizationId,
      hubId: hub.id,
      zoneId: quote.zoneId,
      customerId: null,
      intakeChannel: INTAKE_CHANNELS.DASHBOARD,
      externalReferenceId: input.externalReferenceId ?? null,
      pickup: input.pickup,
      dropoff: input.dropoff,
      pkg: input.package,
      paymentMethod: input.paymentMethod,
      quote,
      actorId: actorUser.id,
      actorRole: tenant.role,
    });

    return toDeliveryDto(created);
  }

  public async bookCustomerDelivery(
    actorUser: UserRecord,
    input: CustomerBookDeliveryInput
  ): Promise<CustomerOrderDto> {
    const org = await this.repos.organizations.findBySlug(input.organizationSlug);
    if (!org || org.status !== ORGANIZATION_STATUSES.ACTIVE) {
      throw new AppError({
        code: ERROR_CODES.ORGANIZATION_NOT_FOUND,
        message: `Active organization "${input.organizationSlug}" was not found`,
      });
    }

    // Ensure CUSTOMER membership exists for this org (single source of truth per DATABASE_DESIGN.md)
    const existingMembership = await this.repos.memberships.findByOrgAndUser(
      org.id,
      actorUser.id
    );
    if (
      existingMembership &&
      existingMembership.status === MEMBERSHIP_STATUSES.SUSPENDED
    ) {
      throw new AppError({
        code: ERROR_CODES.TENANT_MEMBERSHIP_INACTIVE,
        message: 'Your access to this organization is currently suspended',
      });
    }
    if (!existingMembership) {
      await this.repos.memberships.create({
        organizationId: org.id,
        userId: actorUser.id,
        role: TENANT_ROLES.CUSTOMER,
        status: MEMBERSHIP_STATUSES.ACTIVE,
        hubIds: [],
        invitedBy: actorUser.id,
        inviteEmail: null,
        inviteTokenHash: null,
        inviteExpiresAt: null,
        joinedAt: new Date(),
      });
    }

    const quote = await this.computeQuoteForOrg({
      organizationId: org.id,
      currency: org.settings.currency,
      pickupCoords: input.pickup.location.coordinates,
      dropoffCoords: input.dropoff.location.coordinates,
      priority: input.package.priority,
    });
    const hub = await this.resolveHubForPoint(
      org.id,
      input.pickup.location.coordinates,
      quote.hubId
    );

    const created = await this.persistNewDelivery({
      organizationId: org.id,
      hubId: hub.id,
      zoneId: quote.zoneId,
      customerId: actorUser.id,
      intakeChannel: INTAKE_CHANNELS.CUSTOMER_PORTAL,
      externalReferenceId: null,
      pickup: input.pickup,
      dropoff: input.dropoff,
      pkg: input.package,
      paymentMethod: input.paymentMethod,
      quote,
      actorId: actorUser.id,
      actorRole: TENANT_ROLES.CUSTOMER,
    });

    return toCustomerOrderDto(created);
  }

  public async bulkImportCsv(
    tenant: TenantContext,
    actorUser: UserRecord,
    params: { csvText: string; hubId?: string; mode?: 'partial' | 'atomic' }
  ): Promise<BulkCsvResult> {
    const mode = params.mode ?? 'partial';
    const rawRows = parseCsvToObjects(params.csvText);
    if (rawRows.length === 0) {
      throw new AppError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'CSV contains no data rows',
      });
    }
    if (rawRows.length > MAX_CSV_ROWS) {
      throw new AppError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: `CSV import is limited to ${MAX_CSV_ROWS} rows per batch`,
      });
    }

    const validated: Array<{
      rowNumber: number;
      data: ReturnType<typeof bulkCsvRowSchema.parse>;
    }> = [];
    const errors: BulkCsvErrorItem[] = [];

    for (const row of rawRows) {
      const parsed = bulkCsvRowSchema.safeParse(row.values);
      if (!parsed.success) {
        errors.push({
          rowNumber: row.rowNumber,
          externalReferenceId: row.values['externalReferenceId'],
          errors: parsed.error.issues.map(
            (issue) => `${issue.path.join('.') || 'row'}: ${issue.message}`
          ),
        });
      } else {
        validated.push({ rowNumber: row.rowNumber, data: parsed.data });
      }
    }

    if (mode === 'atomic' && errors.length > 0) {
      return {
        totalRows: rawRows.length,
        createdCount: 0,
        failedCount: errors.length,
        mode,
        created: [],
        errors,
      };
    }

    const created: DeliveryDto[] = [];
    for (const item of validated) {
      const r = item.data;
      try {
        const dto = await this.createDashboardDelivery(tenant, actorUser, {
          hubId: params.hubId,
          externalReferenceId: r.externalReferenceId || undefined,
          pickup: {
            address: r.pickupAddress,
            contactName: r.pickupContactName,
            contactPhone: r.pickupContactPhone,
            location: {
              type: 'Point',
              coordinates: [r.pickupLng, r.pickupLat],
            },
          },
          dropoff: {
            address: r.dropoffAddress,
            contactName: r.dropoffContactName,
            contactPhone: r.dropoffContactPhone,
            contactEmail: r.dropoffContactEmail ?? null,
            location: {
              type: 'Point',
              coordinates: [r.dropoffLng, r.dropoffLat],
            },
          },
          package: {
            description: r.packageDescription,
            weightKg: r.weightKg,
            priority: r.priority,
          },
          paymentMethod: r.paymentMethod,
        });
        created.push(dto);
      } catch (err) {
        errors.push({
          rowNumber: item.rowNumber,
          externalReferenceId: r.externalReferenceId,
          errors: [err instanceof Error ? err.message : 'Failed to create row'],
        });
      }
    }

    return {
      totalRows: rawRows.length,
      createdCount: created.length,
      failedCount: errors.length,
      mode,
      created,
      errors,
    };
  }

  public async ingestExternalDelivery(params: {
    rawApiKey: string | undefined;
    idempotencyKey: string | undefined;
    input: ExternalIntakeDeliveryInput;
    requestId: string;
  }): Promise<{ statusCode: number; body: Record<string, unknown>; replayed: boolean }> {
    if (!params.rawApiKey || params.rawApiKey.trim().length < 16) {
      throw new AppError({
        code: ERROR_CODES.AUTH_UNAUTHORIZED,
        message: 'Valid x-api-key header is required',
      });
    }
    if (!params.idempotencyKey || params.idempotencyKey.trim().length < 4) {
      throw new AppError({
        code: ERROR_CODES.IDEMPOTENCY_KEY_REQUIRED,
        message: 'idempotency-key header (min 4 chars) is required',
      });
    }

    const keyHash = sha256Hex(params.rawApiKey.trim());
    const apiKey = await this.repos.apiKeys.findActiveByKeyHash(keyHash);
    if (!apiKey) {
      throw new AppError({
        code: ERROR_CODES.AUTH_UNAUTHORIZED,
        message: 'Invalid or revoked API key',
      });
    }
    if (!apiKey.scopes.includes('deliveries:write')) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: 'API key lacks deliveries:write scope',
      });
    }

    const org = await this.repos.organizations.findById(apiKey.organizationId);
    if (!org || org.status === ORGANIZATION_STATUSES.SUSPENDED) {
      throw new AppError({
        code: ERROR_CODES.TENANT_ORG_SUSPENDED,
        message: 'Organization is suspended or unavailable',
      });
    }

    const scope = `api:${org.id}`;
    const trimmedKey = params.idempotencyKey.trim();
    const requestHash = sha256Hex(stableStringify(params.input));

    const cached = await this.repos.idempotencyKeys.find(scope, trimmedKey);
    if (cached) {
      if (cached.requestHash !== requestHash) {
        throw new AppError({
          code: ERROR_CODES.IDEMPOTENCY_PAYLOAD_MISMATCH,
          message:
            'idempotency-key was already used with a different request payload',
        });
      }
      return {
        statusCode: cached.responseStatus,
        body: cached.responseBody,
        replayed: true,
      };
    }

    const quote = await this.computeQuoteForOrg({
      organizationId: org.id,
      currency: org.settings.currency,
      pickupCoords: params.input.pickup.location.coordinates,
      dropoffCoords: params.input.dropoff.location.coordinates,
      priority: params.input.package.priority,
    });
    const hub = await this.resolveHubForPoint(
      org.id,
      params.input.pickup.location.coordinates,
      quote.hubId,
      params.input.hubCode ?? null
    );

    const created = await this.persistNewDelivery({
      organizationId: org.id,
      hubId: hub.id,
      zoneId: quote.zoneId,
      customerId: null,
      intakeChannel: INTAKE_CHANNELS.EXTERNAL_API,
      externalReferenceId: params.input.externalReferenceId,
      pickup: params.input.pickup,
      dropoff: params.input.dropoff,
      pkg: params.input.package,
      paymentMethod: params.input.paymentMethod,
      quote,
      actorId: null,
      actorRole: 'EXTERNAL_API',
    });

    await this.repos.apiKeys.touchLastUsed(apiKey.id, new Date());

    const dto = toDeliveryDto(created);
    const body = {
      success: true,
      message: 'Delivery ingested via External API',
      data: dto,
      meta: { requestId: params.requestId },
    };

    await this.repos.idempotencyKeys.save({
      scope,
      key: trimmedKey,
      requestHash,
      responseStatus: 201,
      responseBody: body,
      expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
    });

    return { statusCode: 201, body, replayed: false };
  }

  public async listDeliveries(
    tenant: TenantContext,
    actorUser: UserRecord,
    query: DeliveryFilterQueryInput
  ): Promise<{ items: DeliveryDto[]; total: number }> {
    let assignedDriverId: string | undefined;
    let customerId: string | undefined;
    let allowedHubIds: string[] | undefined;

    if (tenant.role === TENANT_ROLES.CUSTOMER) {
      customerId = actorUser.id;
    } else if (tenant.role === TENANT_ROLES.DELIVERY_PARTNER) {
      const driver = await this.repos.drivers.findByOrgAndUser(
        tenant.organizationId,
        actorUser.id
      );
      if (!driver) return { items: [], total: 0 };
      assignedDriverId = driver.id;
    } else if (tenant.role === TENANT_ROLES.HUB_MANAGER) {
      allowedHubIds = tenant.hubIds;
      if (query.hubId && !tenant.hubIds.includes(query.hubId)) {
        throw new AppError({
          code: ERROR_CODES.HUB_SCOPE_DENIED,
          message: 'Hub is outside your assigned scope',
        });
      }
    }

    const result = await this.repos.deliveries.listByScope({
      organizationId: tenant.organizationId,
      allowedHubIds,
      assignedDriverId,
      customerId,
      status: query.status,
      paymentStatus: query.paymentStatus,
      hubId: query.hubId,
      driverId: query.driverId,
      search: query.search,
      fromDate: query.fromDate ? new Date(query.fromDate) : undefined,
      toDate: query.toDate ? new Date(query.toDate) : undefined,
      page: query.page,
      limit: query.limit,
    });

    return { items: result.items.map(toDeliveryDto), total: result.total };
  }

  public async listMyCustomerOrders(
    actorUser: UserRecord,
    page: number,
    limit: number
  ): Promise<{ items: CustomerOrderDto[]; total: number }> {
    const result = await this.repos.deliveries.listByScope({
      customerId: actorUser.id,
      page,
      limit,
    });
    return {
      items: result.items.map(toCustomerOrderDto),
      total: result.total,
    };
  }

  private async getScopedDeliveryOrThrow(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string
  ): Promise<DeliveryRecord> {
    const delivery = await this.repos.deliveries.findByOrgAndId(
      tenant.organizationId,
      deliveryId
    );
    if (!delivery) {
      throw new AppError({
        code: ERROR_CODES.DELIVERY_NOT_FOUND,
        message: 'Delivery not found',
      });
    }

    if (
      tenant.role === TENANT_ROLES.CUSTOMER &&
      delivery.customerId !== actorUser.id
    ) {
      throw new AppError({
        code: ERROR_CODES.DELIVERY_NOT_FOUND,
        message: 'Delivery not found',
      });
    }

    if (tenant.role === TENANT_ROLES.DELIVERY_PARTNER) {
      const driver = await this.repos.drivers.findByOrgAndUser(
        tenant.organizationId,
        actorUser.id
      );
      if (!driver || delivery.assignedDriverId !== driver.id) {
        throw new AppError({
          code: ERROR_CODES.DELIVERY_NOT_FOUND,
          message: 'Delivery not found',
        });
      }
    }

    if (
      tenant.role === TENANT_ROLES.HUB_MANAGER &&
      !tenant.hubIds.includes(delivery.hubId)
    ) {
      throw new AppError({
        code: ERROR_CODES.HUB_SCOPE_DENIED,
        message: 'Delivery belongs to a hub outside your assigned scope',
      });
    }

    return delivery;
  }

  public async getDeliveryById(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string
  ): Promise<DeliveryDto> {
    const delivery = await this.getScopedDeliveryOrThrow(
      tenant,
      actorUser,
      deliveryId
    );
    return toDeliveryDto(delivery);
  }

  public async updateStatus(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string,
    input: UpdateDeliveryStatusInput
  ): Promise<DeliveryDto> {
    const delivery = await this.getScopedDeliveryOrThrow(
      tenant,
      actorUser,
      deliveryId
    );
    assertDeliveryTransition(delivery.deliveryStatus, input.toStatus);

    const now = new Date();
    const updated = await this.repos.runInTransaction(async (session) => {
      const next = await this.repos.deliveries.transitionStatus({
        organizationId: tenant.organizationId,
        deliveryId: delivery.id,
        expectedCurrentStatus: delivery.deliveryStatus,
        toStatus: input.toStatus,
        historyEntry: {
          from: delivery.deliveryStatus,
          to: input.toStatus,
          actorId: actorUser.id,
          actorRole: tenant.role,
          reason: input.reason ?? null,
          timestamp: now,
        },
        session,
      });
      if (!next) {
        throw new AppError({
          code: ERROR_CODES.INVALID_STATE_TRANSITION,
          message: 'Delivery status was concurrently modified; please retry',
        });
      }
      await this.repos.outboxEvents.append(
        {
          organizationId: tenant.organizationId,
          eventType: 'delivery.status_updated',
          aggregateType: 'Delivery',
          aggregateId: next.id,
          payload: {
            deliveryId: next.id,
            fromStatus: delivery.deliveryStatus,
            toStatus: next.deliveryStatus,
            trackingToken: next.trackingToken,
          },
        },
        session
      );
      return next;
    });

    this.realtime.emitDeliveryStatusUpdated({
      organizationId: tenant.organizationId,
      hubId: updated.hubId,
      deliveryId: updated.id,
      trackingToken: updated.trackingToken,
      from: delivery.deliveryStatus,
      to: updated.deliveryStatus,
      assignedDriverId: updated.assignedDriverId,
      timestamp: now.toISOString(),
    });

    if (
      (updated.deliveryStatus === DELIVERY_STATUSES.PICKED_UP ||
        updated.deliveryStatus === DELIVERY_STATUSES.IN_TRANSIT ||
        updated.deliveryStatus === DELIVERY_STATUSES.ARRIVED) &&
      this.onPickedUpOrTransit
    ) {
      await this.onPickedUpOrTransit(updated).catch(() => {});
    }

    return toDeliveryDto(updated);
  }

  public async cancelDelivery(
    tenant: TenantContext | undefined,
    actorUser: UserRecord,
    deliveryId: string,
    input: CancelDeliveryInput
  ): Promise<DeliveryDto> {
    const delivery = tenant
      ? await this.getScopedDeliveryOrThrow(tenant, actorUser, deliveryId)
      : await this.repos.deliveries.findByCustomerAndId(actorUser.id, deliveryId);

    if (!delivery) {
      throw new AppError({
        code: ERROR_CODES.DELIVERY_NOT_FOUND,
        message: 'Delivery not found',
      });
    }

    assertDeliveryTransition(delivery.deliveryStatus, DELIVERY_STATUSES.CANCELLED);

    const now = new Date();
    const updated = await this.repos.runInTransaction(async (session) => {
      const next = await this.repos.deliveries.transitionStatus({
        organizationId: delivery.organizationId,
        deliveryId: delivery.id,
        expectedCurrentStatus: delivery.deliveryStatus,
        toStatus: DELIVERY_STATUSES.CANCELLED,
        historyEntry: {
          from: delivery.deliveryStatus,
          to: DELIVERY_STATUSES.CANCELLED,
          actorId: actorUser.id,
          actorRole: tenant?.role ?? TENANT_ROLES.CUSTOMER,
          reason: input.reason,
          timestamp: now,
        },
        session,
      });
      if (!next) {
        throw new AppError({
          code: ERROR_CODES.INVALID_STATE_TRANSITION,
          message: 'Delivery cannot be cancelled in its current state',
        });
      }
      await this.repos.outboxEvents.append(
        {
          organizationId: delivery.organizationId,
          eventType: 'delivery.cancelled',
          aggregateType: 'Delivery',
          aggregateId: next.id,
          payload: {
            deliveryId: next.id,
            reason: input.reason,
            trackingToken: next.trackingToken,
          },
        },
        session
      );
      return next;
    });

    this.realtime.emitDeliveryStatusUpdated({
      organizationId: delivery.organizationId,
      hubId: updated.hubId,
      deliveryId: updated.id,
      trackingToken: updated.trackingToken,
      from: delivery.deliveryStatus,
      to: updated.deliveryStatus,
      assignedDriverId: updated.assignedDriverId,
      timestamp: now.toISOString(),
    });

    return toDeliveryDto(updated);
  }

  public async rateDelivery(
    actorUser: UserRecord,
    deliveryId: string,
    input: RateDeliveryInput
  ): Promise<CustomerOrderDto> {
    const delivery = await this.repos.deliveries.findByCustomerAndId(
      actorUser.id,
      deliveryId
    );
    if (!delivery) {
      throw new AppError({
        code: ERROR_CODES.DELIVERY_NOT_FOUND,
        message: 'Delivery not found',
      });
    }
    if (delivery.deliveryStatus !== DELIVERY_STATUSES.DELIVERED) {
      throw new AppError({
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
        message: 'Only delivered orders can be rated',
      });
    }
    const updated = await this.repos.deliveries.setRating({
      customerId: actorUser.id,
      deliveryId: delivery.id,
      rating: {
        score: input.score,
        comment: input.comment,
        ratedAt: new Date(),
      },
    });
    if (!updated) {
      throw new AppError({
        code: ERROR_CODES.DELIVERY_NOT_FOUND,
        message: 'Delivery not found',
      });
    }
    return toCustomerOrderDto(updated);
  }

  public async getPublicTracking(trackingToken: string): Promise<PublicTrackingDto> {
    const delivery = await this.repos.deliveries.findByTrackingToken(trackingToken);
    if (!delivery) {
      throw new AppError({
        code: ERROR_CODES.DELIVERY_NOT_FOUND,
        message: 'Tracking link not found',
      });
    }
    const org = await this.repos.organizations.findById(delivery.organizationId);

    let driverSummary: Parameters<typeof toPublicTrackingDto>[0]['driverSummary'] = null;
    if (delivery.assignedDriverId) {
      const driver = await this.repos.drivers.findByOrgAndId(
        delivery.organizationId,
        delivery.assignedDriverId
      );
      if (driver) {
        const [driverUser, vehicle] = await Promise.all([
          this.repos.users.findById(driver.userId),
          driver.vehicleId
            ? this.repos.vehicles.findByOrgAndId(delivery.organizationId, driver.vehicleId)
            : Promise.resolve(null),
        ]);
        driverSummary = {
          firstName: driverUser?.firstName ?? 'Driver',
          phone: driverUser?.phoneNumber ?? '',
          vehicleType: vehicle?.type ?? null,
          currentLocation: driver.currentLocation,
        };
      }
    }

    return toPublicTrackingDto({
      delivery,
      organizationName: org?.name ?? 'DispatchOS Partner',
      driverSummary,
    });
  }

  // ---------------------------------------------------------------------------
  // Tenant API Keys (External Merchant Intake)
  // ---------------------------------------------------------------------------
  public async listApiKeys(tenant: TenantContext): Promise<ApiKeyPublicDto[]> {
    const keys = await this.repos.apiKeys.listByOrganization(tenant.organizationId);
    return keys.map(toApiKeyPublicDto);
  }

  public async createApiKey(
    tenant: TenantContext,
    actorUser: UserRecord,
    input: CreateApiKeyInput,
    meta: RequestMeta
  ): Promise<{ apiKey: ApiKeyPublicDto; rawKey: string; webhookSecret: string | null }> {
    const prefix = generateOpaqueToken(4).replace(/[^a-zA-Z0-9]/g, 'x').slice(0, 6);
    const rawKey = `dsk_live_${prefix}_${generateOpaqueToken(24)}`;
    const keyHash = sha256Hex(rawKey);
    const webhookSecret = input.webhookUrl ? `whsec_${generateOpaqueToken(24)}` : null;
    const webhookSecretEncrypted = webhookSecret
      ? encryptSecret(webhookSecret, this.env.OTP_ENCRYPTION_KEY)
      : null;

    const record = await this.repos.apiKeys.create({
      organizationId: tenant.organizationId,
      name: input.name.trim(),
      keyPrefix: `dsk_live_${prefix}`,
      keyHash,
      scopes: input.scopes,
      webhookUrl: input.webhookUrl ?? null,
      webhookSecretEncrypted,
      lastUsedAt: null,
      revokedAt: null,
    });

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'API_KEY_CREATED',
      resourceType: 'ApiKey',
      resourceId: record.id,
      metadata: { name: record.name, keyPrefix: record.keyPrefix, scopes: record.scopes },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return {
      apiKey: toApiKeyPublicDto(record),
      rawKey,
      webhookSecret,
    };
  }

  public async revokeApiKey(
    tenant: TenantContext,
    actorUser: UserRecord,
    apiKeyId: string,
    meta: RequestMeta
  ): Promise<ApiKeyPublicDto> {
    const revoked = await this.repos.apiKeys.revoke(
      tenant.organizationId,
      apiKeyId,
      new Date()
    );
    if (!revoked) {
      throw new AppError({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Active API key not found in this organization',
      });
    }

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'API_KEY_REVOKED',
      resourceType: 'ApiKey',
      resourceId: revoked.id,
      metadata: { keyPrefix: revoked.keyPrefix },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return toApiKeyPublicDto(revoked);
  }
}
