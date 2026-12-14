import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";
import { captureServerException } from "../lib/sentry";

export function apiNotFound(_request: Request, response: Response) {
  response.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "API route not found.",
    },
  });
}

export function errorHandler(
  error: unknown,
  request: Request,
  response: Response,
  _next: NextFunction,
) {
  const requestId = String(request.id ?? "");

  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "The request is invalid.",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
        requestId,
      },
    });
    return;
  }

  if (error instanceof AppError) {
    response.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
        requestId,
      },
    });
    return;
  }

  captureServerException(error, requestId);
  logger.error({ err: error, requestId }, "Unhandled request error");

  response.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Something went wrong.",
      requestId,
    },
  });
}
