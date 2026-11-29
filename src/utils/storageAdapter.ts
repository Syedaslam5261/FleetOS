/**
 * Single-owner demo identifier used to prepare all core records for future
 * multi-owner (FastAPI + MySQL RLS) enforcement.
 * NOTE: Production multi-tenant security requires backend authentication and
 * server-side owner_id enforcement; this client-side field is preparation only.
 */
export const DEMO_OWNER_ID = 'OWN-DEMO-001';

/** Max Data URL length persisted to localStorage (prevents 5MB quota exhaustion). */
const MAX_PERSISTED_DATA_URL_LEN = 20_000;

export function stripLargeDataUrl(value?: string): string | undefined {
  if (!value) return undefined;
  if (value.startsWith('data:') && value.length > MAX_PERSISTED_DATA_URL_LEN) {
    return undefined;
  }
  return value;
}

export function ensureOwnerId<T extends { ownerId?: string }>(
  items: T[],
  ownerId: string = DEMO_OWNER_ID
): Array<T & { ownerId: string }> {
  return items.map((item) => ({
    ...item,
    ownerId: item.ownerId && item.ownerId.trim() ? item.ownerId : ownerId,
  }));
}

interface StorageEnvelope<T> {
  version: number;
  updatedAt: string;
  data: T;
}

export interface StorageSaveResult {
  ok: boolean;
  error?: string;
}

export interface VersionedStorageConfig<T> {
  key: string;
  version: number;
  validate: (data: unknown) => data is T;
  migrate?: (oldData: unknown, oldVersion: number) => T | null;
  sanitizeBeforeSave?: (data: T) => T;
}

/**
 * Reusable versioned localStorage persistence adapter.
 * - Validates stored payloads before loading.
 * - Handles corrupted JSON safely without throwing or overwriting valid data with empty arrays.
 * - Handles localStorage QuotaExceededError / private-mode failures gracefully.
 */
export function createVersionedStorage<T>(config: VersionedStorageConfig<T>) {
  const { key, version, validate, migrate, sanitizeBeforeSave } = config;

  const hasStorage = (): boolean => {
    try {
      return typeof localStorage !== 'undefined' && localStorage !== null;
    } catch {
      return false;
    }
  };

  return {
    key,
    version,

    /**
     * Loads and validates persisted data.
     * Returns `{ status: 'ok', data }` when valid persisted data exists,
     * `{ status: 'empty' }` when no entry exists yet,
     * or `{ status: 'corrupted', error }` when JSON/schema is invalid (without wiping storage).
     */
    load():
      | { status: 'ok'; data: T }
      | { status: 'empty' }
      | { status: 'corrupted'; error: string } {
      if (!hasStorage()) return { status: 'empty' };

      let raw: string | null = null;
      try {
        raw = localStorage.getItem(key);
      } catch (err) {
        return {
          status: 'corrupted',
          error: err instanceof Error ? err.message : 'Unable to read localStorage.',
        };
      }

      if (raw === null || raw.trim() === '') {
        return { status: 'empty' };
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return { status: 'corrupted', error: `Corrupted JSON in "${key}".` };
      }

      // Versioned envelope path
      if (
        parsed &&
        typeof parsed === 'object' &&
        'version' in parsed &&
        'data' in parsed &&
        typeof (parsed as StorageEnvelope<unknown>).version === 'number'
      ) {
        const env = parsed as StorageEnvelope<unknown>;
        if (env.version === version && validate(env.data)) {
          return { status: 'ok', data: env.data };
        }
        if (migrate) {
          const migrated = migrate(env.data, env.version);
          if (migrated !== null && validate(migrated)) {
            return { status: 'ok', data: migrated };
          }
        }
        return {
          status: 'corrupted',
          error: `Stored payload in "${key}" failed schema validation (v${env.version}).`,
        };
      }

      // Backward-compatible unversioned raw payload migration
      if (migrate) {
        const migrated = migrate(parsed, 0);
        if (migrated !== null && validate(migrated)) {
          return { status: 'ok', data: migrated };
        }
      }
      if (validate(parsed)) {
        return { status: 'ok', data: parsed };
      }

      return { status: 'corrupted', error: `Invalid stored data shape in "${key}".` };
    },

    save(data: T): StorageSaveResult {
      if (!hasStorage()) {
        return { ok: false, error: 'localStorage is unavailable in this environment.' };
      }
      try {
        const safeData = sanitizeBeforeSave ? sanitizeBeforeSave(data) : data;
        const envelope: StorageEnvelope<T> = {
          version,
          updatedAt: new Date().toISOString(),
          data: safeData,
        };
        localStorage.setItem(key, JSON.stringify(envelope));
        return { ok: true };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.name === 'QuotaExceededError'
              ? `Storage quota exceeded while saving "${key}".`
              : err.message
            : 'Failed to persist data to localStorage.';
        return { ok: false, error: msg };
      }
    },

    clear(): void {
      if (!hasStorage()) return;
      try {
        localStorage.removeItem(key);
      } catch {
        // Ignore storage removal errors
      }
    },
  };
}
