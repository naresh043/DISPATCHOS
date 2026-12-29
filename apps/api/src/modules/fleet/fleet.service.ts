import {
  DRIVER_AVAILABILITY_STATUSES,
  ERROR_CODES,
  GLOBAL_ROLES,
  MEMBERSHIP_STATUSES,
  TENANT_ROLES,
  VEHICLE_STATUSES,
  type CreateDriverInput,
  type CreateHubInput,
  type CreateVehicleInput,
  type CreateZoneInput,
  type DeliveryZoneDto,
  type DriverDto,
  type DriversFilterQueryInput,
  type HubDto,
  type HubsFilterQueryInput,
  type OnboardDriverInput,
  type UpdateDriverAvailabilityInput,
  type UpdateDriverInput,
  type UpdateDriverMembershipStatusInput,
  type UpdateHubInput,
  type UpdateVehicleInput,
  type UpdateZoneInput,
  type VehicleDto,
  type VehiclesFilterQueryInput,
  type ZoneLookupResultDto,
  type ZonesFilterQueryInput,
} from '@dispatchos/shared';
import type { EmailService } from '../../core/adapters/email/emailService.js';
import type { AppEnv } from '../../core/config/env.js';
import {
  toDriverDto,
  toHubDto,
  toVehicleDto,
  toZoneDto,
} from '../../core/db/mappers.js';
import type {
  DriverRecord,
  Phase2Repositories,
  UserRecord,
} from '../../core/db/repositories/types.js';
import type { TenantContext } from '../../core/types/express.js';
import { AppError } from '../../core/utils/AppError.js';
import { generateOpaqueToken, hashPassword, sha256Hex } from '../../core/utils/crypto.js';
import type { RequestMeta } from '../auth/auth.service.js';

function getAllowedHubIds(tenant: TenantContext): string[] | undefined {
  if (tenant.role === TENANT_ROLES.HUB_MANAGER) {
    return tenant.hubIds;
  }
  return undefined;
}

function assertHubInScope(tenant: TenantContext, hubId: string): void {
  if (tenant.role === TENANT_ROLES.HUB_MANAGER && !tenant.hubIds.includes(hubId)) {
    throw new AppError({
      code: ERROR_CODES.HUB_SCOPE_DENIED,
      message: 'Access denied for hub outside your assigned scope',
    });
  }
}

export class FleetService {
  private readonly env: AppEnv;
  private readonly repos: Phase2Repositories;
  private readonly emailService: EmailService;

  constructor(options: {
    env: AppEnv;
    repos: Phase2Repositories;
    emailService: EmailService;
  }) {
    this.env = options.env;
    this.repos = options.repos;
    this.emailService = options.emailService;
  }

  private async enrichDriver(
    organizationId: string,
    driver: DriverRecord
  ): Promise<DriverDto> {
    const [user, hub, vehicle, membership] = await Promise.all([
      this.repos.users.findById(driver.userId),
      this.repos.hubs.findByOrgAndId(organizationId, driver.hubId),
      driver.vehicleId
        ? this.repos.vehicles.findByOrgAndId(organizationId, driver.vehicleId)
        : Promise.resolve(null),
      this.repos.memberships.findByOrgAndUser(organizationId, driver.userId),
    ]);

    return toDriverDto(driver, {
      user,
      hubName: hub?.name ?? 'Unknown hub',
      vehiclePlate: vehicle?.plateNumber ?? null,
      membershipStatus: membership?.status,
    });
  }

  // ---------------------------------------------------------------------------
  // Hubs
  // ---------------------------------------------------------------------------
  public async listHubs(
    tenant: TenantContext,
    query: HubsFilterQueryInput
  ): Promise<{ items: HubDto[]; total: number }> {
    const result = await this.repos.hubs.listByOrganization({
      organizationId: tenant.organizationId,
      page: query.page,
      limit: query.limit,
      allowedHubIds: getAllowedHubIds(tenant),
      isActive: query.isActive,
      search: query.search,
    });
    return { items: result.items.map(toHubDto), total: result.total };
  }

  public async getHub(tenant: TenantContext, hubId: string): Promise<HubDto> {
    const hub = await this.repos.hubs.findByOrgAndId(tenant.organizationId, hubId);
    if (!hub) {
      throw new AppError({
        code: ERROR_CODES.HUB_NOT_FOUND,
        message: 'Hub not found in this organization',
      });
    }
    assertHubInScope(tenant, hub.id);
    return toHubDto(hub);
  }

