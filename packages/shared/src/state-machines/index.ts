import { ERROR_CODES, type ErrorCode } from '../errors/index.js';

export class InvalidStateTransitionError extends Error {
  public readonly code: ErrorCode = ERROR_CODES.INVALID_STATE_TRANSITION;
  public readonly machine: string;
  public readonly from: string;
  public readonly to: string;

  constructor(machine: string, from: string, to: string, reason?: string) {
    super(
      reason ??
        `Invalid ${machine} state transition from "${from}" to "${to}".`
    );
    this.name = 'InvalidStateTransitionError';
    this.machine = machine;
    this.from = from;
    this.to = to;
  }
}

// ---------------------------------------------------------------------------
// 1. Delivery Lifecycle State Machine
// ---------------------------------------------------------------------------
export const DELIVERY_STATUSES = {
  CREATED: 'CREATED',
  QUEUED: 'QUEUED',
  ASSIGNED: 'ASSIGNED',
  PICKUP_EN_ROUTE: 'PICKUP_EN_ROUTE',
  PICKED_UP: 'PICKED_UP',
  IN_TRANSIT: 'IN_TRANSIT',
  ARRIVED: 'ARRIVED',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
  FAILED: 'FAILED',
  RETURNED: 'RETURNED',
} as const;

export type DeliveryStatus =
  (typeof DELIVERY_STATUSES)[keyof typeof DELIVERY_STATUSES];

export const ALL_DELIVERY_STATUSES: readonly DeliveryStatus[] =
  Object.values(DELIVERY_STATUSES);

export const DELIVERY_TRANSITIONS: Record<
  DeliveryStatus,
  readonly DeliveryStatus[]
> = {
  [DELIVERY_STATUSES.CREATED]: [
    DELIVERY_STATUSES.QUEUED,
    DELIVERY_STATUSES.CANCELLED,
  ],
  [DELIVERY_STATUSES.QUEUED]: [
    DELIVERY_STATUSES.ASSIGNED,
    DELIVERY_STATUSES.CANCELLED,
  ],
  [DELIVERY_STATUSES.ASSIGNED]: [
    DELIVERY_STATUSES.PICKUP_EN_ROUTE,
    DELIVERY_STATUSES.QUEUED,
    DELIVERY_STATUSES.CANCELLED,
  ],
  [DELIVERY_STATUSES.PICKUP_EN_ROUTE]: [
    DELIVERY_STATUSES.PICKED_UP,
    DELIVERY_STATUSES.FAILED,
  ],
  [DELIVERY_STATUSES.PICKED_UP]: [
    DELIVERY_STATUSES.IN_TRANSIT,
    DELIVERY_STATUSES.FAILED,
  ],
  [DELIVERY_STATUSES.IN_TRANSIT]: [
    DELIVERY_STATUSES.ARRIVED,
    DELIVERY_STATUSES.FAILED,
  ],
  [DELIVERY_STATUSES.ARRIVED]: [
    DELIVERY_STATUSES.DELIVERED,
    DELIVERY_STATUSES.FAILED,
  ],
  [DELIVERY_STATUSES.DELIVERED]: [],
  [DELIVERY_STATUSES.CANCELLED]: [],
  [DELIVERY_STATUSES.FAILED]: [DELIVERY_STATUSES.RETURNED],
  [DELIVERY_STATUSES.RETURNED]: [],
} as const;

export function canTransitionDelivery(
  from: DeliveryStatus,
  to: DeliveryStatus
): boolean {
  return DELIVERY_TRANSITIONS[from].includes(to);
}

export function assertDeliveryTransition(
  from: DeliveryStatus,
  to: DeliveryStatus
): void {
  if (!canTransitionDelivery(from, to)) {
    throw new InvalidStateTransitionError('Delivery', from, to);
  }
}

// ---------------------------------------------------------------------------
// 2. Delivery Assignment Lifecycle State Machine
// ---------------------------------------------------------------------------
export const ASSIGNMENT_STATUSES = {
  OFFERED: 'OFFERED',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
  COMPLETED: 'COMPLETED',
} as const;

export type AssignmentStatus =
  (typeof ASSIGNMENT_STATUSES)[keyof typeof ASSIGNMENT_STATUSES];

export const ALL_ASSIGNMENT_STATUSES: readonly AssignmentStatus[] =
  Object.values(ASSIGNMENT_STATUSES);

export const ASSIGNMENT_TRANSITIONS: Record<
  AssignmentStatus,
  readonly AssignmentStatus[]
