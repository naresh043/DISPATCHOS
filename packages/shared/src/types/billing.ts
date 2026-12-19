import type {
  PaymentStatus,
  SubscriptionStatus,
} from '../state-machines/index.js';
import type { EntityId, ISODateString } from './common.js';

export const PLAN_CODES = {
  FREE: 'FREE',
  STARTER: 'STARTER',
  PROFESSIONAL: 'PROFESSIONAL',
  ENTERPRISE: 'ENTERPRISE',
} as const;

export type PlanCode = (typeof PLAN_CODES)[keyof typeof PLAN_CODES];

export const BILLING_CYCLES = {
  MONTHLY: 'MONTHLY',
  ANNUAL: 'ANNUAL',
} as const;

export type BillingCycle = (typeof BILLING_CYCLES)[keyof typeof BILLING_CYCLES];

export const PAYMENT_PROVIDERS = {
  SANDBOX: 'SANDBOX',
  RAZORPAY: 'RAZORPAY',
  STRIPE: 'STRIPE',
} as const;

export type PaymentProvider =
  (typeof PAYMENT_PROVIDERS)[keyof typeof PAYMENT_PROVIDERS];

export interface PlanLimits {
  maxHubs: number;
  maxDrivers: number;
  maxMembers: number;
  maxMonthlyDeliveries: number;
  autoDispatchEnabled: boolean;
  apiAccessEnabled: boolean;
}

export interface PlanDto {
  id: EntityId;
  code: PlanCode;
  name: string;
  monthlyPriceMinor: number;
  annualPriceMinor: number;
  currency: string;
  limits: PlanLimits;
  isActive: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface SubscriptionUsage {
  deliveriesCount: number;
}

export interface SubscriptionDto {
  id: EntityId;
  organizationId: EntityId;
  planId: EntityId;
  plan?: PlanDto;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  currentPeriodStart: ISODateString;
  currentPeriodEnd: ISODateString;
  usageThisPeriod: SubscriptionUsage;
  cancelAtPeriodEnd: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface PaymentDto {
  id: EntityId;
  organizationId: EntityId;
  subscriptionId: EntityId;
  provider: PaymentProvider;
  providerOrderId: string;
  providerPaymentId: string | null;
  amountMinor: number;
  currency: string;
  status: PaymentStatus;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitPriceMinor: number;
  totalMinor: number;
}

export const INVOICE_STATUSES = {
  PAID: 'PAID',
  VOID: 'VOID',
  OPEN: 'OPEN',
} as const;

export type InvoiceStatus =
  (typeof INVOICE_STATUSES)[keyof typeof INVOICE_STATUSES];

export interface InvoiceDto {
  id: EntityId;
  organizationId: EntityId;
  subscriptionId: EntityId;
  paymentId: EntityId;
  invoiceNumber: string;
  lineItems: InvoiceLineItem[];
  totalMinor: number;
  currency: string;
  issuedAt: ISODateString;
  status: InvoiceStatus;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}
