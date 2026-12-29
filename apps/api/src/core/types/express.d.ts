import 'express';
import type { GlobalRole, Permission, TenantRole } from '@dispatchos/shared';
import type { OrganizationRecord, UserRecord } from '../db/repositories/types.js';

export interface AuthContext {
  userId: string;
  user: UserRecord;
  globalRole: GlobalRole;
  activeOrganizationId: string | null;
  tokenIssuedAt: number | undefined;
}

export interface TenantContext {
  organizationId: string;
  organization: OrganizationRecord;
  membershipId: string;
  role: TenantRole;
  hubIds: string[];
  permissions: Permission[];
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
      tenant?: TenantContext;
    }
  }
}
