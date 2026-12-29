import {
  type ApiErrorDetail,
  type ErrorCode,
  getHttpStatusForErrorCode,
} from '@dispatchos/shared';

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: ApiErrorDetail['details'];
  public readonly isOperational: boolean;

  constructor(options: {
    code: ErrorCode;
    message: string;
    statusCode?: number;
    details?: ApiErrorDetail['details'];
    isOperational?: boolean;
  }) {
    super(options.message);
    this.name = 'AppError';
    this.code = options.code;
    this.statusCode =
      options.statusCode ?? getHttpStatusForErrorCode(options.code);
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
  }
}