  public async createHub(
    tenant: TenantContext,
    actorUser: UserRecord,
    input: CreateHubInput,
    meta: RequestMeta
  ): Promise<HubDto> {
    const code = input.code.trim().toUpperCase();
    const existing = await this.repos.hubs.findByOrgAndCode(
      tenant.organizationId,
      code
    );
    if (existing) {
      throw new AppError({
        code: ERROR_CODES.DUPLICATE_RESOURCE,
        message: `Hub code "${code}" already exists in this organization`,
      });
    }

    const hub = await this.repos.hubs.create({
      organizationId: tenant.organizationId,
      name: input.name.trim(),
      code,
      address: input.address.trim(),
      location: input.location,
      serviceRadiusKm: input.serviceRadiusKm,
      isActive: input.isActive,
    });

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'HUB_CREATED',
      resourceType: 'Hub',
      resourceId: hub.id,
      metadata: { code: hub.code, name: hub.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return toHubDto(hub);
  }

  public async updateHub(
    tenant: TenantContext,
    actorUser: UserRecord,
    hubId: string,
    input: UpdateHubInput,
    meta: RequestMeta
  ): Promise<HubDto> {
    const existing = await this.repos.hubs.findByOrgAndId(
      tenant.organizationId,
      hubId
    );
    if (!existing) {
      throw new AppError({
        code: ERROR_CODES.HUB_NOT_FOUND,
        message: 'Hub not found in this organization',
      });
    }

    if (input.code && input.code.trim().toUpperCase() !== existing.code) {
      const conflict = await this.repos.hubs.findByOrgAndCode(
        tenant.organizationId,
        input.code
      );
      if (conflict && conflict.id !== existing.id) {
        throw new AppError({
          code: ERROR_CODES.DUPLICATE_RESOURCE,
          message: `Hub code "${input.code.trim().toUpperCase()}" already exists`,
        });
      }
    }

    const patch: Parameters<Phase2Repositories['hubs']['updateByOrgAndId']>[2] = {};
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.code !== undefined) patch.code = input.code.trim().toUpperCase();
    if (input.address !== undefined) patch.address = input.address.trim();
    if (input.location !== undefined) patch.location = input.location;
    if (input.serviceRadiusKm !== undefined) patch.serviceRadiusKm = input.serviceRadiusKm;
    if (input.isActive !== undefined) patch.isActive = input.isActive;

    const updated = await this.repos.hubs.updateByOrgAndId(
      tenant.organizationId,
      hubId,
      patch
    );
    if (!updated) {
      throw new AppError({
        code: ERROR_CODES.HUB_NOT_FOUND,
        message: 'Hub not found',
      });
    }

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'HUB_UPDATED',
      resourceType: 'Hub',
      resourceId: updated.id,
      metadata: { updatedFields: Object.keys(patch) },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return toHubDto(updated);
  }

  // ---------------------------------------------------------------------------
  // Delivery Zones
  // ---------------------------------------------------------------------------
  public async listZones(
    tenant: TenantContext,
    query: ZonesFilterQueryInput
  ): Promise<{ items: DeliveryZoneDto[]; total: number }> {
    if (query.hubId) {
      assertHubInScope(tenant, query.hubId);
    }
    const result = await this.repos.zones.listByOrganization({
      organizationId: tenant.organizationId,
      page: query.page,
      limit: query.limit,
      allowedHubIds: getAllowedHubIds(tenant),
      hubId: query.hubId,
      isActive: query.isActive,
    });
    return { items: result.items.map(toZoneDto), total: result.total };
  }

  public async lookupZoneByPoint(
    tenant: TenantContext,
    lat: number,
    lng: number
  ): Promise<ZoneLookupResultDto> {
    const point: [number, number] = [lng, lat];
    const zone = await this.repos.zones.findContainingPoint(
      tenant.organizationId,
      point
    );

    if (!zone) {
      return {
        matched: false,
        point: { type: 'Point', coordinates: point },
        zone: null,
        hub: null,
      };
    }

    if (
      tenant.role === TENANT_ROLES.HUB_MANAGER &&
      !tenant.hubIds.includes(zone.hubId)
    ) {
      return {
        matched: false,
        point: { type: 'Point', coordinates: point },
        zone: null,
        hub: null,
      };
    }

    const hub = await this.repos.hubs.findByOrgAndId(
      tenant.organizationId,
      zone.hubId
    );
    return {
      matched: true,
      point: { type: 'Point', coordinates: point },
      zone: toZoneDto(zone),
      hub: hub ? toHubDto(hub) : null,
    };
  }

