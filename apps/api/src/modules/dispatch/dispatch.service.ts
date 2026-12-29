import {
  ASSIGNMENT_STATUSES,
  DELIVERY_STATUSES,
  DISPATCH_ASSIGNED_BY,
  ERROR_CODES,
  MEMBERSHIP_STATUSES,
  TENANT_ROLES,
  assertDispatchStateInvariant,
  type DeliveryAssignmentDto,
  type DeliveryDto,
  type DispatchScoreBreakdown,
  type DriverDto,
  type ManualAssignInput,
} from '@dispatchos/shared';
import type { DistributedLock } from '../../core/adapters/infra/index.js';
import {
  NoopRealtimeEmitter,
  type RealtimeEmitter,
} from '../../core/realtime/socketGateway.js';
import {
  toAssignmentDto,
  toDeliveryDto,
  toDriverDto,
} from '../../core/db/mappers.js';
import type {
  DeliveryAssignmentRecord,
  DeliveryRecord,
  Phase2Repositories,
  UserRecord,
  VehicleRecord,
} from '../../core/db/repositories/types.js';
import type { TenantContext } from '../../core/types/express.js';
import { AppError } from '../../core/utils/AppError.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { rankDispatchCandidates } from './scoringEngine.js';

export const DISPATCH_OFFER_TTL_MS = 45_000;
export const MAX_AUTO_DISPATCH_ATTEMPTS = 3;

export interface RankedCandidateDto {
  driver: DriverDto;
  distanceKm: number;
  scoreBreakdown: DispatchScoreBreakdown;
}

export interface DispatchQueueDto {
  deliveries: Array<
    DeliveryDto & {
      activeOffer: DeliveryAssignmentDto | null;
      attemptsCount: number;
    }
  >;
  drivers: DriverDto[];
  pendingOffers: DeliveryAssignmentDto[];
}

export interface DriverAssignmentsDto {
  pendingOffers: Array<{
    assignment: DeliveryAssignmentDto;
    delivery: DeliveryDto;
  }>;
  activeDeliveries: DeliveryDto[];
  recentAssignments: DeliveryAssignmentDto[];
}

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(
    err && typeof err === 'object' && (err as { code?: number }).code === 11000
  );
}

export class DispatchService {
  private readonly repos: Phase2Repositories;
  private readonly lock: DistributedLock;
  private readonly realtime: RealtimeEmitter;

  constructor(options: {
    repos: Phase2Repositories;
    lock: DistributedLock;
    realtime?: RealtimeEmitter;
  }) {
    this.repos = options.repos;
    this.lock = options.lock;
    this.realtime = options.realtime ?? new NoopRealtimeEmitter();
  }

  private async loadFleetContext(organizationId: string, allowedHubIds?: string[]) {
    const [driversPage, vehiclesPage, hubsPage, membersPage] = await Promise.all([
      this.repos.drivers.listByOrganization({
        organizationId,
        page: 1,
        limit: 200,
        allowedHubIds,
      }),
      this.repos.vehicles.listByOrganization({
        organizationId,
        page: 1,
        limit: 200,
      }),
      this.repos.hubs.listByOrganization({
        organizationId,
        page: 1,
        limit: 100,
        allowedHubIds,
      }),
      this.repos.memberships.listByOrganization({
        organizationId,
        page: 1,
        limit: 200,
        role: TENANT_ROLES.DELIVERY_PARTNER,
        status: MEMBERSHIP_STATUSES.ACTIVE,
      }),
    ]);

    const vehiclesById = new Map<string, VehicleRecord>();
    for (const v of vehiclesPage.items) vehiclesById.set(v.id, v);

    const hubNameById = new Map<string, string>();
    for (const h of hubsPage.items) hubNameById.set(h.id, h.name);

    const activeMemberUserIds = new Set<string>();
    for (const m of membersPage.items) {
      if (m.userId) activeMemberUserIds.add(m.userId);
    }

    return {
      drivers: driversPage.items,
      vehiclesById,
      hubNameById,
      activeMemberUserIds,
    };
  }

  private async enrichDriverRecord(
    organizationId: string,
    driver: Awaited<ReturnType<Phase2Repositories['drivers']['listByOrganization']>>['items'][number],
    hubNameById: Map<string, string>,
    vehiclesById: Map<string, VehicleRecord>,
    activeMemberUserIds: Set<string>
  ): Promise<DriverDto> {
    const user = await this.repos.users.findById(driver.userId);
    const vehicle = driver.vehicleId ? vehiclesById.get(driver.vehicleId) ?? null : null;
    return toDriverDto(driver, {
      user,
      hubName: hubNameById.get(driver.hubId) ?? 'Hub',
      vehiclePlate: vehicle?.plateNumber ?? null,
      membershipStatus: activeMemberUserIds.has(driver.userId)
        ? MEMBERSHIP_STATUSES.ACTIVE
        : MEMBERSHIP_STATUSES.SUSPENDED,
    });
  }

