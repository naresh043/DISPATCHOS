import { describe, expect, it } from 'vitest';
import * as rootPkg from '../src/index.js';
import * as errorsPkg from '../src/errors/index.js';
import * as rbacPkg from '../src/rbac/index.js';
import * as stateMachinesPkg from '../src/state-machines/index.js';
import * as schemasPkg from '../src/schemas/index.js';
import * as typesPkg from '../src/types/index.js';

describe('Error Codes & Package Exports', () => {
  it('maps every error code to a valid 4xx/5xx HTTP status code', () => {
    const codes = Object.values(errorsPkg.ERROR_CODES);
    expect(codes.length).toBeGreaterThan(25);
    for (const code of codes) {
      const status = errorsPkg.getHttpStatusForErrorCode(code);
      expect(status).toBeGreaterThanOrEqual(400);
      expect(status).toBeLessThan(600);
    }
  });

  it('exports all modules cleanly from root barrel and subpaths', () => {
    expect(rootPkg.PERMISSIONS).toBe(rbacPkg.PERMISSIONS);
    expect(rootPkg.ERROR_CODES).toBe(errorsPkg.ERROR_CODES);
    expect(rootPkg.DELIVERY_STATUSES).toBe(stateMachinesPkg.DELIVERY_STATUSES);
    expect(rootPkg.createDeliverySchema).toBe(schemasPkg.createDeliverySchema);
    expect(typesPkg.PLAN_CODES.FREE).toBe('FREE');
  });
});
