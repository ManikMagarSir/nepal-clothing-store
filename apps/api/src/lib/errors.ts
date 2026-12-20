import type { ApiErrorBody, ApiErrorCode } from '@store/shared';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

export class ApiException extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: ApiErrorCode;
  readonly details?: Record<string, string[]>;

  constructor(
    status: ContentfulStatusCode,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'ApiException';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorBody(
  code: ApiErrorCode,
  message: string,
  details?: Record<string, string[]>,
): ApiErrorBody {
  return details ? { error: { code, message, details } } : { error: { code, message } };
}

export const badRequest = (message: string, details?: Record<string, string[]>) =>
  new ApiException(400, 'VALIDATION_ERROR', message, details);
export const unauthorized = (message = 'Please sign in to continue.') =>
  new ApiException(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'You do not have permission to perform this action.') =>
  new ApiException(403, 'FORBIDDEN', message);
export const notFound = (message = 'The requested resource was not found.') =>
  new ApiException(404, 'NOT_FOUND', message);
export const conflict = (message: string) => new ApiException(409, 'CONFLICT', message);

/** Map errors raised by our SQL functions into clean API errors. */
export function mapDatabaseError(error: unknown): ApiException {
  const message =
    typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';

  if (message.includes('OUT_OF_STOCK')) {
    return new ApiException(409, 'OUT_OF_STOCK', 'One or more items do not have enough stock.');
  }
  if (message.includes('DELIVERY_UNAVAILABLE')) {
    return new ApiException(
      400,
      'DELIVERY_UNAVAILABLE',
      'Delivery is not currently available to the selected district.',
    );
  }
  if (message.includes('PAYMENT_DISABLED')) {
    return new ApiException(400, 'PAYMENT_DISABLED', 'That payment method is not available.');
  }
  if (message.includes('INVALID_TRANSITION')) {
    return conflict('That order status change is not allowed.');
  }
  if (message.includes('CANCELLED_ORDER')) {
    return conflict('This order has been cancelled.');
  }
  if (message.includes('PAYMENT_MISMATCH') || message.includes('INVALID_PAYMENT')) {
    return new ApiException(400, 'PAYMENT_FAILED', 'Payment details could not be verified.');
  }
  if (message.includes('DUPLICATE') || code === '23505') {
    return conflict('A record with those details already exists.');
  }
  if (message.includes('NOT_FOUND')) {
    return notFound();
  }
  if (message.includes('FORBIDDEN')) {
    return forbidden();
  }
  if (message.includes('VALIDATION_ERROR')) {
    return badRequest('Please check the submitted information.');
  }
  if (message.includes('CONFLICT')) {
    return conflict('That action conflicts with the current state.');
  }
  if (code === '23503') {
    return conflict('This record is referenced by other data and cannot be changed.');
  }
  if (code === '23514' || code === '23502' || code === '22P02') {
    return badRequest('Please check the submitted information.');
  }
  return new ApiException(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
}
