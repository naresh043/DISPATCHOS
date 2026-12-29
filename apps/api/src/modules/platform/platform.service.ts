import {
  ERROR_CODES,
  type AuditLogDto,
  type OrganizationDto,
  type PlatformAuditLogsQueryInput,
  type PlatformOrganizationsQueryInput,
  type PlatformUpdateOrganizationInput,
} from '@dispatchos/shared';
import { toAuditLogDto, toOrganizationDto } from '../../core/db/mappers.js';
import type { Phase2Repositories, UserRecord } from '../../core/db/repositories/types.js';
import { AppError } from '../../core/utils/AppError.js';
import type { RequestMeta } from '../auth/auth.service.js';

export class PlatformService {
  private readonly repos: Phase2Repositories;

  constructor(repos: Phase2Repositories) {
    this.repos = repos;
  }

  public async listOrganizations(
    query: PlatformOrganizationsQueryInput
  ): Promise<{ items: OrganizationDto[]; total: number }> {
    const result = await this.repos.organizations.listAll({
      page: query.page,
      limit: query.limit,
      status: query.status,
      search: query.search,
    });
    return {
      items: result.items.map(toOrganizationDto),
      total: result.total,
    };
  }

  public async updateOrganizationStatus(
    actorUser: UserRecord,
    organizationId: string,
    input: PlatformUpdateOrganizationInput,
    meta: RequestMeta
  ): Promise<OrganizationDto> {
    const existing = await this.repos.organizations.findById(organizationId);
    if (!existing) {
      throw new AppError({
        code: ERROR_CODES.ORGANIZATION_NOT_FOUND,
        message: 'Organization not found',
      });
    }

    const updated = await this.repos.organizations.updateStatus(
      organizationId,
      input.status
    );
    if (!updated) {
      throw new AppError({
        code: ERROR_CODES.ORGANIZATION_NOT_FOUND,
        message: 'Organization not found',
      });
    }

    await this.repos.auditLogs.append({
      actorUserId: actorUser.id,
      organizationId: updated.id,
      actorRole: actorUser.globalRole,
      action:
        input.status === 'SUSPENDED'
          ? 'ORG_SUSPENDED'
          : input.status === 'ACTIVE'
            ? 'ORG_ACTIVATED'
            : 'ORG_STATUS_UPDATED',
      resourceType: 'Organization',
      resourceId: updated.id,
      metadata: {
        fromStatus: existing.status,
        toStatus: input.status,
        reason: input.reason ?? null,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return toOrganizationDto(updated);
  }

  public async listAuditLogs(
    query: PlatformAuditLogsQueryInput
  ): Promise<{ items: AuditLogDto[]; total: number }> {
    const result = await this.repos.auditLogs.list({
      page: query.page,
      limit: query.limit,
      organizationId: query.organizationId,
      actorUserId: query.actorUserId,
      action: query.action,
    });
    return {
      items: result.items.map(toAuditLogDto),
      total: result.total,
    };
  }
}
