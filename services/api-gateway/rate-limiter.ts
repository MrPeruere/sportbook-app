/**
 * Ограничитель частоты запросов (Token Bucket Rate Limiter) на уровне GraphQL API Gateway.
 * Лимит по требованию NFR-03: 30 req/s с допуском всплеска (burst = 45).
 */
export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; lastRefill: number }>();

  constructor(
    private readonly ratePerSecond = 30,
    private readonly burst = 45
  ) {}

  allow(clientKey: string): boolean {
    const now = Date.now();
    const bucket = this.buckets.get(clientKey) || { tokens: this.burst, lastRefill: now };
    const elapsedSec = (now - bucket.lastRefill) / 1000;
    bucket.tokens = Math.min(this.burst, bucket.tokens + elapsedSec * this.ratePerSecond);
    bucket.lastRefill = now;

    if (bucket.tokens < 1) {
      this.buckets.set(clientKey, bucket);
      return false;
    }
    bucket.tokens -= 1;
    this.buckets.set(clientKey, bucket);
    return true;
  }
}
