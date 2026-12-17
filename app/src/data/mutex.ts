/**
 * Minimal in-process async mutex. Guarantees that work functions passed to
 * `runExclusive` on the same mutex never interleave, and that the lock is
 * released even when the work throws.
 */
export class Mutex {
  private tail: Promise<void> = Promise.resolve();

  async runExclusive<T>(work: () => Promise<T>): Promise<T> {
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;
    try {
      return await work();
    } finally {
      release();
    }
  }
}

/** One mutex per named resource so unrelated files do not block each other. */
export class MutexSet {
  private readonly mutexes = new Map<string, Mutex>();

  get(resource: string): Mutex {
    const existing = this.mutexes.get(resource);
    if (existing) {
      return existing;
    }
    const created = new Mutex();
    this.mutexes.set(resource, created);
    return created;
  }
}
