import type { ErrorCode } from '@life/contract';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { DrizzleQueryError } from 'drizzle-orm';
import type { Response } from 'express';

const STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  REGISTRATION_CLOSED: 403,
  SETUP_CODE_INVALID: 403,
  WRONG_PASSWORD: 403,
  FORBIDDEN_ORIGIN: 403,
  NOT_FOUND: 404,
  AREA_NAME_TAKEN: 409,
  AREA_NOT_EMPTY: 409,
  CATEGORY_NAME_TAKEN: 409,
  LABEL_NAME_TAKEN: 409,
  INBOX_PROTECTED: 409,
  NOT_A_COURSE: 409,
  ENTRY_OVERLAP: 409,
  ENTRY_IN_FUTURE: 422,
  NOTICE_NOT_SENT: 502,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

/** The one way to fail a request on purpose. The web app translates `code`; `message` is for developers. */
export class ApiException extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.status = STATUS[code];
  }
}

export const notFound = (what: string) => new ApiException('NOT_FOUND', `${what} not found`);

/** The only way to recognise a broken constraint: error codes differ between a local file and Turso, the message does not. */
export function violates(error: unknown, kind: 'UNIQUE' | 'FOREIGN KEY'): boolean {
  const cause = (error as { cause?: unknown } | null)?.cause ?? error;
  return String((cause as Error | null)?.message).includes(`${kind} constraint failed`);
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Api');

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const e = this.toApiException(error);
    if (response.headersSent) return;
    response.status(e.status).json({ error: { code: e.code, message: e.message, ...(e.fields ? { fields: e.fields } : {}) } });
  }

  private toApiException(error: unknown): ApiException {
    if (error instanceof ApiException) return error;
    const status = error instanceof HttpException ? error.getStatus() : (error as { status?: unknown } | null)?.status;
    if (status === 404) return new ApiException('NOT_FOUND', 'No such address');
    // Malformed or oversized JSON is rejected by the body parser before any handler runs.
    if (typeof status === 'number' && status >= 400 && status < 500) return new ApiException('VALIDATION', 'The request could not be read');
    // A query error's own text includes its parameters, which can be private notes or password hashes.
    if (error instanceof DrizzleQueryError) this.logger.error(`${error.query}\n${String(error.cause)}`);
    else this.logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    return new ApiException('INTERNAL', 'Something went wrong on the server');
  }
}