> = {
  [ASSIGNMENT_STATUSES.OFFERED]: [
    ASSIGNMENT_STATUSES.ACCEPTED,
    ASSIGNMENT_STATUSES.REJECTED,
    ASSIGNMENT_STATUSES.EXPIRED,
    ASSIGNMENT_STATUSES.CANCELLED,
  ],
  [ASSIGNMENT_STATUSES.ACCEPTED]: [
    ASSIGNMENT_STATUSES.COMPLETED,
    ASSIGNMENT_STATUSES.CANCELLED,
  ],
  [ASSIGNMENT_STATUSES.REJECTED]: [],
  [ASSIGNMENT_STATUSES.EXPIRED]: [],
  [ASSIGNMENT_STATUSES.CANCELLED]: [],
  [ASSIGNMENT_STATUSES.COMPLETED]: [],
} as const;

export function canTransitionAssignment(
  from: AssignmentStatus,
  to: AssignmentStatus
): boolean {
  return ASSIGNMENT_TRANSITIONS[from].includes(to);
}

export function assertAssignmentTransition(
  from: AssignmentStatus,
  to: AssignmentStatus
): void {
  if (!canTransitionAssignment(from, to)) {
    throw new InvalidStateTransitionError('DeliveryAssignment', from, to);
  }
}

/**
 * Enforces the DispatchOS dispatch invariant:
 * - While an assignment is OFFERED, the delivery MUST remain QUEUED and unassigned.
 * - When ACCEPTED, the delivery cannot remain QUEUED and assignedDriverId must match offerDriverId.
 * - REJECTED / EXPIRED assignments must leave the delivery unassigned (never ASSIGNED to the rejected/expired driver).
 */
