import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSIONS,
  GLOBAL_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  TENANT_ROLES,
  getPermissionsForGlobalRole,
  getPermissionsForTenantRole,
  hasGlobalPermission,
  hasTenantPermission,
  resolveEffectivePermissions,
} from '../src/rbac/index.js';

describe('Canonical RBAC', () => {
  it('defines the 29 canonical permissions cleanly without duplicates', () => {
    const unique = new Set(ALL_PERMISSIONS);
    expect(ALL_PERMISSIONS).toHaveLength(29);
    expect(unique.size).toBe(29);
  });

  it('keeps SUPER_ADMIN platform authorization separate from tenant permissions', () => {
    expect(hasGlobalPermission(GLOBAL_ROLES.SUPER_ADMIN, PERMISSIONS.PLATFORM_MANAGE)).toBe(true);
    expect(hasGlobalPermission(GLOBAL_ROLES.SUPER_ADMIN, PERMISSIONS.DELIVERIES_CREATE)).toBe(false);
    expect(hasGlobalPermission(GLOBAL_ROLES.SUPER_ADMIN, PERMISSIONS.DISPATCH_ASSIGN)).toBe(false);
    expect(hasGlobalPermission(GLOBAL_ROLES.SUPER_ADMIN, PERMISSIONS.BILLING_MANAGE)).toBe(false);

    expect(hasGlobalPermission(GLOBAL_ROLES.USER, PERMISSIONS.PLATFORM_MANAGE)).toBe(false);
  });

  it('grants billing.manage only to BUSINESS_OWNER and not BUSINESS_ADMIN', () => {
    expect(hasTenantPermission(TENANT_ROLES.BUSINESS_OWNER, PERMISSIONS.BILLING_MANAGE)).toBe(true);
    expect(hasTenantPermission(TENANT_ROLES.BUSINESS_ADMIN, PERMISSIONS.BILLING_MANAGE)).toBe(false);
    expect(hasTenantPermission(TENANT_ROLES.BUSINESS_ADMIN, PERMISSIONS.BILLING_READ)).toBe(true);
  });

  it('maps read/cancel/self permissions accurately across tenant roles', () => {
    expect(hasTenantPermission(TENANT_ROLES.HUB_MANAGER, PERMISSIONS.MEMBERS_READ)).toBe(true);
    expect(hasTenantPermission(TENANT_ROLES.HUB_MANAGER, PERMISSIONS.MEMBERS_WRITE)).toBe(false);
    expect(hasTenantPermission(TENANT_ROLES.DISPATCHER, PERMISSIONS.DISPATCH_READ)).toBe(true);
    expect(hasTenantPermission(TENANT_ROLES.DISPATCHER, PERMISSIONS.DISPATCH_ASSIGN)).toBe(true);
    expect(hasTenantPermission(TENANT_ROLES.DISPATCHER, PERMISSIONS.HUBS_WRITE)).toBe(false);

    expect(hasTenantPermission(TENANT_ROLES.DELIVERY_PARTNER, PERMISSIONS.DRIVERS_SELF_MANAGE)).toBe(true);
    expect(hasTenantPermission(TENANT_ROLES.DELIVERY_PARTNER, PERMISSIONS.DISPATCH_OFFER_RESPOND)).toBe(true);
    expect(hasTenantPermission(TENANT_ROLES.DELIVERY_PARTNER, PERMISSIONS.TRACKING_LOCATION_WRITE)).toBe(true);
    expect(hasTenantPermission(TENANT_ROLES.DELIVERY_PARTNER, PERMISSIONS.POD_SUBMIT)).toBe(true);
    expect(hasTenantPermission(TENANT_ROLES.DELIVERY_PARTNER, PERMISSIONS.POD_OVERRIDE)).toBe(false);
    expect(hasTenantPermission(TENANT_ROLES.DELIVERY_PARTNER, PERMISSIONS.DISPATCH_ASSIGN)).toBe(false);
    expect(hasTenantPermission(TENANT_ROLES.DELIVERY_PARTNER, PERMISSIONS.ORG_WRITE)).toBe(false);

    expect(hasTenantPermission(TENANT_ROLES.CUSTOMER, PERMISSIONS.DELIVERIES_CREATE)).toBe(true);
    expect(hasTenantPermission(TENANT_ROLES.CUSTOMER, PERMISSIONS.DELIVERIES_CANCEL)).toBe(true);
    expect(hasTenantPermission(TENANT_ROLES.CUSTOMER, PERMISSIONS.DELIVERIES_RATE)).toBe(true);
    expect(hasTenantPermission(TENANT_ROLES.CUSTOMER, PERMISSIONS.DISPATCH_ASSIGN)).toBe(false);
    expect(hasTenantPermission(TENANT_ROLES.CUSTOMER, PERMISSIONS.DELIVERIES_STATUS_UPDATE)).toBe(false);
    expect(hasTenantPermission(TENANT_ROLES.CUSTOMER, PERMISSIONS.POD_SUBMIT)).toBe(false);
    expect(hasTenantPermission(TENANT_ROLES.CUSTOMER, PERMISSIONS.ANALYTICS_READ)).toBe(false);
  });

  it('resolves combined effective permissions and exposes ROLE_PERMISSIONS', () => {
    const ownerPerms = getPermissionsForTenantRole(TENANT_ROLES.BUSINESS_OWNER);
    const adminPerms = getPermissionsForGlobalRole(GLOBAL_ROLES.SUPER_ADMIN);
    expect(ROLE_PERMISSIONS.BUSINESS_OWNER).toEqual(ownerPerms);
    expect(ROLE_PERMISSIONS.SUPER_ADMIN).toEqual(adminPerms);

    const combined = resolveEffectivePermissions({
      globalRole: GLOBAL_ROLES.USER,
      tenantRole: TENANT_ROLES.DISPATCHER,
    });
    expect(combined).toContain(PERMISSIONS.DISPATCH_ASSIGN);
    expect(combined).not.toContain(PERMISSIONS.PLATFORM_MANAGE);

    const superAdminOnly = resolveEffectivePermissions({
      globalRole: GLOBAL_ROLES.SUPER_ADMIN,
      tenantRole: null,
    });
    expect(superAdminOnly).toContain(PERMISSIONS.PLATFORM_MANAGE);
    expect(superAdminOnly).not.toContain(PERMISSIONS.DELIVERIES_READ);
    expect(superAdminOnly).not.toContain(PERMISSIONS.BILLING_MANAGE);
  });
});
