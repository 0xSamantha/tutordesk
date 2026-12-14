import type { NextFunction, Request, RequestHandler, Response } from "express";
import { env } from "../env";
import { logger } from "../lib/logger";
import { getSession } from "../lib/session";
import { consumeRateLimit } from "../services/rate-limit";

type RateLimitOptions = {
  name: string;
  points: number;
  windowSeconds: number;
  enabled?: boolean;
  match?: (request: Request) => boolean;
};

function reject(response: Response, retryAfterSeconds: number) {
  response.setHeader("Retry-After", String(retryAfterSeconds));
  response.status(429).json({
    error: {
      code: "RATE_LIMITED",
      message: "Too many requests. Try again shortly.",
    },
  });
}

export function rateLimitByIp(options: RateLimitOptions): RequestHandler {
  return async (request: Request, response: Response, next: NextFunction) => {
    if (options.enabled === false || (!options.enabled && !env.RATE_LIMIT_ENABLED)) {
      next();
      return;
    }
    if (options.match && !options.match(request)) {
      next();
      return;
    }

    try {
      const result = await consumeRateLimit({
        key: `${options.name}:ip:${request.ip ?? "unknown"}`,
        limit: options.points,
        windowSeconds: options.windowSeconds,
      });

      response.setHeader("X-RateLimit-Limit", String(options.points));
      response.setHeader("X-RateLimit-Remaining", String(result.remaining));

      if (!result.allowed) {
        reject(response, result.retryAfterSeconds);
        return;
      }

      next();
    } catch (error) {
      logger.error({ err: error, limiter: options.name }, "Rate limiter failed open");
      next();
    }
  };
}

export function rateLimitByUser(options: RateLimitOptions): RequestHandler {
  return async (request: Request, response: Response, next: NextFunction) => {
    if (options.enabled === false || (!options.enabled && !env.RATE_LIMIT_ENABLED)) {
      next();
      return;
    }
    if (options.match && !options.match(request)) {
      next();
      return;
    }

    const session = await getSession(request);

    if (!session) {
      next();
      return;
    }

    try {
      const result = await consumeRateLimit({
        key: `${options.name}:user:${session.user.id}`,
        limit: options.points,
        windowSeconds: options.windowSeconds,
      });

      response.setHeader("X-RateLimit-Limit", String(options.points));
      response.setHeader("X-RateLimit-Remaining", String(result.remaining));

      if (!result.allowed) {
        reject(response, result.retryAfterSeconds);
        return;
      }

      next();
    } catch (error) {
      logger.error({ err: error, limiter: options.name }, "Rate limiter failed open");
      next();
    }
  };
}