export function assertDispatchStateInvariant(
  deliveryStatus: DeliveryStatus,
  assignmentStatus: AssignmentStatus,
  drivers?: {
    assignedDriverId: string | null;
    offerDriverId: string;
  }
): void {
  if (assignmentStatus === ASSIGNMENT_STATUSES.OFFERED) {
    if (deliveryStatus !== DELIVERY_STATUSES.QUEUED) {
      throw new InvalidStateTransitionError(
        'DispatchInvariant',
        deliveryStatus,
        DELIVERY_STATUSES.ASSIGNED,
        `Delivery must remain QUEUED while assignment is OFFERED (found deliveryStatus="${deliveryStatus}").`
      );
    }
    if (drivers && drivers.assignedDriverId !== null) {
      throw new InvalidStateTransitionError(
        'DispatchInvariant',
        deliveryStatus,
        DELIVERY_STATUSES.ASSIGNED,
        'Delivery assignedDriverId must remain null while assignment is OFFERED.'
      );
    }
  }

  if (assignmentStatus === ASSIGNMENT_STATUSES.ACCEPTED) {
    if (
      deliveryStatus === DELIVERY_STATUSES.CREATED ||
      deliveryStatus === DELIVERY_STATUSES.QUEUED ||
      deliveryStatus === DELIVERY_STATUSES.CANCELLED
    ) {
      throw new InvalidStateTransitionError(
        'DispatchInvariant',
        deliveryStatus,
        DELIVERY_STATUSES.ASSIGNED,
        `Delivery cannot be "${deliveryStatus}" when assignment is ACCEPTED.`
      );
    }
    if (drivers && drivers.assignedDriverId !== drivers.offerDriverId) {
      throw new InvalidStateTransitionError(
        'DispatchInvariant',
        deliveryStatus,
        DELIVERY_STATUSES.ASSIGNED,
        'Delivery assignedDriverId must match the driver who accepted the offer.'
      );
    }
  }

  if (
    assignmentStatus === ASSIGNMENT_STATUSES.REJECTED ||
    assignmentStatus === ASSIGNMENT_STATUSES.EXPIRED
  ) {
    if (deliveryStatus === DELIVERY_STATUSES.ASSIGNED) {
      throw new InvalidStateTransitionError(
        'DispatchInvariant',
        deliveryStatus,
        DELIVERY_STATUSES.ASSIGNED,
        `Delivery cannot be ASSIGNED when assignment is ${assignmentStatus}.`
      );
    }
    if (drivers && drivers.assignedDriverId === drivers.offerDriverId) {
      throw new InvalidStateTransitionError(
        'DispatchInvariant',
        deliveryStatus,
        DELIVERY_STATUSES.ASSIGNED,
        `Delivery cannot be assigned to driver "${drivers.offerDriverId}" after assignment is ${assignmentStatus}.`
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Independent Payment Lifecycle State Machine
// ---------------------------------------------------------------------------
export const PAYMENT_STATUSES = {
  PENDING: 'PENDING',
  AUTHORIZED: 'AUTHORIZED',
  PAID: 'PAID',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
} as const;

export type PaymentStatus =
  (typeof PAYMENT_STATUSES)[keyof typeof PAYMENT_STATUSES];

export const ALL_PAYMENT_STATUSES: readonly PaymentStatus[] =
  Object.values(PAYMENT_STATUSES);

export const PAYMENT_TRANSITIONS: Record<
  PaymentStatus,
  readonly PaymentStatus[]
> = {
  [PAYMENT_STATUSES.PENDING]: [
    PAYMENT_STATUSES.AUTHORIZED,
    PAYMENT_STATUSES.PAID,
    PAYMENT_STATUSES.FAILED,
  ],
  [PAYMENT_STATUSES.AUTHORIZED]: [
    PAYMENT_STATUSES.PAID,
    PAYMENT_STATUSES.FAILED,
    PAYMENT_STATUSES.REFUNDED,
  ],
  [PAYMENT_STATUSES.PAID]: [PAYMENT_STATUSES.REFUNDED],
  [PAYMENT_STATUSES.FAILED]: [PAYMENT_STATUSES.PENDING],
  [PAYMENT_STATUSES.REFUNDED]: [],
} as const;

export function canTransitionPayment(
  from: PaymentStatus,
  to: PaymentStatus
): boolean {
  return PAYMENT_TRANSITIONS[from].includes(to);
}

export function assertPaymentTransition(
  from: PaymentStatus,
  to: PaymentStatus
): void {
  if (!canTransitionPayment(from, to)) {
    throw new InvalidStateTransitionError('Payment', from, to);
  }
}

// ---------------------------------------------------------------------------
// 4. Intake Channels & Subscription Lifecycle (Delivery Orders / Billing)
// ---------------------------------------------------------------------------
export const INTAKE_CHANNELS = {
  DASHBOARD: 'DASHBOARD',
  CUSTOMER_PORTAL: 'CUSTOMER_PORTAL',
  EXTERNAL_API: 'EXTERNAL_API',
} as const;

export type IntakeChannel =
  (typeof INTAKE_CHANNELS)[keyof typeof INTAKE_CHANNELS];

export const SUBSCRIPTION_STATUSES = {
  TRIALING: 'TRIALING',
  ACTIVE: 'ACTIVE',
  PAST_DUE: 'PAST_DUE',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
} as const;

export type SubscriptionStatus =
  (typeof SUBSCRIPTION_STATUSES)[keyof typeof SUBSCRIPTION_STATUSES];

export const ALL_SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] =
  Object.values(SUBSCRIPTION_STATUSES);

export const SUBSCRIPTION_TRANSITIONS: Record<
  SubscriptionStatus,
  readonly SubscriptionStatus[]
> = {
  [SUBSCRIPTION_STATUSES.TRIALING]: [
    SUBSCRIPTION_STATUSES.ACTIVE,
    SUBSCRIPTION_STATUSES.CANCELLED,
    SUBSCRIPTION_STATUSES.EXPIRED,
  ],
  [SUBSCRIPTION_STATUSES.ACTIVE]: [
    SUBSCRIPTION_STATUSES.PAST_DUE,
    SUBSCRIPTION_STATUSES.CANCELLED,
    SUBSCRIPTION_STATUSES.EXPIRED,
  ],
  [SUBSCRIPTION_STATUSES.PAST_DUE]: [
    SUBSCRIPTION_STATUSES.ACTIVE,
    SUBSCRIPTION_STATUSES.CANCELLED,
    SUBSCRIPTION_STATUSES.EXPIRED,
  ],
  [SUBSCRIPTION_STATUSES.CANCELLED]: [SUBSCRIPTION_STATUSES.ACTIVE],
  [SUBSCRIPTION_STATUSES.EXPIRED]: [SUBSCRIPTION_STATUSES.ACTIVE],
} as const;

export function canTransitionSubscription(
  from: SubscriptionStatus,
  to: SubscriptionStatus
): boolean {
  return SUBSCRIPTION_TRANSITIONS[from].includes(to);
}

export function assertSubscriptionTransition(
  from: SubscriptionStatus,
  to: SubscriptionStatus
): void {
  if (!canTransitionSubscription(from, to)) {
    throw new InvalidStateTransitionError('Subscription', from, to);
  }
}
