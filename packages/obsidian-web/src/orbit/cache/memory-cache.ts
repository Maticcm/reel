interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class OrbitMemoryCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();

  constructor(private readonly maxEntries = 500) {}

  private makeKey(serverKey: string, userId: string, cacheKey: string): string {
    return `${serverKey}::${userId}::${cacheKey}`;
  }

  get<T>(serverKey: string, userId: string, cacheKey: string, now = Date.now()): T | null {
    const fullKey = this.makeKey(serverKey, userId, cacheKey);
    const entry = this.store.get(fullKey);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.store.delete(fullKey);
      return null;
    }
    // LRU touch
    this.store.delete(fullKey);
    this.store.set(fullKey, entry);
    return entry.value as T;
  }

  set<T>(
    serverKey: string,
    userId: string,
    cacheKey: string,
    value: T,
    ttlMs: number,
    now = Date.now()
  ): void {
    const fullKey = this.makeKey(serverKey, userId, cacheKey);
    if (this.store.has(fullKey)) {
      this.store.delete(fullKey);
    }
    this.store.set(fullKey, { value, expiresAt: now + ttlMs });

    while (this.store.size > this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
  }

  invalidateUser(serverKey: string, userId: string): void {
    const prefix = `${serverKey}::${userId}::`;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  invalidateServer(serverKey: string): void {
    const prefix = `${serverKey}::`;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }
}
