import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import {
  ERROR_CODES,
  type ApiErrorResponse,
  type ApiResponse,
  type AuthTokenResponseDto,
} from '@dispatchos/shared';
import { webEnv } from '@/app/env';
import { clearAuth, setCredentials } from '@/features/auth/authSlice';
import type { NormalizedApiError } from '@/shared/types/api';

export const CSRF_HEADER_NAME = 'x-dispatchos-csrf';
export const CSRF_HEADER_VALUE = '1';

const NON_REFRESHABLE_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
]);

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    record['success'] === false &&
    typeof record['message'] === 'string' &&
    typeof record['error'] === 'object' &&
    record['error'] !== null
  );
}

export function normalizeApiError(error: unknown): NormalizedApiError {
  if (error && typeof error === 'object' && 'status' in error) {
    const fetchErr = error as FetchBaseQueryError;

    if (typeof fetchErr.status === 'number') {
      if (isApiErrorResponse(fetchErr.data)) {
        return {
          status: fetchErr.status,
          code: fetchErr.data.error.code,
          message: fetchErr.data.message,
          details: fetchErr.data.error.details,
          requestId: fetchErr.data.meta.requestId,
        };
      }
      return {
        status: fetchErr.status,
        code:
          fetchErr.status >= 500
            ? ERROR_CODES.INTERNAL_SERVER_ERROR
            : ERROR_CODES.VALIDATION_ERROR,
        message: `Request failed with status ${fetchErr.status}`,
      };
    }

    if (fetchErr.status === 'FETCH_ERROR') {
      return {
        status: 'FETCH_ERROR',
        code: ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Unable to reach DispatchOS API server.',
      };
    }

    if (fetchErr.status === 'TIMEOUT_ERROR') {
      return {
        status: 'TIMEOUT_ERROR',
        code: ERROR_CODES.SERVICE_UNAVAILABLE,
        message: 'Request timed out while contacting DispatchOS API.',
      };
    }

    if (fetchErr.status === 'PARSING_ERROR') {
      return {
        status: 'PARSING_ERROR',
        code: ERROR_CODES.INTERNAL_SERVER_ERROR,
        message: 'Received an invalid response format from the server.',
      };
    }
  }

  return {
    status: 'CUSTOM_ERROR',
    code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    message:
      error instanceof Error ? error.message : 'An unexpected error occurred.',
  };
}

export function unwrapApiResponse<TData>(response: ApiResponse<TData>): TData {
  return response.data;
}

function getRequestUrl(args: string | FetchArgs): string {
  return typeof args === 'string' ? args : args.url;
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: webEnv.VITE_API_BASE_URL,
  credentials: 'include',
  prepareHeaders: (headers, { getState }) => {
    headers.set('Accept', 'application/json');
    const state = getState() as { auth?: { accessToken?: string | null } };
    const token = state.auth?.accessToken;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  },
});

// Module-level single-flight mutex: concurrent 401 responses share one /auth/refresh request
let refreshInFlight: Promise<boolean> | null = null;

export function resetRefreshMutexForTests(): void {
  refreshInFlight = null;
}

export const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  let result = await rawBaseQuery(args, api, extraOptions);

  const url = getRequestUrl(args);
  const pathOnly = url.split('?')[0] ?? url;
  const isNonRefreshable = NON_REFRESHABLE_PATHS.has(pathOnly);

  if (result.error && result.error.status === 401 && !isNonRefreshable) {
    if (!refreshInFlight) {
      refreshInFlight = (async () => {
        try {
          const refreshResult = await rawBaseQuery(
            {
              url: '/auth/refresh',
              method: 'POST',
              headers: { [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE },
            },
            api,
            extraOptions
          );

          if (
            refreshResult.data &&
            typeof refreshResult.data === 'object' &&
            'success' in refreshResult.data &&
            (refreshResult.data as ApiResponse<AuthTokenResponseDto>).success === true
          ) {
            const payload = (
              refreshResult.data as ApiResponse<AuthTokenResponseDto>
            ).data;
            api.dispatch(setCredentials(payload));
            return true;
          }

          api.dispatch(clearAuth());
          return false;
        } catch {
          api.dispatch(clearAuth());
          return false;
        } finally {
          refreshInFlight = null;
        }
      })();
    }

    const refreshed = await refreshInFlight;
    if (refreshed) {
      result = await rawBaseQuery(args, api, extraOptions);
    }
  }

  return result;
};

export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    'Health',
    'AuthSession',
    'CurrentOrganization',
    'OrganizationMembers',
    'PlatformOrganizations',
    'PlatformAuditLogs',
    'Hubs',
    'Zones',
    'Vehicles',
    'Drivers',
    'MyDriverProfile',
    'Deliveries',
    'CustomerOrders',
    'ApiKeys',
    'PublicOrgs',
    'DispatchQueue',
    'DriverAssignments',
    'DeliveryProof',
    'CustomerOtp',
  ],
  endpoints: () => ({}),
});
