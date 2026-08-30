import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

// Separate limiters per route/purpose — registration and login should NOT
// share a bucket, since a login brute-force shouldn't lock out registration
// for the same IP, and vice versa.
export const registerRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, "1 h"), // 5 registrations per IP per hour
  prefix: "ratelimit:register",
  analytics: true,
});

export const loginRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, "10 m"), // 10 attempts per IP per 10 min
  prefix: "ratelimit:login",
  analytics: true,
});

export const aiGenerationRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(20, "1 h"), // per-user AI-cost guard
  prefix: "ratelimit:ai",
  analytics: true,
});

/**
 * Extracts a best-effort client IP from request headers.
 * Works behind Vercel/most reverse proxies. Falls back to a constant
 * so rate limiting still applies (conservatively) if headers are missing,
 * rather than silently skipping the check.
 */
export function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) return forwardedFor.split(",")[0].trim();

  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp;

  return "unknown";
}

export const groupJoinRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, "10 m"),
  prefix: "ratelimit:group-join",
  analytics: true,
});