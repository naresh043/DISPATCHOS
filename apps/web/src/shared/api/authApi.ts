import type {
  ApiResponse,
  AuthSessionDto,
  AuthTokenResponseDto,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  SwitchOrgInput,
} from '@dispatchos/shared';
import { clearAuth, setCredentials, setSession } from '@/features/auth/authSlice';
import {
  CSRF_HEADER_NAME,
  CSRF_HEADER_VALUE,
  baseApi,
  unwrapApiResponse,
} from './baseApi';

export const authApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    register: builder.mutation<AuthTokenResponseDto, RegisterInput>({
      query: (body) => ({
        url: '/auth/register',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<AuthTokenResponseDto>) =>
        unwrapApiResponse(res),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(setCredentials(data));
        } catch {
          // Error handled by caller
        }
      },
      invalidatesTags: ['AuthSession', 'CurrentOrganization', 'OrganizationMembers'],
    }),

    login: builder.mutation<AuthTokenResponseDto, LoginInput>({
      query: (body) => ({
        url: '/auth/login',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<AuthTokenResponseDto>) =>
        unwrapApiResponse(res),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(setCredentials(data));
        } catch {
          // Error handled by caller
        }
      },
      invalidatesTags: ['AuthSession', 'CurrentOrganization', 'OrganizationMembers'],
    }),

    refresh: builder.mutation<AuthTokenResponseDto, void>({
      query: () => ({
        url: '/auth/refresh',
        method: 'POST',
        headers: { [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      }),
      transformResponse: (res: ApiResponse<AuthTokenResponseDto>) =>
        unwrapApiResponse(res),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(setCredentials(data));
        } catch {
          dispatch(clearAuth());
        }
      },
    }),

    logout: builder.mutation<{ loggedOut: boolean }, void>({
      query: () => ({
        url: '/auth/logout',
        method: 'POST',
        headers: { [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
      }),
      transformResponse: (res: ApiResponse<{ loggedOut: boolean }>) =>
        unwrapApiResponse(res),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
        } finally {
          dispatch(clearAuth());
          dispatch(baseApi.util.resetApiState());
        }
      },
    }),

    logoutAll: builder.mutation<{ revokedCount: number }, void>({
      query: () => ({
        url: '/auth/logout-all',
        method: 'POST',
      }),
      transformResponse: (res: ApiResponse<{ revokedCount: number }>) =>
        unwrapApiResponse(res),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
        } finally {
          dispatch(clearAuth());
          dispatch(baseApi.util.resetApiState());
        }
      },
    }),

    getMe: builder.query<AuthSessionDto, void>({
      query: () => '/auth/me',
      transformResponse: (res: ApiResponse<AuthSessionDto>) =>
        unwrapApiResponse(res),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(setSession(data));
        } catch {
          // Handled by baseQueryWithReauth
        }
      },
      providesTags: ['AuthSession'],
    }),

    switchOrg: builder.mutation<AuthTokenResponseDto, SwitchOrgInput>({
      query: (body) => ({
        url: '/auth/switch-org',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<AuthTokenResponseDto>) =>
        unwrapApiResponse(res),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(setCredentials(data));
        } catch {
          // Handled by caller
        }
      },
      invalidatesTags: ['AuthSession', 'CurrentOrganization', 'OrganizationMembers'],
    }),

    forgotPassword: builder.mutation<{ requested: boolean }, ForgotPasswordInput>({
      query: (body) => ({
        url: '/auth/forgot-password',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<{ requested: boolean }>) =>
        unwrapApiResponse(res),
    }),

    resetPassword: builder.mutation<{ reset: boolean }, ResetPasswordInput>({
      query: (body) => ({
        url: '/auth/reset-password',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiResponse<{ reset: boolean }>) =>
        unwrapApiResponse(res),
    }),
  }),
});

export const {
  useRegisterMutation,
  useLoginMutation,
  useRefreshMutation,
  useLogoutMutation,
  useLogoutAllMutation,
  useGetMeQuery,
  useSwitchOrgMutation,
  useForgotPasswordMutation,
  useResetPasswordMutation,
} = authApi;
