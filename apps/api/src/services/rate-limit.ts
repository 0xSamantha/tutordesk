import { createHash } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { db, rateLimitCounters } from "@tutordesk/db";

function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export async function consumeRateLimit(input: {
  key: string;
  limit: number;
  windowSeconds: number;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const windowMs = input.windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const expiresAt = new Date(windowStart.getTime() + windowMs);
  const keyHash = hashKey(input.key);

  const [row] = await db
    .insert(rateLimitCounters)
    .values({
      keyHash,
      windowStart,
      count: 1,
      expiresAt,
    })
    .onConflictDoUpdate({
      target: [rateLimitCounters.keyHash, rateLimitCounters.windowStart],
      set: {
        count: sql`${rateLimitCounters.count} + 1`,
      },
    })
    .returning();

  const count = row?.count ?? 1;
  const retryAfterSeconds = Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));

  return {
    allowed: count <= input.limit,
    remaining: Math.max(0, input.limit - count),
    retryAfterSeconds,
  };
}

export async function cleanupExpiredRateLimits(now = new Date()) {
  await db.delete(rateLimitCounters).where(lt(rateLimitCounters.expiresAt, now));
}
