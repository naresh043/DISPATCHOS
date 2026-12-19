import type {
  ApiErrorDetail,
  ApiErrorResponse,
  ApiResponse,
  ErrorCode,
} from '@dispatchos/shared';

export type { ApiErrorDetail, ApiErrorResponse, ApiResponse, ErrorCode };

export interface NormalizedApiError {
  status: number | 'FETCH_ERROR' | 'PARSING_ERROR' | 'TIMEOUT_ERROR' | 'CUSTOM_ERROR';
  code: ErrorCode;
  message: string;
  details?: ApiErrorDetail['details'];
  requestId?: string;
}

export interface HealthData {
  status: 'ok';
  service: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
}
