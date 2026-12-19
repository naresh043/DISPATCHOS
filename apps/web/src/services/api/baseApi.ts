import {
  createApi,
  fetchBaseQuery,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { ERROR_CODES, type ApiErrorResponse, type ApiResponse } from '@dispatchos/shared';
import { webEnv } from '@/config/env';
import type { NormalizedApiError } from '@/types/api';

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

export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: fetchBaseQuery({
    baseUrl: webEnv.VITE_API_BASE_URL,
    credentials: 'include',
    prepareHeaders: (headers) => {
      headers.set('Accept', 'application/json');
      return headers;
    },
  }),
  tagTypes: ['Health'],
  endpoints: () => ({}),
});
