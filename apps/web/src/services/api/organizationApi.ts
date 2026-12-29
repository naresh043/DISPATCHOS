import type {
  AcceptInvitationInput,
  ApiResponse,
  CreateOrganizationInput,
  InviteMemberInput,
  MembershipDto,
  MembershipStatus,
  OrganizationDto,
  PaginatedResult,
  TenantRole,
  UpdateMemberRoleInput,
  UpdateOrganizationInput,
} from '@dispatchos/shared';
import { setAccessToken } from '@/features/auth/authSlice';
import { baseApi, unwrapApiResponse } from './baseApi';

export interface CreateOrgResponse {
  organization: OrganizationDto;
  accessToken: string;
  expiresInSeconds: number;
}

export const organizationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    createOrganization: builder.mutation<CreateOrgResponse, CreateOrganizationInput>({
      query: (body) => ({
        url: '/organizations',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<CreateOrgResponse>) =>
        unwrapApiResponse(res),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            setAccessToken({
              accessToken: data.accessToken,
              expiresInSeconds: data.expiresInSeconds,
            })
          );
        } catch {
          // Handled by caller
        }
      },
      invalidatesTags: ['AuthSession', 'CurrentOrganization', 'OrganizationMembers'],
    }),

    getCurrentOrganization: builder.query<OrganizationDto, void>({
      query: () => '/organizations/current',
      transformResponse: (res: ApiResponse<OrganizationDto>) =>
        unwrapApiResponse(res),
      providesTags: ['CurrentOrganization'],
    }),

    updateCurrentOrganization: builder.mutation<
      OrganizationDto,
      UpdateOrganizationInput
    >({
      query: (body) => ({
        url: '/organizations/current',
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiResponse<OrganizationDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['CurrentOrganization', 'AuthSession'],
    }),

    getMembers: builder.query<
      PaginatedResult<MembershipDto>,
      { page?: number; limit?: number; status?: MembershipStatus; role?: TenantRole }
    >({
      query: (params) => ({
        url: '/organizations/members',
        params,
      }),
      transformResponse: (res: ApiResponse<MembershipDto[]>) => ({
        items: res.data,
        page: res.meta.page ?? 1,
        limit: res.meta.limit ?? 20,
        total: res.meta.total ?? res.data.length,
        totalPages: res.meta.totalPages ?? 1,
      }),
      providesTags: ['OrganizationMembers'],
    }),

    inviteMember: builder.mutation<MembershipDto, InviteMemberInput>({
      query: (body) => ({
        url: '/organizations/members/invite',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<MembershipDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['OrganizationMembers'],
    }),

    acceptInvitation: builder.mutation<MembershipDto, AcceptInvitationInput>({
      query: (body) => ({
        url: '/organizations/invitations/accept',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<MembershipDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['AuthSession', 'OrganizationMembers'],
    }),

    updateMemberRole: builder.mutation<
      MembershipDto,
      { id: string; body: UpdateMemberRoleInput }
    >({
      query: ({ id, body }) => ({
        url: `/organizations/members/${id}/role`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiResponse<MembershipDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['OrganizationMembers'],
    }),

    revokeMember: builder.mutation<MembershipDto, string>({
      query: (id) => ({
        url: `/organizations/members/${id}`,
        method: 'DELETE',
      }),
      transformResponse: (res: ApiResponse<MembershipDto>) =>
        unwrapApiResponse(res),
      invalidatesTags: ['OrganizationMembers', 'Drivers'],
    }),
  }),
});

export const {
  useCreateOrganizationMutation,
  useGetCurrentOrganizationQuery,
  useUpdateCurrentOrganizationMutation,
  useGetMembersQuery,
  useInviteMemberMutation,
  useAcceptInvitationMutation,
  useUpdateMemberRoleMutation,
  useRevokeMemberMutation,
} = organizationApi;