  public async createZone(
    tenant: TenantContext,
    actorUser: UserRecord,
    input: CreateZoneInput,
    meta: RequestMeta
  ): Promise<DeliveryZoneDto> {
    const hub = await this.repos.hubs.findByOrgAndId(
      tenant.organizationId,
      input.hubId
    );
    if (!hub) {
      throw new AppError({
        code: ERROR_CODES.HUB_NOT_FOUND,
        message: 'Assigned hub not found in this organization',
      });
    }

    const zone = await this.repos.zones.create({
      organizationId: tenant.organizationId,
      hubId: input.hubId,
      name: input.name.trim(),
      geometry: input.geometry,
      baseFeeMinor: input.baseFeeMinor,
      perKmFeeMinor: input.perKmFeeMinor,
      slaMinutes: input.slaMinutes,
      isActive: input.isActive,
    });

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'ZONE_CREATED',
      resourceType: 'DeliveryZone',
      resourceId: zone.id,
      metadata: {
        hubId: zone.hubId,
        name: zone.name,
        slaMinutes: zone.slaMinutes,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return toZoneDto(zone);
  }

  public async updateZone(
    tenant: TenantContext,
    actorUser: UserRecord,
    zoneId: string,
    input: UpdateZoneInput,
    meta: RequestMeta
  ): Promise<DeliveryZoneDto> {
    const existing = await this.repos.zones.findByOrgAndId(
      tenant.organizationId,
      zoneId
    );
    if (!existing) {
      throw new AppError({
        code: ERROR_CODES.ZONE_NOT_FOUND,
        message: 'Delivery zone not found in this organization',
      });
    }

    if (input.hubId) {
      const hub = await this.repos.hubs.findByOrgAndId(
        tenant.organizationId,
        input.hubId
      );
      if (!hub) {
        throw new AppError({
          code: ERROR_CODES.HUB_NOT_FOUND,
          message: 'Target hub not found in this organization',
        });
      }
    }

    const patch: Parameters<Phase2Repositories['zones']['updateByOrgAndId']>[2] = {};
    if (input.hubId !== undefined) patch.hubId = input.hubId;
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.geometry !== undefined) patch.geometry = input.geometry;
    if (input.baseFeeMinor !== undefined) patch.baseFeeMinor = input.baseFeeMinor;
    if (input.perKmFeeMinor !== undefined) patch.perKmFeeMinor = input.perKmFeeMinor;
    if (input.slaMinutes !== undefined) patch.slaMinutes = input.slaMinutes;
    if (input.isActive !== undefined) patch.isActive = input.isActive;

    const updated = await this.repos.zones.updateByOrgAndId(
      tenant.organizationId,
      zoneId,
      patch
    );
    if (!updated) {
      throw new AppError({
        code: ERROR_CODES.ZONE_NOT_FOUND,
        message: 'Delivery zone not found',
      });
    }

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'ZONE_UPDATED',
      resourceType: 'DeliveryZone',
      resourceId: updated.id,
      metadata: { updatedFields: Object.keys(patch) },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return toZoneDto(updated);
  }

  public async disableZone(
    tenant: TenantContext,
    actorUser: UserRecord,
    zoneId: string,
    meta: RequestMeta
  ): Promise<DeliveryZoneDto> {
    const existing = await this.repos.zones.findByOrgAndId(
      tenant.organizationId,
      zoneId
    );
    if (!existing) {
      throw new AppError({
        code: ERROR_CODES.ZONE_NOT_FOUND,
        message: 'Delivery zone not found in this organization',
      });
    }

    const updated = await this.repos.zones.updateByOrgAndId(
      tenant.organizationId,
      zoneId,
      { isActive: false }
    );
    if (!updated) {
      throw new AppError({
        code: ERROR_CODES.ZONE_NOT_FOUND,
        message: 'Delivery zone not found',
      });
    }

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'ZONE_DISABLED',
      resourceType: 'DeliveryZone',
      resourceId: updated.id,
      metadata: { name: updated.name },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return toZoneDto(updated);
  }

  // ---------------------------------------------------------------------------
  // Vehicles
  // ---------------------------------------------------------------------------
  public async listVehicles(
    tenant: TenantContext,
    query: VehiclesFilterQueryInput
  ): Promise<{ items: VehicleDto[]; total: number }> {
    const result = await this.repos.vehicles.listByOrganization({
      organizationId: tenant.organizationId,
      page: query.page,
      limit: query.limit,
      status: query.status,
      type: query.type,
    });
    return { items: result.items.map(toVehicleDto), total: result.total };
  }

