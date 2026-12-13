/** Normalises any thrown value into an `AppError` with a stable machine-readable code. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details: Readonly<Record<string, string | number>>;

  constructor(
    code: ErrorCode,
    message: string,
    details: Readonly<Record<string, string | number>> = {},
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }

  static from(error: unknown): AppError {
    if (error instanceof AppError) {
      return error;
    }
    const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
    return new AppError('UNKNOWN', message || 'Unknown error', {}, { cause: error });
  }
}

/** Stable, exhaustive list of error codes shared by the extension. */
export const ErrorCodes = [
  'INVALID_INPUT',
  'NOT_FOUND',
  'NO_RELEASES',
  'RATE_LIMITED',
  'FORBIDDEN',
  'HTTP_ERROR',
  'NETWORK',
  'BAD_RESPONSE',
  'STORAGE',
  'UNAUTHORIZED',
  'DOWNLOAD_FAILED',
  'UNKNOWN',
] as const;

export type ErrorCode = (typeof ErrorCodes)[number];
