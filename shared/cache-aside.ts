import type Redis from 'ioredis';
import { CacheStats } from './types';

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

/**
 * Паттерн Cache-Aside (Lazy Loading) с автоматическим fallback на in-memory кэш
 * при отказе или отсутствии Redis (требование NFR-04).
 */
export class CacheAsideClient {
  private redis: Redis | null = null;
  private memory = new Map<string, MemoryEntry>();
  private backend: 'redis' | 'memory-fallback' = 'memory-fallback';
  private hits = 0;
  private misses = 0;
  private invalidations = 0;
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    const redisUrl = process.env.REDIS_URL;
    if (redisUrl) {
      try {
        const mod = await import('ioredis');
        const RedisCtor = mod.default;
        const client = new RedisCtor(redisUrl, {
          maxRetriesPerRequest: 1,
          connectTimeout: 2000,
          lazyConnect: true,
        });
        await client.connect();
        await client.ping();
        this.redis = client;
        this.backend = 'redis';
      } catch (err) {
        console.warn('[CacheAsideClient] Redis недоступен, используется memory-fallback:', (err as Error).message);
        this.redis = null;
        this.backend = 'memory-fallback';
      }
    }
    this.initialized = true;
  }

  async get<T>(key: string): Promise<T | null> {
    await this.init();
    if (this.redis) {
      try {
        const raw = await this.redis.get(key);
        if (raw) {
          this.hits += 1;
          return JSON.parse(raw) as T;
        }
        this.misses += 1;
        return null;
      } catch {
        this.backend = 'memory-fallback';
      }
    }

    const entry = this.memory.get(key);
    if (entry && entry.expiresAt > Date.now()) {
      this.hits += 1;
      return JSON.parse(entry.value) as T;
    }
    if (entry) {
      this.memory.delete(key);
    }
    this.misses += 1;
    return null;
  }

  async set<T>(key: string, value: T, ttlSeconds = 60): Promise<void> {
    await this.init();
    const serialized = JSON.stringify(value);
    if (this.redis) {
      try {
        await this.redis.set(key, serialized, 'EX', ttlSeconds);
        return;
      } catch {
        this.backend = 'memory-fallback';
      }
    }
    this.memory.set(key, {
      value: serialized,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async invalidatePrefix(prefix: string): Promise<void> {
    await this.init();
    this.invalidations += 1;
    if (this.redis) {
      try {
        const keys = await this.redis.keys(`${prefix}*`);
        if (keys.length > 0) {
          await this.redis.del(...keys);
        }
      } catch {
        this.backend = 'memory-fallback';
      }
    }
    for (const key of this.memory.keys()) {
      if (key.startsWith(prefix)) {
        this.memory.delete(key);
      }
    }
  }

  getStats(): CacheStats {
    return {
      backend: this.backend,
      hits: this.hits,
      misses: this.misses,
      invalidations: this.invalidations,
    };
  }
}