  public async createVehicle(
    tenant: TenantContext,
    actorUser: UserRecord,
    input: CreateVehicleInput,
    meta: RequestMeta
  ): Promise<VehicleDto> {
    const plateNumber = input.plateNumber.trim().toUpperCase();
    const existing = await this.repos.vehicles.findByOrgAndPlate(
      tenant.organizationId,
      plateNumber
    );
    if (existing) {
      throw new AppError({
        code: ERROR_CODES.DUPLICATE_RESOURCE,
        message: `Vehicle plate "${plateNumber}" already exists in this organization`,
      });
    }

    const vehicle = await this.repos.vehicles.create({
      organizationId: tenant.organizationId,
      plateNumber,
      type: input.type,
      maxWeightKg: input.maxWeightKg,
      maxVolumeLiters: input.maxVolumeLiters,
      status: input.status,
    });

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'VEHICLE_CREATED',
      resourceType: 'Vehicle',
      resourceId: vehicle.id,
      metadata: { plateNumber: vehicle.plateNumber, type: vehicle.type },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return toVehicleDto(vehicle);
  }

  public async updateVehicle(
    tenant: TenantContext,
    actorUser: UserRecord,
    vehicleId: string,
    input: UpdateVehicleInput,
    meta: RequestMeta
  ): Promise<VehicleDto> {
    const existing = await this.repos.vehicles.findByOrgAndId(
      tenant.organizationId,
      vehicleId
    );
    if (!existing) {
      throw new AppError({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Vehicle not found in this organization',
      });
    }

    if (
      input.plateNumber &&
      input.plateNumber.trim().toUpperCase() !== existing.plateNumber
    ) {
      const conflict = await this.repos.vehicles.findByOrgAndPlate(
        tenant.organizationId,
        input.plateNumber
      );
      if (conflict && conflict.id !== existing.id) {
        throw new AppError({
          code: ERROR_CODES.DUPLICATE_RESOURCE,
          message: `Vehicle plate "${input.plateNumber.trim().toUpperCase()}" already exists`,
        });
      }
    }

    const patch: Parameters<Phase2Repositories['vehicles']['updateByOrgAndId']>[2] = {};
    if (input.plateNumber !== undefined) {
      patch.plateNumber = input.plateNumber.trim().toUpperCase();
    }
    if (input.type !== undefined) patch.type = input.type;
    if (input.maxWeightKg !== undefined) patch.maxWeightKg = input.maxWeightKg;
    if (input.maxVolumeLiters !== undefined) {
      patch.maxVolumeLiters = input.maxVolumeLiters;
    }
    if (input.status !== undefined) patch.status = input.status;

    const updated = await this.repos.vehicles.updateByOrgAndId(
      tenant.organizationId,
      vehicleId,
      patch
    );
    if (!updated) {
      throw new AppError({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Vehicle not found',
      });
    }

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'VEHICLE_UPDATED',
      resourceType: 'Vehicle',
      resourceId: updated.id,
      metadata: { updatedFields: Object.keys(patch) },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return toVehicleDto(updated);
  }

  // ---------------------------------------------------------------------------
  // Drivers
  // ---------------------------------------------------------------------------
  public async listDrivers(
    tenant: TenantContext,
    query: DriversFilterQueryInput
  ): Promise<{ items: DriverDto[]; total: number }> {
    if (query.hubId) {
      assertHubInScope(tenant, query.hubId);
    }
    const result = await this.repos.drivers.listByOrganization({
      organizationId: tenant.organizationId,
      page: query.page,
      limit: query.limit,
      allowedHubIds: getAllowedHubIds(tenant),
      hubId: query.hubId,
      availabilityStatus: query.availabilityStatus,
      isVerified: query.isVerified,
    });

    const items = await Promise.all(
      result.items.map((driver) => this.enrichDriver(tenant.organizationId, driver))
    );
    return { items, total: result.total };
  }