  public async getQueue(tenant: TenantContext): Promise<DispatchQueueDto> {
    const allowedHubIds =
      tenant.role === TENANT_ROLES.HUB_MANAGER ? tenant.hubIds : undefined;

    const [queuedPage, activeOffers, fleet] = await Promise.all([
      this.repos.deliveries.listByScope({
        organizationId: tenant.organizationId,
        allowedHubIds,
        status: DELIVERY_STATUSES.QUEUED,
        page: 1,
        limit: 100,
      }),
      this.repos.assignments.listOfferedByOrganization(tenant.organizationId),
      this.loadFleetContext(tenant.organizationId, allowedHubIds),
    ]);

    const offerByDeliveryId = new Map<string, DeliveryAssignmentRecord>();
    for (const offer of activeOffers) {
      offerByDeliveryId.set(offer.deliveryId, offer);
    }

    const deliveries = await Promise.all(
      queuedPage.items.map(async (d) => {
        const history = await this.repos.assignments.listByDelivery(
          tenant.organizationId,
          d.id
        );
        const offer = offerByDeliveryId.get(d.id) ?? null;
        return {
          ...toDeliveryDto(d),
          activeOffer: offer ? toAssignmentDto(offer) : null,
          attemptsCount: history.length,
        };
      })
    );

    const drivers = await Promise.all(
      fleet.drivers.map((drv) =>
        this.enrichDriverRecord(
          tenant.organizationId,
          drv,
          fleet.hubNameById,
          fleet.vehiclesById,
          fleet.activeMemberUserIds
        )
      )
    );

    return {
      deliveries,
      drivers,
      pendingOffers: activeOffers.map(toAssignmentDto),
    };
  }

  public async getScoredCandidates(
    tenant: TenantContext,
    deliveryId: string
  ): Promise<RankedCandidateDto[]> {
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
      tenant.role === TENANT_ROLES.HUB_MANAGER &&
      !tenant.hubIds.includes(delivery.hubId)
    ) {
      throw new AppError({
        code: ERROR_CODES.HUB_SCOPE_DENIED,
        message: 'Delivery belongs to a hub outside your assigned scope',
      });
    }

    const [history, fleet] = await Promise.all([
      this.repos.assignments.listByDelivery(tenant.organizationId, delivery.id),
      this.loadFleetContext(
        tenant.organizationId,
        tenant.role === TENANT_ROLES.HUB_MANAGER ? tenant.hubIds : undefined
      ),
    ]);

    const excludedDriverIds = new Set(
      history
        .filter((h) => h.status === 'REJECTED' || h.status === 'EXPIRED')
        .map((h) => h.driverId)
    );

    const ranked = rankDispatchCandidates({
      delivery,
      drivers: fleet.drivers,
      vehiclesById: fleet.vehiclesById,
      excludedDriverIds,
      activeMemberUserIds: fleet.activeMemberUserIds,
    });

