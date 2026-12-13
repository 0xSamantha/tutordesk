export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function unauthorized(message = "Sign in to continue."): AppError {
  return new AppError(401, "UNAUTHORIZED", message);
}

export function forbidden(message = "You do not have access to this resource."): AppError {
  return new AppError(403, "FORBIDDEN", message);
}

export function notFound(message = "Resource not found."): AppError {
  return new AppError(404, "NOT_FOUND", message);
}
