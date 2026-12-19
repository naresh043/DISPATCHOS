export const GLOBAL_ROLES = {
  USER: 'USER',
  SUPER_ADMIN: 'SUPER_ADMIN',
} as const;

export type GlobalRole = (typeof GLOBAL_ROLES)[keyof typeof GLOBAL_ROLES];

export const TENANT_ROLES = {
  BUSINESS_OWNER: 'BUSINESS_OWNER',
  BUSINESS_ADMIN: 'BUSINESS_ADMIN',
  HUB_MANAGER: 'HUB_MANAGER',
  DISPATCHER: 'DISPATCHER',
  DELIVERY_PARTNER: 'DELIVERY_PARTNER',
  CUSTOMER: 'CUSTOMER',
} as const;

export type TenantRole = (typeof TENANT_ROLES)[keyof typeof TENANT_ROLES];

export const ALL_GLOBAL_ROLES: readonly GlobalRole[] = Object.values(GLOBAL_ROLES);
export const ALL_TENANT_ROLES: readonly TenantRole[] = Object.values(TENANT_ROLES);

export const PERMISSIONS = {
  // Platform (Super Admin global role only)
  PLATFORM_MANAGE: 'platform.manage',

  // Organization & Team
  ORG_READ: 'org.read',
  ORG_WRITE: 'org.write',
  MEMBERS_READ: 'members.read',
  MEMBERS_WRITE: 'members.write',
  APIKEYS_MANAGE: 'apikeys.manage',

  // Billing
  BILLING_READ: 'billing.read',
  BILLING_MANAGE: 'billing.manage',

  // Hubs & Zones
  HUBS_READ: 'hubs.read',
  HUBS_WRITE: 'hubs.write',
  ZONES_READ: 'zones.read',
  ZONES_WRITE: 'zones.write',

  // Drivers & Vehicles
  DRIVERS_READ: 'drivers.read',
  DRIVERS_MANAGE: 'drivers.manage',
  DRIVERS_SELF_MANAGE: 'drivers.self.manage',

  // Deliveries
  DELIVERIES_READ: 'deliveries.read',
  DELIVERIES_CREATE: 'deliveries.create',
  DELIVERIES_CANCEL: 'deliveries.cancel',
  DELIVERIES_STATUS_UPDATE: 'deliveries.status.update',
  DELIVERIES_RATE: 'deliveries.rate',

  // Dispatch
  DISPATCH_READ: 'dispatch.read',
  DISPATCH_ASSIGN: 'dispatch.assign',
  DISPATCH_OFFER_RESPOND: 'dispatch.offer.respond',

  // Tracking & POD
  TRACKING_READ: 'tracking.read',
  TRACKING_LOCATION_WRITE: 'tracking.location.write',
  POD_SUBMIT: 'pod.submit',
  POD_OVERRIDE: 'pod.override',

  // Analytics & Notifications
  ANALYTICS_READ: 'analytics.read',
  NOTIFICATIONS_READ: 'notifications.read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS);

export const GLOBAL_ROLE_PERMISSIONS: Record<GlobalRole, readonly Permission[]> = {
  [GLOBAL_ROLES.SUPER_ADMIN]: [
    PERMISSIONS.PLATFORM_MANAGE,
    PERMISSIONS.NOTIFICATIONS_READ,
  ],
  [GLOBAL_ROLES.USER]: [PERMISSIONS.NOTIFICATIONS_READ],
} as const;

export const TENANT_ROLE_PERMISSIONS: Record<TenantRole, readonly Permission[]> = {
  [TENANT_ROLES.BUSINESS_OWNER]: [
    PERMISSIONS.ORG_READ,
    PERMISSIONS.ORG_WRITE,
    PERMISSIONS.MEMBERS_READ,
    PERMISSIONS.MEMBERS_WRITE,
    PERMISSIONS.APIKEYS_MANAGE,
    PERMISSIONS.BILLING_READ,
    PERMISSIONS.BILLING_MANAGE,
    PERMISSIONS.HUBS_READ,
    PERMISSIONS.HUBS_WRITE,
    PERMISSIONS.ZONES_READ,
    PERMISSIONS.ZONES_WRITE,
    PERMISSIONS.DRIVERS_READ,
    PERMISSIONS.DRIVERS_MANAGE,
    PERMISSIONS.DELIVERIES_READ,
    PERMISSIONS.DELIVERIES_CREATE,
    PERMISSIONS.DELIVERIES_CANCEL,
    PERMISSIONS.DELIVERIES_STATUS_UPDATE,
    PERMISSIONS.DISPATCH_READ,
    PERMISSIONS.DISPATCH_ASSIGN,
    PERMISSIONS.TRACKING_READ,
    PERMISSIONS.POD_OVERRIDE,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.NOTIFICATIONS_READ,
  ],
  [TENANT_ROLES.BUSINESS_ADMIN]: [
    PERMISSIONS.ORG_READ,
    PERMISSIONS.ORG_WRITE,
    PERMISSIONS.MEMBERS_READ,
    PERMISSIONS.MEMBERS_WRITE,
    PERMISSIONS.APIKEYS_MANAGE,
    PERMISSIONS.BILLING_READ,
    PERMISSIONS.HUBS_READ,
    PERMISSIONS.HUBS_WRITE,
    PERMISSIONS.ZONES_READ,
    PERMISSIONS.ZONES_WRITE,
    PERMISSIONS.DRIVERS_READ,
    PERMISSIONS.DRIVERS_MANAGE,
    PERMISSIONS.DELIVERIES_READ,
    PERMISSIONS.DELIVERIES_CREATE,
    PERMISSIONS.DELIVERIES_CANCEL,
    PERMISSIONS.DELIVERIES_STATUS_UPDATE,
    PERMISSIONS.DISPATCH_READ,
    PERMISSIONS.DISPATCH_ASSIGN,
    PERMISSIONS.TRACKING_READ,
    PERMISSIONS.POD_OVERRIDE,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.NOTIFICATIONS_READ,
  ],
  [TENANT_ROLES.HUB_MANAGER]: [
    PERMISSIONS.ORG_READ,
    PERMISSIONS.MEMBERS_READ,
    PERMISSIONS.HUBS_READ,
    PERMISSIONS.ZONES_READ,
    PERMISSIONS.DRIVERS_READ,
    PERMISSIONS.DRIVERS_MANAGE,
    PERMISSIONS.DELIVERIES_READ,
    PERMISSIONS.DELIVERIES_CREATE,
    PERMISSIONS.DELIVERIES_CANCEL,
    PERMISSIONS.DELIVERIES_STATUS_UPDATE,
    PERMISSIONS.DISPATCH_READ,
    PERMISSIONS.DISPATCH_ASSIGN,
    PERMISSIONS.TRACKING_READ,
    PERMISSIONS.POD_OVERRIDE,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.NOTIFICATIONS_READ,
  ],
  [TENANT_ROLES.DISPATCHER]: [
    PERMISSIONS.ORG_READ,
    PERMISSIONS.HUBS_READ,
    PERMISSIONS.ZONES_READ,
    PERMISSIONS.DRIVERS_READ,
    PERMISSIONS.DELIVERIES_READ,
    PERMISSIONS.DELIVERIES_CREATE,
    PERMISSIONS.DELIVERIES_CANCEL,
    PERMISSIONS.DELIVERIES_STATUS_UPDATE,
    PERMISSIONS.DISPATCH_READ,
    PERMISSIONS.DISPATCH_ASSIGN,
    PERMISSIONS.TRACKING_READ,
    PERMISSIONS.POD_OVERRIDE,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.NOTIFICATIONS_READ,
  ],
  [TENANT_ROLES.DELIVERY_PARTNER]: [
    PERMISSIONS.DRIVERS_SELF_MANAGE,
    PERMISSIONS.DELIVERIES_READ,
    PERMISSIONS.DELIVERIES_STATUS_UPDATE,
    PERMISSIONS.DISPATCH_OFFER_RESPOND,
    PERMISSIONS.TRACKING_READ,
    PERMISSIONS.TRACKING_LOCATION_WRITE,
    PERMISSIONS.POD_SUBMIT,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.NOTIFICATIONS_READ,
  ],
  [TENANT_ROLES.CUSTOMER]: [
    PERMISSIONS.DELIVERIES_READ,
    PERMISSIONS.DELIVERIES_CREATE,
    PERMISSIONS.DELIVERIES_CANCEL,
    PERMISSIONS.DELIVERIES_RATE,
    PERMISSIONS.TRACKING_READ,
    PERMISSIONS.NOTIFICATIONS_READ,
  ],
} as const;

export const ROLE_PERMISSIONS = {
  ...GLOBAL_ROLE_PERMISSIONS,
  ...TENANT_ROLE_PERMISSIONS,
} as const;

export function getPermissionsForTenantRole(role: TenantRole): readonly Permission[] {
  return TENANT_ROLE_PERMISSIONS[role];
}

export function getPermissionsForGlobalRole(role: GlobalRole): readonly Permission[] {
  return GLOBAL_ROLE_PERMISSIONS[role];
}

export function hasTenantPermission(role: TenantRole, permission: Permission): boolean {
  return TENANT_ROLE_PERMISSIONS[role].includes(permission);
}

export function hasGlobalPermission(role: GlobalRole, permission: Permission): boolean {
  return GLOBAL_ROLE_PERMISSIONS[role].includes(permission);
}

export function resolveEffectivePermissions(input: {
  globalRole: GlobalRole;
  tenantRole?: TenantRole | null;
}): Permission[] {
  const perms = new Set<Permission>(GLOBAL_ROLE_PERMISSIONS[input.globalRole]);
  if (input.tenantRole) {
    for (const p of TENANT_ROLE_PERMISSIONS[input.tenantRole]) {
      perms.add(p);
    }
  }
  return Array.from(perms);
}

/**
 * Prevents privilege escalation when inviting or modifying tenant members:
 * - BUSINESS_OWNER may assign BUSINESS_ADMIN, HUB_MANAGER, DISPATCHER, DELIVERY_PARTNER.
 * - BUSINESS_ADMIN may assign HUB_MANAGER, DISPATCHER, DELIVERY_PARTNER (cannot create/modify owners or peer admins).
 * - Nobody can assign SUPER_ADMIN via tenant endpoints.
 */
export const ASSIGNABLE_ROLES_BY_ACTOR: Partial<
  Record<TenantRole, readonly TenantRole[]>
> = {
  [TENANT_ROLES.BUSINESS_OWNER]: [
    TENANT_ROLES.BUSINESS_ADMIN,
    TENANT_ROLES.HUB_MANAGER,
    TENANT_ROLES.DISPATCHER,
    TENANT_ROLES.DELIVERY_PARTNER,
  ],
  [TENANT_ROLES.BUSINESS_ADMIN]: [
    TENANT_ROLES.HUB_MANAGER,
    TENANT_ROLES.DISPATCHER,
    TENANT_ROLES.DELIVERY_PARTNER,
  ],
} as const;

export function canActorAssignTenantRole(
  actorRole: TenantRole,
  targetRole: TenantRole
): boolean {
  const allowed = ASSIGNABLE_ROLES_BY_ACTOR[actorRole];
  return allowed ? allowed.includes(targetRole) : false;
}

export function hasPermissionInList(
  permissions: readonly Permission[],
  required: Permission
): boolean {
  return permissions.includes(required);
}
