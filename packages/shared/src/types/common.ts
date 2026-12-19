import type { ErrorCode } from '../errors/index.js';

export type ISODateString = string;
export type EntityId = string;

export interface GeoPoint {
  type: 'Point';
  /** [longitude, latitude] in GeoJSON order */
  coordinates: [number, number];
}

export interface GeoPolygon {
  type: 'Polygon';
  /** Linear rings of [longitude, latitude] pairs; outer ring must be closed */
  coordinates: [number, number][][];
}

export interface PaginationQuery {
  page: number;
  limit: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface ResponseMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  requestId: string;
}

export interface ApiResponse<TData = unknown> {
  success: true;
  message: string;
  data: TData;
  meta: ResponseMeta;
}

export interface ApiErrorDetail {
  code: ErrorCode;
  details?: Record<string, unknown> | Array<{ path: string; message: string }>;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  error: ApiErrorDetail;
  meta: {
    requestId: string;
  };
}

export interface PaginatedResult<TItem> {
  items: TItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
