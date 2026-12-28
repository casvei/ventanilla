// Per host: the saved robots.txt and the next free request slot.
export interface HostAccess {
  robots(host: string): Promise<{ body: string; expiresAt: Date } | undefined>;
  saveRobots(host: string, body: string, expiresAt: Date): Promise<void>;
  // Takes the later of `now` and the next free slot, and moves the next slot by `intervalMs`.
  // A slot after `latest` is full: it reports the slot and changes nothing.
  reserve(
    host: string,
    now: Date,
    intervalMs: number,
    latest: Date,
  ): Promise<{ at: Date } | { full: true; at: Date }>;
}

export function createMemoryHostAccess(): HostAccess {
  const robots = new Map<string, { body: string; expiresAt: Date }>();
  const nextSlots = new Map<string, number>();

  return {
    async robots(host) {
      return robots.get(host);
    },

    async saveRobots(host, body, expiresAt) {
      robots.set(host, { body, expiresAt });
    },

    async reserve(host, now, intervalMs, latest) {
      const at = Math.max(now.getTime(), nextSlots.get(host) ?? 0);
      if (at > latest.getTime()) return { full: true, at: new Date(at) };
      nextSlots.set(host, at + intervalMs);
      return { at: new Date(at) };
    },
  };
}