  public async createDriver(
    tenant: TenantContext,
    actorUser: UserRecord,
    input: CreateDriverInput,
    meta: RequestMeta
  ): Promise<DriverDto> {
    assertHubInScope(tenant, input.hubId);

    const [hub, membership, existingDriver] = await Promise.all([
      this.repos.hubs.findByOrgAndId(tenant.organizationId, input.hubId),
      this.repos.memberships.findByOrgAndUser(tenant.organizationId, input.userId),
      this.repos.drivers.findByOrgAndUser(tenant.organizationId, input.userId),
    ]);

    if (!hub) {
      throw new AppError({
        code: ERROR_CODES.HUB_NOT_FOUND,
        message: 'Assigned hub not found in this organization',
      });
    }

    if (
      !membership ||
      membership.status !== MEMBERSHIP_STATUSES.ACTIVE ||
      membership.role !== TENANT_ROLES.DELIVERY_PARTNER
    ) {
      throw new AppError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message:
          'Driver must hold an active DELIVERY_PARTNER membership in this organization',
      });
    }

    if (existingDriver) {
      throw new AppError({
        code: ERROR_CODES.DUPLICATE_RESOURCE,
        message: 'A driver profile already exists for this user in this organization',
      });
    }

    if (input.vehicleId) {
      const vehicle = await this.repos.vehicles.findByOrgAndId(
        tenant.organizationId,
        input.vehicleId
      );
      if (!vehicle) {
        throw new AppError({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Vehicle not found in this organization',
        });
      }
      if (vehicle.status === VEHICLE_STATUSES.RETIRED) {
        throw new AppError({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Cannot assign a retired vehicle to a driver',
        });
      }
    }

    const driver = await this.repos.drivers.create({
      organizationId: tenant.organizationId,
      userId: input.userId,
      hubId: hub.id,
      vehicleId: input.vehicleId,
      isVerified: input.isVerified,
      availabilityStatus: DRIVER_AVAILABILITY_STATUSES.OFFLINE,
      currentLocation: {
        type: 'Point',
        coordinates: [hub.location.coordinates[0], hub.location.coordinates[1]],
      },
      lastLocationAt: null,
      activeDeliveryCount: 0,
      pendingOfferCount: 0,
      maxConcurrentDeliveries: input.maxConcurrentDeliveries,
      reliabilityScore: 1.0,
      totalDeliveries: 0,
    });

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'DRIVER_CREATED',
      resourceType: 'Driver',
      resourceId: driver.id,
      metadata: {
        userId: driver.userId,
        hubId: driver.hubId,
        vehicleId: driver.vehicleId,
        isVerified: driver.isVerified,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return this.enrichDriver(tenant.organizationId, driver);
  }

  /**
   * Combined onboarding flow: atomically creates a new User account, active
   * DELIVERY_PARTNER Membership, and Driver fleet profile inside one MongoDB
   * transaction. Never hijacks an existing user's account by email.
   */
  public async onboardDriver(
    tenant: TenantContext,
    actorUser: UserRecord,
    input: OnboardDriverInput,
    meta: RequestMeta
  ): Promise<{
    driver: DriverDto;
    passwordSetupSent: boolean;
    welcomeEmailSent: boolean;
    emailMode: 'smtp' | 'console';
    emailError?: string;
    passwordSetupUrl?: string;
  }> {
    assertHubInScope(tenant, input.hubId);

    const normalizedEmail = input.email.trim().toLowerCase();
    const [hub, existingUser] = await Promise.all([
      this.repos.hubs.findByOrgAndId(tenant.organizationId, input.hubId),
      this.repos.users.findByNormalizedEmail(normalizedEmail),
    ]);

    if (!hub) {
      throw new AppError({
        code: ERROR_CODES.HUB_NOT_FOUND,
        message: 'Assigned hub not found in this organization',
      });
    }

    if (existingUser) {
      throw new AppError({
        code: ERROR_CODES.EMAIL_ALREADY_EXISTS,
        message:
          'An account with this email already exists. Invite them as a DELIVERY_PARTNER member and link their profile instead.',
      });
    }

    if (input.vehicleId) {
      const vehicle = await this.repos.vehicles.findByOrgAndId(
        tenant.organizationId,
        input.vehicleId
      );
      if (!vehicle) {
        throw new AppError({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Vehicle not found in this organization',
        });
      }
      if (vehicle.status === VEHICLE_STATUSES.RETIRED) {
        throw new AppError({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Cannot assign a retired vehicle to a driver',
        });
      }
    }

    const usesGeneratedPassword = !input.password;
    const rawPassword = input.password ?? generateOpaqueToken(24);
    const passwordHash = await hashPassword(rawPassword);
    const now = new Date();
    const rawResetToken = usesGeneratedPassword ? generateOpaqueToken(32) : null;

    const { driver, createdUser } = await this.repos.runInTransaction(
      async (session) => {
        const user = await this.repos.users.create(
          {
            firstName: input.firstName.trim(),
            lastName: input.lastName.trim(),
            email: normalizedEmail,
            normalizedEmail,
            passwordHash,
            globalRole: GLOBAL_ROLES.USER,
            phoneNumber: input.phone.trim(),
            isEmailVerified: false,
            isActive: true,
          },
          session
        );

        await this.repos.memberships.create(
          {
            organizationId: tenant.organizationId,
            userId: user.id,
            role: TENANT_ROLES.DELIVERY_PARTNER,
            status: MEMBERSHIP_STATUSES.ACTIVE,
            hubIds: [hub.id],
            invitedBy: actorUser.id,
            inviteEmail: null,
            inviteTokenHash: null,
            inviteExpiresAt: null,
            joinedAt: now,
          },
          session
        );

        const createdDriver = await this.repos.drivers.create(
          {
            organizationId: tenant.organizationId,
            userId: user.id,
            hubId: hub.id,
            vehicleId: input.vehicleId,
            isVerified: input.isVerified,
            availabilityStatus: DRIVER_AVAILABILITY_STATUSES.OFFLINE,
            currentLocation: {
              type: 'Point',
              coordinates: [hub.location.coordinates[0], hub.location.coordinates[1]],
            },
            lastLocationAt: null,
            activeDeliveryCount: 0,
            pendingOfferCount: 0,
            maxConcurrentDeliveries: input.maxConcurrentDeliveries,
            reliabilityScore: 1.0,
            totalDeliveries: 0,
          },
          session
        );

        if (rawResetToken) {
          await this.repos.passwordResetTokens.create(
            {
              userId: user.id,
              tokenHash: sha256Hex(rawResetToken),
              expiresAt: new Date(
                now.getTime() + this.env.INVITE_TOKEN_TTL_HOURS * 60 * 60 * 1000
              ),
            },
            session
          );
        }

        await this.repos.auditLogs.append(
          {
            actorUserId: actorUser.id,
            organizationId: tenant.organizationId,
            actorRole: tenant.role,
            action: 'DRIVER_ONBOARDED',
            resourceType: 'Driver',
            resourceId: createdDriver.id,
            metadata: {
              userId: user.id,
              email: normalizedEmail,
              hubId: hub.id,
              vehicleId: input.vehicleId,
              isVerified: input.isVerified,
            },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            requestId: meta.requestId,
          },
          session
        );

        return { driver: createdDriver, createdUser: user };
      }
    );

    const emailMode: 'smtp' | 'console' =
      this.emailService.mode ?? (this.env.EMAIL_DRIVER === 'smtp' ? 'smtp' : 'console');
    let passwordSetupSent = false;
    let welcomeEmailSent = false;
    let emailError: string | undefined;
    let passwordSetupUrl: string | undefined;

    if (rawResetToken) {
      const setupUrl = `${this.env.APP_WEB_URL}/reset-password?token=${encodeURIComponent(rawResetToken)}`;
      try {
        await this.emailService.sendEmail({
          to: createdUser.email,
          subject: `Welcome to ${tenant.organization.name} on DispatchOS`,
          text: `You have been onboarded as a Delivery Partner at ${tenant.organization.name}. Set your password here: ${setupUrl}`,
          html: `<p>You have been onboarded as a <strong>Delivery Partner</strong> at <strong>${tenant.organization.name}</strong>.</p><p>Set your password to start accepting deliveries: <a href="${setupUrl}">${setupUrl}</a></p>`,
        });
        passwordSetupSent = emailMode === 'smtp';
      } catch (err) {
        emailError = err instanceof Error ? err.message : 'SMTP delivery failed';
      }
      // Share the one-time setup URL back to the admin when real SMTP isn't active or failed
      if (emailMode === 'console' || Boolean(emailError)) {
        passwordSetupUrl = setupUrl;
      }
    } else {
      const loginUrl = `${this.env.APP_WEB_URL}/login`;
      try {
        await this.emailService.sendEmail({
          to: createdUser.email,
          subject: `Welcome to ${tenant.organization.name} on DispatchOS`,
          text: `You have been onboarded as a Delivery Partner at ${tenant.organization.name}. Sign in with your email (${createdUser.email}) and the temporary password shared by your dispatcher at: ${loginUrl}`,
          html: `<p>You have been onboarded as a <strong>Delivery Partner</strong> at <strong>${tenant.organization.name}</strong>.</p><p>Sign in with your email (<strong>${createdUser.email}</strong>) and the temporary password provided by your dispatcher at: <a href="${loginUrl}">${loginUrl}</a></p>`,
        });
        welcomeEmailSent = emailMode === 'smtp';
      } catch (err) {
        emailError = err instanceof Error ? err.message : 'SMTP delivery failed';
      }
    }

    return {
      driver: await this.enrichDriver(tenant.organizationId, driver),
      passwordSetupSent,
      welcomeEmailSent,
      emailMode,
      ...(emailError ? { emailError } : {}),
      ...(passwordSetupUrl ? { passwordSetupUrl } : {}),
    };
  }

  /**
   * Removes a driver profile from the organization and revokes their DELIVERY_PARTNER
   * membership. Blocked if the driver has active deliveries or pending offers so
   * live dispatch state stays consistent.
   */
  public async deleteDriver(
    tenant: TenantContext,
    actorUser: UserRecord,
    driverId: string,
    meta: RequestMeta
  ): Promise<{ id: string; deleted: true; membershipRevoked: boolean }> {
    const existing = await this.repos.drivers.findByOrgAndId(
      tenant.organizationId,
      driverId
    );
    if (!existing) {
      throw new AppError({
        code: ERROR_CODES.DRIVER_NOT_FOUND,
        message: 'Driver not found in this organization',
      });
    }
    assertHubInScope(tenant, existing.hubId);

    if (existing.activeDeliveryCount > 0 || existing.pendingOfferCount > 0) {
      throw new AppError({
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
        message:
          'Cannot delete a driver with active deliveries or pending offers. Complete or reassign them first.',
      });
    }

    const membership = await this.repos.memberships.findByOrgAndUser(
      tenant.organizationId,
      existing.userId
    );

    const membershipRevoked = await this.repos.runInTransaction(async (session) => {
      const deleted = await this.repos.drivers.deleteByOrgAndId(
        tenant.organizationId,
        existing.id,
        session
      );
      if (!deleted) {
        throw new AppError({
          code: ERROR_CODES.DRIVER_NOT_FOUND,
          message: 'Driver not found in this organization',
        });
      }

      let revoked = false;
      if (
        membership &&
        membership.role === TENANT_ROLES.DELIVERY_PARTNER &&
        membership.status !== MEMBERSHIP_STATUSES.REVOKED
      ) {
        await this.repos.memberships.updateStatus(
          tenant.organizationId,
          membership.id,
          MEMBERSHIP_STATUSES.REVOKED,
          session
        );
        revoked = true;
      }

      await this.repos.auditLogs.append(
        {
          actorUserId: actorUser.id,
          organizationId: tenant.organizationId,
          actorRole: tenant.role,
          action: 'DRIVER_DELETED',
          resourceType: 'Driver',
          resourceId: existing.id,
          metadata: {
            userId: existing.userId,
            hubId: existing.hubId,
            membershipRevoked: revoked,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
        },
        session
      );

      return revoked;
    });

    return { id: existing.id, deleted: true, membershipRevoked };
  }

  public async updateDriver(
    tenant: TenantContext,
    actorUser: UserRecord,
    driverId: string,
    input: UpdateDriverInput,
    meta: RequestMeta
  ): Promise<DriverDto> {
    const existing = await this.repos.drivers.findByOrgAndId(
      tenant.organizationId,
      driverId
    );
    if (!existing) {
      throw new AppError({
        code: ERROR_CODES.DRIVER_NOT_FOUND,
        message: 'Driver not found in this organization',
      });
    }
    assertHubInScope(tenant, existing.hubId);

    if (input.hubId) {
      assertHubInScope(tenant, input.hubId);
      const hub = await this.repos.hubs.findByOrgAndId(
        tenant.organizationId,
        input.hubId
      );
      if (!hub) {
        throw new AppError({
          code: ERROR_CODES.HUB_NOT_FOUND,
          message: 'Target hub not found in this organization',
        });
      }
    }

    if (input.vehicleId) {
      const vehicle = await this.repos.vehicles.findByOrgAndId(
        tenant.organizationId,
        input.vehicleId
      );
      if (!vehicle) {
        throw new AppError({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Vehicle not found in this organization',
        });
      }
      if (vehicle.status === VEHICLE_STATUSES.RETIRED) {
        throw new AppError({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Cannot assign a retired vehicle to a driver',
        });
      }
    }

    const patch: Parameters<Phase2Repositories['drivers']['updateByOrgAndId']>[2] = {};
    if (input.hubId !== undefined) patch.hubId = input.hubId;
    if (input.vehicleId !== undefined) patch.vehicleId = input.vehicleId;
    if (input.isVerified !== undefined) {
      patch.isVerified = input.isVerified;
      if (!input.isVerified && existing.availabilityStatus === DRIVER_AVAILABILITY_STATUSES.AVAILABLE) {
        patch.availabilityStatus = DRIVER_AVAILABILITY_STATUSES.OFFLINE;
      }
    }
    if (input.maxConcurrentDeliveries !== undefined) {
      patch.maxConcurrentDeliveries = input.maxConcurrentDeliveries;
    }

    const updated = await this.repos.drivers.updateByOrgAndId(
      tenant.organizationId,
      driverId,
      patch
    );
    if (!updated) {
      throw new AppError({
        code: ERROR_CODES.DRIVER_NOT_FOUND,
        message: 'Driver not found',
      });
    }

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: tenant.organizationId,
      actorRole: tenant.role,
      action: 'DRIVER_UPDATED',
      resourceType: 'Driver',
      resourceId: updated.id,
      metadata: { updatedFields: Object.keys(patch) },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return this.enrichDriver(tenant.organizationId, updated);
  }

  /**
   * Suspend (temporary ban), revoke (permanent removal), or reactivate a driver's
   * membership in this organization. Non-ACTIVE statuses force the driver OFFLINE.
   */
  public async updateDriverMembershipStatus(
    tenant: TenantContext,
    actorUser: UserRecord,
    driverId: string,
    input: UpdateDriverMembershipStatusInput,
    meta: RequestMeta
  ): Promise<DriverDto> {
    const driver = await this.repos.drivers.findByOrgAndId(
      tenant.organizationId,
      driverId
    );
    if (!driver) {
      throw new AppError({
        code: ERROR_CODES.DRIVER_NOT_FOUND,
        message: 'Driver not found in this organization',
      });
    }
    assertHubInScope(tenant, driver.hubId);

    const membership = await this.repos.memberships.findByOrgAndUser(
      tenant.organizationId,
      driver.userId
    );
    if (!membership) {
      throw new AppError({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Driver membership not found in this organization',
      });
    }

    const updatedDriver = await this.repos.runInTransaction(async (session) => {
      await this.repos.memberships.updateStatus(
        tenant.organizationId,
        membership.id,
        input.status,
        session
      );

      let nextDriver = driver;
      if (input.status !== MEMBERSHIP_STATUSES.ACTIVE) {
        const offlined = await this.repos.drivers.updateByOrgAndId(
          tenant.organizationId,
          driver.id,
          { availabilityStatus: DRIVER_AVAILABILITY_STATUSES.OFFLINE },
          session
        );
        if (offlined) nextDriver = offlined;
      }

      await this.repos.auditLogs.append(
        {
          actorUserId: actorUser.id,
          organizationId: tenant.organizationId,
          actorRole: tenant.role,
          action:
            input.status === MEMBERSHIP_STATUSES.ACTIVE
              ? 'DRIVER_REACTIVATED'
              : input.status === MEMBERSHIP_STATUSES.SUSPENDED
                ? 'DRIVER_SUSPENDED'
                : 'DRIVER_REVOKED',
          resourceType: 'Driver',
          resourceId: driver.id,
          metadata: {
            previousStatus: membership.status,
            nextStatus: input.status,
            reason: input.reason ?? null,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
        },
        session
      );

      return nextDriver;
    });

    return this.enrichDriver(tenant.organizationId, updatedDriver);
  }

  public async getMyDriverProfile(
    tenant: TenantContext,
    actorUser: UserRecord
  ): Promise<DriverDto> {
    const driver = await this.repos.drivers.findByOrgAndUser(
      tenant.organizationId,
      actorUser.id
    );
    if (!driver) {
      throw new AppError({
        code: ERROR_CODES.DRIVER_NOT_FOUND,
        message: 'No driver profile is linked to your account in this organization',
      });
    }
    return this.enrichDriver(tenant.organizationId, driver);
  }

  public async updateMyAvailability(
    tenant: TenantContext,
    actorUser: UserRecord,
    input: UpdateDriverAvailabilityInput
  ): Promise<DriverDto> {
    const driver = await this.repos.drivers.findByOrgAndUser(
      tenant.organizationId,
      actorUser.id
    );
    if (!driver) {
      throw new AppError({
        code: ERROR_CODES.DRIVER_NOT_FOUND,
        message: 'No driver profile is linked to your account in this organization',
      });
    }

    if (
      input.availabilityStatus === DRIVER_AVAILABILITY_STATUSES.AVAILABLE &&
      !driver.isVerified
    ) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN_INSUFFICIENT_PERMISSION,
        message: 'Your driver profile must be verified before going available',
      });
    }

    const updated = await this.repos.drivers.updateByOrgAndId(
      tenant.organizationId,
      driver.id,
      { availabilityStatus: input.availabilityStatus }
    );
    if (!updated) {
      throw new AppError({
        code: ERROR_CODES.DRIVER_NOT_FOUND,
        message: 'Driver profile not found',
      });
    }

    return this.enrichDriver(tenant.organizationId, updated);
  }
}
