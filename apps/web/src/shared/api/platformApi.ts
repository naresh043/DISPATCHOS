import type {
  ApiResponse,
  AuditLogDto,
  OrganizationDto,
  OrganizationStatus,
  PaginatedResult,
  PlatformUpdateOrganizationInput,
} from '@dispatchos/shared';
import { baseApi, unwrapApiResponse } from './baseApi';

export const platformApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPlatformOrganizations: builder.query<
      PaginatedResult<OrganizationDto>,
      { page?: number; limit?: number; status?: OrganizationStatus; search?: string }
    >({
      query: (params) => ({
        url: '/platform/organizations',
        params,
      }),
      transformResponse: (res: ApiResponse<OrganizationDto[]>) => ({
        items: res.data,
        page: res.meta.page ?? 1,
        limit: res.meta.limit ?? 20,
        total: res.meta.total ?? res.data.length,
        totalPages: res.meta.totalPages ?? 1,
      }),
      providesTags: ['PlatformOrganizations'],
    }),

    updatePlatformOrganization: builder.mutation<
      OrganizationDto,
      { id: string; body: PlatformUpdateOrganizationInput }
    >({
      query: ({ id, body }) => ({
        url: `/platform/organizations/${id}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiResponse<OrganizationDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['PlatformOrganizations', 'PlatformAuditLogs'],
    }),

    getPlatformAuditLogs: builder.query<
      PaginatedResult<AuditLogDto>,
      {
        page?: number;
        limit?: number;
        organizationId?: string;
        action?: string;
      }
    >({
      query: (params) => ({
        url: '/platform/audit-logs',
        params,
      }),
      transformResponse: (res: ApiResponse<AuditLogDto[]>) => ({
        items: res.data,
        page: res.meta.page ?? 1,
        limit: res.meta.limit ?? 20,
        total: res.meta.total ?? res.data.length,
        totalPages: res.meta.totalPages ?? 1,
      }),
      providesTags: ['PlatformAuditLogs'],
    }),
  }),
});

export const {
  useGetPlatformOrganizationsQuery,
  useUpdatePlatformOrganizationMutation,
  useGetPlatformAuditLogsQuery,
} = platformApi;