    return Promise.all(
      ranked.map(async (c) => ({
        driver: await this.enrichDriverRecord(
          tenant.organizationId,
          c.driver,
          fleet.hubNameById,
          fleet.vehiclesById,
          fleet.activeMemberUserIds
        ),
        distanceKm: c.distanceKm,
        scoreBreakdown: c.scoreBreakdown,
      }))
    );
  }

  /**
   * Core auto-dispatch routine (safe for concurrent invocations and timeout cascades).
   * Delivery MUST remain QUEUED with assignedDriverId=null while offer is OFFERED.
   */
  public async autoAssignByOrg(params: {
    organizationId: string;
    deliveryId: string;
    actorUserId: string | null;
    actorRole: string;
    meta?: RequestMeta;
    allowedHubIds?: string[];
  }): Promise<DeliveryAssignmentDto> {
    const lockKey = `lock:dispatch:delivery:${params.deliveryId}`;
    const lockResult = await this.lock.withLock(lockKey, 10_000, async () => {
      const delivery = await this.repos.deliveries.findByOrgAndId(
        params.organizationId,
        params.deliveryId
      );
      if (!delivery) {
        throw new AppError({
          code: ERROR_CODES.DELIVERY_NOT_FOUND,
          message: 'Delivery not found',
        });
      }
      if (
        params.allowedHubIds &&
        !params.allowedHubIds.includes(delivery.hubId)
      ) {
        throw new AppError({
          code: ERROR_CODES.HUB_SCOPE_DENIED,
          message: 'Delivery belongs to a hub outside your assigned scope',
        });
      }
      if (delivery.deliveryStatus !== DELIVERY_STATUSES.QUEUED) {
        throw new AppError({
          code: ERROR_CODES.CONFLICT_DELIVERY_ALREADY_ASSIGNED,
          message: `Only QUEUED deliveries can be auto-dispatched (current status: ${delivery.deliveryStatus})`,
        });
      }

      const [existingOffered, existingAccepted, history, fleet] =
        await Promise.all([
          this.repos.assignments.findActiveOfferedByDelivery(
            params.organizationId,
            delivery.id
          ),
          this.repos.assignments.findActiveAcceptedByDelivery(
            params.organizationId,
            delivery.id
          ),
          this.repos.assignments.listByDelivery(
            params.organizationId,
            delivery.id
          ),
          this.loadFleetContext(params.organizationId, params.allowedHubIds),
        ]);

      if (existingAccepted) {
        throw new AppError({
          code: ERROR_CODES.CONFLICT_DELIVERY_ALREADY_ASSIGNED,
          message: 'Delivery already has an accepted assignment',
        });
      }
      if (existingOffered) {
        throw new AppError({
          code: ERROR_CODES.CONFLICT_DISPATCH_LOCKED,
          message: 'An active dispatch offer is already pending for this delivery',
        });
      }

      const priorAutoAttempts = history.filter(
        (h) => h.assignedBy === DISPATCH_ASSIGNED_BY.AUTO
      ).length;

      if (priorAutoAttempts >= MAX_AUTO_DISPATCH_ATTEMPTS) {
        await this.repos.outboxEvents.append({
          organizationId: params.organizationId,
          eventType: 'dispatch.escalation',
          aggregateType: 'Delivery',
          aggregateId: delivery.id,
          payload: {
            deliveryId: delivery.id,
            attempts: priorAutoAttempts,
            reason: 'MAX_ATTEMPTS_EXHAUSTED',
          },
        });
        throw new AppError({
          code: ERROR_CODES.CONFLICT_DISPATCH_LOCKED,
          message: `Max auto-dispatch attempts (${MAX_AUTO_DISPATCH_ATTEMPTS}) reached. Please assign a driver manually.`,
        });
      }

      const excludedDriverIds = new Set(
        history
          .filter((h) => h.status === 'REJECTED' || h.status === 'EXPIRED')
          .map((h) => h.driverId)
      );

      const ranked = rankDispatchCandidates({
        delivery,
        drivers: fleet.drivers,
        vehiclesById: fleet.vehiclesById,
        excludedDriverIds,
        activeMemberUserIds: fleet.activeMemberUserIds,
      });

      const best = ranked[0];
      if (!best) {
        await this.repos.outboxEvents.append({
          organizationId: params.organizationId,
          eventType: 'dispatch.escalation',
          aggregateType: 'Delivery',
          aggregateId: delivery.id,
          payload: {
            deliveryId: delivery.id,
            attempts: priorAutoAttempts,
            reason: 'NO_ELIGIBLE_DRIVERS',
          },
        });
        throw new AppError({
          code: ERROR_CODES.DRIVER_NOT_FOUND,
          message:
            'No eligible verified AVAILABLE drivers with capacity were found for this delivery',
        });
      }

      assertDispatchStateInvariant(
        delivery.deliveryStatus,
        ASSIGNMENT_STATUSES.OFFERED,
        {
          assignedDriverId: delivery.assignedDriverId,
          offerDriverId: best.driver.id,
        }
      );

      const now = new Date();
      const expiresAt = new Date(now.getTime() + DISPATCH_OFFER_TTL_MS);

      try {
        const assignment = await this.repos.runInTransaction(async (session) => {
          const created = await this.repos.assignments.create(
            {
              organizationId: params.organizationId,
              deliveryId: delivery.id,
              driverId: best.driver.id,
              assignedBy: DISPATCH_ASSIGNED_BY.AUTO,
              assignedByUserId: params.actorUserId,
              scoreBreakdown: best.scoreBreakdown,
              status: ASSIGNMENT_STATUSES.OFFERED,
              attemptNumber: priorAutoAttempts + 1,
              offeredAt: now,
              expiresAt,
              respondedAt: null,
              rejectionReason: null,
            },
            session
          );

          await this.repos.drivers.adjustCounters(
            params.organizationId,
            best.driver.id,
            { pendingOfferDelta: 1 },
            session
          );

          await this.repos.outboxEvents.append(
            {
              organizationId: params.organizationId,
              eventType: 'dispatch.offer',
              aggregateType: 'DeliveryAssignment',
              aggregateId: created.id,
              payload: {
                assignmentId: created.id,
                deliveryId: delivery.id,
                driverId: best.driver.id,
                attemptNumber: created.attemptNumber,
                expiresAt: expiresAt.toISOString(),
                scoreTotal: best.scoreBreakdown.total,
              },
            },
            session
          );

          if (params.meta) {
            await this.repos.auditLogs.append(
              {
                actorUserId: params.actorUserId,
                organizationId: params.organizationId,
                actorRole: params.actorRole,
                action: 'DISPATCH_OFFERED',
                resourceType: 'DeliveryAssignment',
                resourceId: created.id,
                metadata: {
                  deliveryId: delivery.id,
                  driverId: best.driver.id,
                  score: best.scoreBreakdown.total,
                  attemptNumber: created.attemptNumber,
                },
                ipAddress: params.meta.ipAddress,
                userAgent: params.meta.userAgent,
                requestId: params.meta.requestId,
              },
              session
            );
          }

          return created;
        });

        this.realtime.emitDispatchOffer({
          organizationId: params.organizationId,
          hubId: delivery.hubId,
          driverId: assignment.driverId,
          assignmentId: assignment.id,
          deliveryId: delivery.id,
          attemptNumber: assignment.attemptNumber,
          expiresAt: assignment.expiresAt.toISOString(),
        });

        return toAssignmentDto(assignment);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw new AppError({
            code: ERROR_CODES.CONFLICT_DISPATCH_LOCKED,
            message: 'Concurrent dispatch already created an active offer for this delivery',
          });
        }
        throw err;
      }
    });

    if (!lockResult.acquired) {
      throw new AppError({
        code: ERROR_CODES.CONFLICT_DISPATCH_LOCKED,
        message: 'Auto-dispatch is already in progress for this delivery',
      });
    }

    return lockResult.value;
  }

  public async autoAssign(
    tenant: TenantContext,
    actorUser: UserRecord,
    deliveryId: string,
    meta: RequestMeta
  ): Promise<DeliveryAssignmentDto> {
    return this.autoAssignByOrg({
      organizationId: tenant.organizationId,
      deliveryId,
      actorUserId: actorUser.id,
      actorRole: tenant.role,
      meta,
      allowedHubIds:
        tenant.role === TENANT_ROLES.HUB_MANAGER ? tenant.hubIds : undefined,
    });
  }

  public async manualAssign(
    tenant: TenantContext,
    actorUser: UserRecord,
    input: ManualAssignInput,
    meta: RequestMeta
  ): Promise<{ assignment: DeliveryAssignmentDto; delivery: DeliveryDto }> {
    const lockKey = `lock:dispatch:delivery:${input.deliveryId}`;
    const lockResult = await this.lock.withLock(lockKey, 10_000, async () => {
      const [delivery, driver] = await Promise.all([
        this.repos.deliveries.findByOrgAndId(
          tenant.organizationId,
          input.deliveryId
        ),
        this.repos.drivers.findByOrgAndId(tenant.organizationId, input.driverId),
      ]);
      const membership = driver
        ? await this.repos.memberships.findByOrgAndUser(
            tenant.organizationId,
            driver.userId
          )
        : null;

      if (!delivery) {
        throw new AppError({
          code: ERROR_CODES.DELIVERY_NOT_FOUND,
          message: 'Delivery not found',
        });
      }
      if (!driver || !membership || membership.status !== MEMBERSHIP_STATUSES.ACTIVE) {
        throw new AppError({
          code: ERROR_CODES.DRIVER_NOT_FOUND,
          message: 'Active verified driver not found in this organization',
        });
      }
      if (!driver.isVerified) {
        throw new AppError({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Cannot assign an unverified driver',
        });
      }
      if (
        tenant.role === TENANT_ROLES.HUB_MANAGER &&
        (!tenant.hubIds.includes(delivery.hubId) ||
          !tenant.hubIds.includes(driver.hubId))
      ) {
        throw new AppError({
          code: ERROR_CODES.HUB_SCOPE_DENIED,
          message: 'Delivery or driver is outside your assigned hub scope',
        });
      }
      if (
        delivery.deliveryStatus !== DELIVERY_STATUSES.QUEUED &&
        delivery.deliveryStatus !== DELIVERY_STATUSES.ASSIGNED
      ) {
        throw new AppError({
          code: ERROR_CODES.INVALID_STATE_TRANSITION,
          message: `Manual assignment requires QUEUED or ASSIGNED status (current: ${delivery.deliveryStatus})`,
        });
      }

      const now = new Date();
      const [existingOffered, existingAccepted, history] = await Promise.all([
        this.repos.assignments.findActiveOfferedByDelivery(
          tenant.organizationId,
          delivery.id
        ),
        this.repos.assignments.findActiveAcceptedByDelivery(
          tenant.organizationId,
          delivery.id
        ),
        this.repos.assignments.listByDelivery(tenant.organizationId, delivery.id),
      ]);

      return this.repos.runInTransaction(async (session) => {
        if (existingOffered) {
          const cancelled = await this.repos.assignments.transitionStatus({
            organizationId: tenant.organizationId,
            assignmentId: existingOffered.id,
            expectedStatus: ASSIGNMENT_STATUSES.OFFERED,
            toStatus: ASSIGNMENT_STATUSES.CANCELLED,
            respondedAt: now,
            rejectionReason: 'Superseded by manual assignment',
            session,
          });
          if (cancelled) {
            await this.repos.drivers.adjustCounters(
              tenant.organizationId,
              existingOffered.driverId,
              { pendingOfferDelta: -1 },
              session
            );
          }
        }

        if (existingAccepted) {
          const cancelled = await this.repos.assignments.transitionStatus({
            organizationId: tenant.organizationId,
            assignmentId: existingAccepted.id,
            expectedStatus: ASSIGNMENT_STATUSES.ACCEPTED,
            toStatus: ASSIGNMENT_STATUSES.CANCELLED,
            respondedAt: now,
            rejectionReason: input.reason ?? 'Reassigned manually',
            session,
          });
          if (cancelled) {
            await this.repos.drivers.adjustCounters(
              tenant.organizationId,
              existingAccepted.driverId,
              { activeDeliveryDelta: -1 },
              session
            );
          }
        }

        const assignment = await this.repos.assignments.create(
          {
            organizationId: tenant.organizationId,
            deliveryId: delivery.id,
            driverId: driver.id,
            assignedBy: DISPATCH_ASSIGNED_BY.MANUAL,
            assignedByUserId: actorUser.id,
            scoreBreakdown: null,
            status: ASSIGNMENT_STATUSES.ACCEPTED,
            attemptNumber: history.length + 1,
            offeredAt: now,
            expiresAt: now,
            respondedAt: now,
            rejectionReason: null,
          },
          session
        );

        await this.repos.drivers.adjustCounters(
          tenant.organizationId,
          driver.id,
          { activeDeliveryDelta: 1 },
          session
        );

        // Delivery transitions QUEUED->ASSIGNED (or reassigned inside ASSIGNED)
        const updatedDelivery = await this.repos.deliveries.transitionStatus({
          organizationId: tenant.organizationId,
          deliveryId: delivery.id,
          expectedCurrentStatus: delivery.deliveryStatus,
          toStatus: DELIVERY_STATUSES.ASSIGNED,
          assignedDriverId: driver.id,
          historyEntry: {
            from: delivery.deliveryStatus,
            to: DELIVERY_STATUSES.ASSIGNED,
            actorId: actorUser.id,
            actorRole: tenant.role,
            reason: input.reason ?? 'Manual dispatcher assignment',
            timestamp: now,
          },
          session,
        });
        if (!updatedDelivery) {
          throw new AppError({
            code: ERROR_CODES.CONFLICT_DELIVERY_ALREADY_ASSIGNED,
            message: 'Delivery state changed concurrently; please retry',
          });
        }

        assertDispatchStateInvariant(
          updatedDelivery.deliveryStatus,
          assignment.status,
          {
            assignedDriverId: updatedDelivery.assignedDriverId,
            offerDriverId: driver.id,
          }
        );

        await this.repos.outboxEvents.append(
          {
            organizationId: tenant.organizationId,
            eventType: 'dispatch.accepted',
            aggregateType: 'Delivery',
            aggregateId: updatedDelivery.id,
            payload: {
              deliveryId: updatedDelivery.id,
              driverId: driver.id,
              assignedBy: DISPATCH_ASSIGNED_BY.MANUAL,
            },
          },
          session
        );

        await this.repos.auditLogs.append(
          {
            actorUserId: actorUser.id,
            organizationId: tenant.organizationId,
            actorRole: tenant.role,
            action: existingAccepted
              ? 'DISPATCH_MANUAL_REASSIGN'
              : 'DISPATCH_MANUAL_ASSIGN',
            resourceType: 'Delivery',
            resourceId: delivery.id,
            metadata: {
              driverId: driver.id,
              previousDriverId: existingAccepted?.driverId ?? null,
              reason: input.reason ?? null,
            },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            requestId: meta.requestId,
          },
          session
        );

        return {
          assignment: toAssignmentDto(assignment),
          delivery: toDeliveryDto(updatedDelivery),
        };
      });
    });

    if (!lockResult.acquired) {
      throw new AppError({
        code: ERROR_CODES.CONFLICT_DISPATCH_LOCKED,
        message: 'Dispatch operation already in progress for this delivery',
      });
    }

    this.realtime.emitDispatchResolved({
      event: 'dispatch:accepted',
      organizationId: tenant.organizationId,
      hubId: lockResult.value.delivery.hubId,
      deliveryId: lockResult.value.delivery.id,
      driverId: lockResult.value.assignment.driverId,
      assignmentId: lockResult.value.assignment.id,
    });
    this.realtime.emitDeliveryStatusUpdated({
      organizationId: tenant.organizationId,
      hubId: lockResult.value.delivery.hubId,
      deliveryId: lockResult.value.delivery.id,
      trackingToken: lockResult.value.delivery.trackingToken,
      from: DELIVERY_STATUSES.QUEUED,
      to: DELIVERY_STATUSES.ASSIGNED,
      assignedDriverId: lockResult.value.delivery.assignedDriverId,
      timestamp: new Date().toISOString(),
    });

    return lockResult.value;
  }

  public async acceptOffer(
    tenant: TenantContext,
    actorUser: UserRecord,
    assignmentId: string,
    meta: RequestMeta
  ): Promise<{ assignment: DeliveryAssignmentDto; delivery: DeliveryDto }> {
    const driver = await this.repos.drivers.findByOrgAndUser(
      tenant.organizationId,
      actorUser.id
    );
    if (!driver) {
      throw new AppError({
        code: ERROR_CODES.DRIVER_NOT_FOUND,
        message: 'Driver profile not found',
      });
    }

    const assignment = await this.repos.assignments.findByOrgAndId(
      tenant.organizationId,
      assignmentId
    );
    if (!assignment || assignment.driverId !== driver.id) {
      throw new AppError({
        code: ERROR_CODES.ASSIGNMENT_NOT_FOUND,
        message: 'Dispatch offer not found',
      });
    }
    if (assignment.status !== ASSIGNMENT_STATUSES.OFFERED) {
      throw new AppError({
        code: ERROR_CODES.CONFLICT_OFFER_ALREADY_RESOLVED,
        message: `Offer is already ${assignment.status}`,
      });
    }

    const now = new Date();
    if (assignment.expiresAt <= now) {
      await this.expireSingleOffer(assignment, now);
      throw new AppError({
        code: ERROR_CODES.CONFLICT_OFFER_ALREADY_RESOLVED,
        message: 'This dispatch offer has expired',
      });
    }

    const acceptedResult = await this.repos.runInTransaction(async (session) => {
      const accepted = await this.repos.assignments.transitionStatus({
        organizationId: tenant.organizationId,
        assignmentId: assignment.id,
        expectedStatus: ASSIGNMENT_STATUSES.OFFERED,
        toStatus: ASSIGNMENT_STATUSES.ACCEPTED,
        respondedAt: now,
        session,
      });
      if (!accepted) {
        throw new AppError({
          code: ERROR_CODES.CONFLICT_OFFER_ALREADY_RESOLVED,
          message: 'Offer was already resolved or expired',
        });
      }

      const updatedDelivery = await this.repos.deliveries.transitionStatus({
        organizationId: tenant.organizationId,
        deliveryId: accepted.deliveryId,
        expectedCurrentStatus: DELIVERY_STATUSES.QUEUED,
        toStatus: DELIVERY_STATUSES.ASSIGNED,
        assignedDriverId: driver.id,
        historyEntry: {
          from: DELIVERY_STATUSES.QUEUED,
          to: DELIVERY_STATUSES.ASSIGNED,
          actorId: actorUser.id,
          actorRole: tenant.role,
          reason: 'Accepted dispatch offer',
          timestamp: now,
        },
        session,
      });
      if (!updatedDelivery) {
        throw new AppError({
          code: ERROR_CODES.CONFLICT_DELIVERY_ALREADY_ASSIGNED,
          message: 'Delivery is no longer available for assignment',
        });
      }

      await this.repos.drivers.adjustCounters(
        tenant.organizationId,
        driver.id,
        { pendingOfferDelta: -1, activeDeliveryDelta: 1 },
        session
      );

      assertDispatchStateInvariant(
        updatedDelivery.deliveryStatus,
        accepted.status,
        {
          assignedDriverId: updatedDelivery.assignedDriverId,
          offerDriverId: driver.id,
        }
      );

      await this.repos.outboxEvents.append(
        {
          organizationId: tenant.organizationId,
          eventType: 'dispatch.accepted',
          aggregateType: 'Delivery',
          aggregateId: updatedDelivery.id,
          payload: {
            assignmentId: accepted.id,
            deliveryId: updatedDelivery.id,
            driverId: driver.id,
            assignedBy: accepted.assignedBy,
          },
        },
        session
      );

      await this.repos.auditLogs.append(
        {
          actorUserId: actorUser.id,
          organizationId: tenant.organizationId,
          actorRole: tenant.role,
          action: 'DISPATCH_OFFER_ACCEPTED',
          resourceType: 'DeliveryAssignment',
          resourceId: accepted.id,
          metadata: { deliveryId: updatedDelivery.id, driverId: driver.id },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
        },
        session
      );

      return {
        assignment: toAssignmentDto(accepted),
        delivery: toDeliveryDto(updatedDelivery),
      };
    });

    this.realtime.emitDispatchResolved({
      event: 'dispatch:accepted',
      organizationId: tenant.organizationId,
      hubId: acceptedResult.delivery.hubId,
      deliveryId: acceptedResult.delivery.id,
      driverId: driver.id,
      assignmentId: acceptedResult.assignment.id,
    });
    this.realtime.emitDeliveryStatusUpdated({
      organizationId: tenant.organizationId,
      hubId: acceptedResult.delivery.hubId,
      deliveryId: acceptedResult.delivery.id,
      trackingToken: acceptedResult.delivery.trackingToken,
      from: DELIVERY_STATUSES.QUEUED,
      to: DELIVERY_STATUSES.ASSIGNED,
      assignedDriverId: acceptedResult.delivery.assignedDriverId,
      timestamp: now.toISOString(),
    });

    return acceptedResult;
  }

  public async rejectOffer(
    tenant: TenantContext,
    actorUser: UserRecord,
    assignmentId: string,
    rejectionReason: string,
    meta: RequestMeta
  ): Promise<{
    assignment: DeliveryAssignmentDto;
    cascadedOffer: DeliveryAssignmentDto | null;
  }> {
    const driver = await this.repos.drivers.findByOrgAndUser(
      tenant.organizationId,
      actorUser.id
    );
    if (!driver) {
      throw new AppError({
        code: ERROR_CODES.DRIVER_NOT_FOUND,
        message: 'Driver profile not found',
      });
    }

    const assignment = await this.repos.assignments.findByOrgAndId(
      tenant.organizationId,
      assignmentId
    );
    if (!assignment || assignment.driverId !== driver.id) {
      throw new AppError({
        code: ERROR_CODES.ASSIGNMENT_NOT_FOUND,
        message: 'Dispatch offer not found',
      });
    }
    if (assignment.status !== ASSIGNMENT_STATUSES.OFFERED) {
      throw new AppError({
        code: ERROR_CODES.CONFLICT_OFFER_ALREADY_RESOLVED,
        message: `Offer is already ${assignment.status}`,
      });
    }

    const now = new Date();
    const result = await this.repos.runInTransaction(async (session) => {
      const updated = await this.repos.assignments.transitionStatus({
        organizationId: tenant.organizationId,
        assignmentId: assignment.id,
        expectedStatus: ASSIGNMENT_STATUSES.OFFERED,
        toStatus: ASSIGNMENT_STATUSES.REJECTED,
        respondedAt: now,
        rejectionReason,
        session,
      });
      if (!updated) {
        throw new AppError({
          code: ERROR_CODES.CONFLICT_OFFER_ALREADY_RESOLVED,
          message: 'Offer was already resolved',
        });
      }

      await this.repos.drivers.adjustCounters(
        tenant.organizationId,
        driver.id,
        { pendingOfferDelta: -1 },
        session
      );

      await this.repos.outboxEvents.append(
        {
          organizationId: tenant.organizationId,
          eventType: 'dispatch.rejected',
          aggregateType: 'DeliveryAssignment',
          aggregateId: updated.id,
          payload: {
            assignmentId: updated.id,
            deliveryId: updated.deliveryId,
            driverId: driver.id,
            rejectionReason,
          },
        },
        session
      );

      return updated;
    });
    const rejected = result;

    this.realtime.emitDispatchResolved({
      event: 'dispatch:rejected',
      organizationId: tenant.organizationId,
      hubId: driver.hubId,
      deliveryId: rejected.deliveryId,
      driverId: driver.id,
      assignmentId: rejected.id,
      reason: rejectionReason,
    });

    // Cascade cleanly to next best candidate (non-fatal if no drivers remain / max attempts hit)
    let cascadedOffer: DeliveryAssignmentDto | null = null;
    try {
      cascadedOffer = await this.autoAssignByOrg({
        organizationId: tenant.organizationId,
        deliveryId: rejected.deliveryId,
        actorUserId: actorUser.id,
        actorRole: 'SYSTEM',
        meta,
      });
    } catch {
      cascadedOffer = null;
    }

    return {
      assignment: toAssignmentDto(rejected),
      cascadedOffer,
    };
  }

  public async expireSingleOffer(
    offer: DeliveryAssignmentRecord,
    now: Date
  ): Promise<boolean> {
    const expired = await this.repos.runInTransaction(async (session) => {
      const updated = await this.repos.assignments.transitionStatus({
        organizationId: offer.organizationId,
        assignmentId: offer.id,
        expectedStatus: ASSIGNMENT_STATUSES.OFFERED,
        toStatus: ASSIGNMENT_STATUSES.EXPIRED,
        respondedAt: now,
        rejectionReason: 'Offer timed out after 45 seconds',
        session,
      });
      if (!updated) return null;

      await this.repos.drivers.adjustCounters(
        offer.organizationId,
        offer.driverId,
        { pendingOfferDelta: -1 },
        session
      );

      await this.repos.outboxEvents.append(
        {
          organizationId: offer.organizationId,
          eventType: 'dispatch.offer_expired',
          aggregateType: 'DeliveryAssignment',
          aggregateId: updated.id,
          payload: {
            assignmentId: updated.id,
            deliveryId: updated.deliveryId,
            driverId: updated.driverId,
            attemptNumber: updated.attemptNumber,
          },
        },
        session
      );

      return updated;
    });

    if (!expired) return false;

    this.realtime.emitDispatchResolved({
      event: 'dispatch:offer-expired',
      organizationId: expired.organizationId,
      deliveryId: expired.deliveryId,
      driverId: expired.driverId,
      assignmentId: expired.id,
    });

    try {
      await this.autoAssignByOrg({
        organizationId: expired.organizationId,
        deliveryId: expired.deliveryId,
        actorUserId: null,
        actorRole: 'SYSTEM',
      });
    } catch {
      // Escalation event already recorded by autoAssignByOrg when max attempts / no drivers
    }
    return true;
  }

  public async processExpiredOffers(now = new Date()): Promise<number> {
    const expiredList = await this.repos.assignments.findExpiredOffered(now, 50);
    let processed = 0;
    for (const offer of expiredList) {
      const ok = await this.expireSingleOffer(offer, now);
      if (ok) processed += 1;
    }
    return processed;
  }

  public async getMyDriverAssignments(
    tenant: TenantContext,
    actorUser: UserRecord
  ): Promise<DriverAssignmentsDto> {
    const driver = await this.repos.drivers.findByOrgAndUser(
      tenant.organizationId,
      actorUser.id
    );
    if (!driver) {
      throw new AppError({
        code: ERROR_CODES.DRIVER_NOT_FOUND,
        message: 'Driver profile not found in this organization',
      });
    }

    const [offers, activeDeliveriesPage, recent] = await Promise.all([
      this.repos.assignments.listByDriver(tenant.organizationId, driver.id, [
        ASSIGNMENT_STATUSES.OFFERED,
      ]),
      this.repos.deliveries.listByScope({
        organizationId: tenant.organizationId,
        assignedDriverId: driver.id,
        page: 1,
        limit: 50,
      }),
      this.repos.assignments.listByDriver(tenant.organizationId, driver.id),
    ]);

    const pendingOffers: DriverAssignmentsDto['pendingOffers'] = [];
    for (const offer of offers) {
      const del = await this.repos.deliveries.findByOrgAndId(
        tenant.organizationId,
        offer.deliveryId
      );
      if (del) {
        pendingOffers.push({
          assignment: toAssignmentDto(offer),
          delivery: toDeliveryDto(del),
        });
      }
    }

    const activeDeliveries = activeDeliveriesPage.items
      .filter(
        (d: DeliveryRecord) =>
          !['DELIVERED', 'CANCELLED', 'FAILED', 'RETURNED'].includes(
            d.deliveryStatus
          )
      )
      .map(toDeliveryDto);

    return {
      pendingOffers,
      activeDeliveries,
      recentAssignments: recent.slice(0, 15).map(toAssignmentDto),
    };
  }
}
