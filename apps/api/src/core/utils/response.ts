import type { Request, Response } from 'express';
import type {
  ApiErrorDetail,
  ApiErrorResponse,
  ApiResponse,
  ResponseMeta,
} from '@dispatchos/shared';

export function sendSuccess<TData>(
  req: Request,
  res: Response,
  options: {
    statusCode?: number;
    message: string;
    data: TData;
    meta?: Omit<ResponseMeta, 'requestId'>;
  }
): Response<ApiResponse<TData>> {
  const payload: ApiResponse<TData> = {
    success: true,
    message: options.message,
    data: options.data,
    meta: {
      ...options.meta,
      requestId: req.requestId,
    },
  };
  return res.status(options.statusCode ?? 200).json(payload);
}

export function sendError(
  req: Request,
  res: Response,
  options: {
    statusCode: number;
    message: string;
    error: ApiErrorDetail;
  }
): Response<ApiErrorResponse> {
  const payload: ApiErrorResponse = {
    success: false,
    message: options.message,
    error: options.error,
    meta: {
      requestId: req.requestId,
    },
  };
  return res.status(options.statusCode).json(payload);
}
