import { describe, expect, it } from 'vitest';
import {
  ASSIGNMENT_STATUSES,
  DELIVERY_STATUSES,
  InvalidStateTransitionError,
  PAYMENT_STATUSES,
  SUBSCRIPTION_STATUSES,
  assertAssignmentTransition,
  assertDeliveryTransition,
  assertDispatchStateInvariant,
  assertPaymentTransition,
  assertSubscriptionTransition,
  canTransitionAssignment,
  canTransitionDelivery,
  canTransitionPayment,
  canTransitionSubscription,
} from '../src/state-machines/index.js';

describe('State Machines', () => {
  it('allows valid delivery lifecycle transitions and rejects invalid ones', () => {
    expect(canTransitionDelivery(DELIVERY_STATUSES.CREATED, DELIVERY_STATUSES.QUEUED)).toBe(true);
    expect(canTransitionDelivery(DELIVERY_STATUSES.QUEUED, DELIVERY_STATUSES.ASSIGNED)).toBe(true);
    expect(canTransitionDelivery(DELIVERY_STATUSES.ASSIGNED, DELIVERY_STATUSES.PICKUP_EN_ROUTE)).toBe(true);
    expect(canTransitionDelivery(DELIVERY_STATUSES.ARRIVED, DELIVERY_STATUSES.DELIVERED)).toBe(true);
    expect(canTransitionDelivery(DELIVERY_STATUSES.FAILED, DELIVERY_STATUSES.RETURNED)).toBe(true);

    // Invalid skips and terminal state mutations
    expect(canTransitionDelivery(DELIVERY_STATUSES.CREATED, DELIVERY_STATUSES.DELIVERED)).toBe(false);
    expect(canTransitionDelivery(DELIVERY_STATUSES.DELIVERED, DELIVERY_STATUSES.CANCELLED)).toBe(false);
    expect(canTransitionDelivery(DELIVERY_STATUSES.PICKED_UP, DELIVERY_STATUSES.CANCELLED)).toBe(false);

    // Every delivery terminal state rejects all transitions
    for (const terminal of [
      DELIVERY_STATUSES.DELIVERED,
      DELIVERY_STATUSES.CANCELLED,
      DELIVERY_STATUSES.RETURNED,
    ]) {
      expect(() =>
        assertDeliveryTransition(terminal, DELIVERY_STATUSES.QUEUED)
      ).toThrow(InvalidStateTransitionError);
    }
  });

  it('enforces assignment lifecycle, terminal states, and dispatch invariants', () => {
    expect(canTransitionAssignment(ASSIGNMENT_STATUSES.OFFERED, ASSIGNMENT_STATUSES.ACCEPTED)).toBe(true);
    expect(canTransitionAssignment(ASSIGNMENT_STATUSES.OFFERED, ASSIGNMENT_STATUSES.REJECTED)).toBe(true);
    expect(canTransitionAssignment(ASSIGNMENT_STATUSES.OFFERED, ASSIGNMENT_STATUSES.EXPIRED)).toBe(true);
    expect(canTransitionAssignment(ASSIGNMENT_STATUSES.REJECTED, ASSIGNMENT_STATUSES.ACCEPTED)).toBe(false);

    // Every assignment terminal state rejects further transitions
    for (const terminal of [
      ASSIGNMENT_STATUSES.REJECTED,
      ASSIGNMENT_STATUSES.EXPIRED,
      ASSIGNMENT_STATUSES.CANCELLED,
      ASSIGNMENT_STATUSES.COMPLETED,
    ]) {
      expect(() =>
        assertAssignmentTransition(terminal, ASSIGNMENT_STATUSES.ACCEPTED)
      ).toThrow(InvalidStateTransitionError);
    }

    // Valid invariant: delivery stays QUEUED and unassigned while OFFERED
    expect(() =>
      assertDispatchStateInvariant(DELIVERY_STATUSES.QUEUED, ASSIGNMENT_STATUSES.OFFERED, {
        assignedDriverId: null,
        offerDriverId: 'driver-1',
      })
    ).not.toThrow();

    // Valid invariant: delivery becomes ASSIGNED to the exact accepting driver
    expect(() =>
      assertDispatchStateInvariant(DELIVERY_STATUSES.ASSIGNED, ASSIGNMENT_STATUSES.ACCEPTED, {
        assignedDriverId: 'driver-1',
        offerDriverId: 'driver-1',
      })
    ).not.toThrow();

    // Invalid invariant: assignedDriverId set while still OFFERED
    expect(() =>
      assertDispatchStateInvariant(DELIVERY_STATUSES.QUEUED, ASSIGNMENT_STATUSES.OFFERED, {
        assignedDriverId: 'driver-1',
        offerDriverId: 'driver-1',
      })
    ).toThrow(InvalidStateTransitionError);

    // Invalid invariant: delivery ASSIGNED while still OFFERED
    expect(() =>
      assertDispatchStateInvariant(DELIVERY_STATUSES.ASSIGNED, ASSIGNMENT_STATUSES.OFFERED)
    ).toThrow(InvalidStateTransitionError);

    // Invalid invariant: ACCEPTED with mismatched assignedDriverId
    expect(() =>
      assertDispatchStateInvariant(DELIVERY_STATUSES.ASSIGNED, ASSIGNMENT_STATUSES.ACCEPTED, {
        assignedDriverId: 'driver-2',
        offerDriverId: 'driver-1',
      })
    ).toThrow(InvalidStateTransitionError);

    // Invalid invariant: ACCEPTED while delivery is still QUEUED
    expect(() =>
      assertDispatchStateInvariant(DELIVERY_STATUSES.QUEUED, ASSIGNMENT_STATUSES.ACCEPTED, {
        assignedDriverId: 'driver-1',
        offerDriverId: 'driver-1',
      })
    ).toThrow(InvalidStateTransitionError);

    // Invalid invariant: delivery ASSIGNED when REJECTED or EXPIRED
    expect(() =>
      assertDispatchStateInvariant(DELIVERY_STATUSES.ASSIGNED, ASSIGNMENT_STATUSES.REJECTED)
    ).toThrow(InvalidStateTransitionError);
    expect(() =>
      assertDispatchStateInvariant(DELIVERY_STATUSES.ASSIGNED, ASSIGNMENT_STATUSES.EXPIRED)
    ).toThrow(InvalidStateTransitionError);
  });

  it('validates independent payment and subscription transitions', () => {
    expect(canTransitionPayment(PAYMENT_STATUSES.PENDING, PAYMENT_STATUSES.PAID)).toBe(true);
    expect(canTransitionPayment(PAYMENT_STATUSES.PAID, PAYMENT_STATUSES.REFUNDED)).toBe(true);
    expect(canTransitionPayment(PAYMENT_STATUSES.REFUNDED, PAYMENT_STATUSES.PAID)).toBe(false);
    expect(() =>
      assertPaymentTransition(PAYMENT_STATUSES.REFUNDED, PAYMENT_STATUSES.PENDING)
    ).toThrow(InvalidStateTransitionError);

    expect(canTransitionSubscription(SUBSCRIPTION_STATUSES.TRIALING, SUBSCRIPTION_STATUSES.ACTIVE)).toBe(true);
    expect(canTransitionSubscription(SUBSCRIPTION_STATUSES.PAST_DUE, SUBSCRIPTION_STATUSES.CANCELLED)).toBe(true);
    expect(() =>
      assertSubscriptionTransition(SUBSCRIPTION_STATUSES.ACTIVE, SUBSCRIPTION_STATUSES.TRIALING)
    ).toThrow(InvalidStateTransitionError);
  });
});
