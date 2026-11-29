import { SavedFuelEstimate } from '../types/fuel';
import {
  createVersionedStorage,
  DEMO_OWNER_ID,
  ensureOwnerId,
} from '../utils/storageAdapter';

type Listener = () => void;

const fuelEstimateStorage = createVersionedStorage<SavedFuelEstimate[]>({
  key: 'fleetos_fuel_estimates_v1',
  version: 1,
  validate: (data): data is SavedFuelEstimate[] =>
    Array.isArray(data) &&
    data.every(
      (e) =>
        e &&
        typeof e === 'object' &&
        typeof (e as SavedFuelEstimate).id === 'string' &&
        typeof (e as SavedFuelEstimate).lorryId === 'string' &&
        typeof (e as SavedFuelEstimate).totalDieselLitres === 'number'
    ),
  migrate: (oldData) => {
    if (!Array.isArray(oldData)) return null;
    return ensureOwnerId(oldData as SavedFuelEstimate[], DEMO_OWNER_ID);
  },
});

const computeEstimateSeq = (list: SavedFuelEstimate[]) =>
  Math.max(
    1,
    ...list.map((e) => {
      const m = e.id.match(/(\d+)$/);
      return m ? Number(m[1]) + 1 : 1;
    })
  );

/**
 * Persistent store for saved Fuel Calculator estimates.
 * Kept strictly separate from actual diesel purchases (`FuelReceiptService`) and scoped by `lorryId` + `ownerId`.
 */
class FuelEstimateServiceClass {
  private estimates: SavedFuelEstimate[] = [];
  private listeners: Set<Listener> = new Set();
  private nextSeq = 1;
  private lastStorageError: string | null = null;

  constructor() {
    this.hydrate();
  }

  private hydrate(): void {
    const loaded = fuelEstimateStorage.load();
    if (loaded.status === 'ok') {
      this.estimates = ensureOwnerId(loaded.data, DEMO_OWNER_ID);
      this.lastStorageError = null;
    } else if (loaded.status === 'corrupted') {
      this.estimates = [];
      this.lastStorageError = loaded.error;
    } else {
      this.estimates = [];
      this.lastStorageError = null;
    }
    this.nextSeq = computeEstimateSeq(this.estimates);
  }

  private persist(): void {
    const res = fuelEstimateStorage.save(this.estimates);
    this.lastStorageError = res.ok ? null : (res.error ?? 'Storage error');
  }

  reloadFromStorage(): void {
    this.hydrate();
    this.notify();
  }

  getLastStorageError(): string | null {
    return this.lastStorageError;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  getByLorryId(lorryId: string, ownerId?: string): SavedFuelEstimate[] {
    return this.estimates.filter((e) => {
      if (e.lorryId !== lorryId) return false;
      if (ownerId && (e.ownerId ?? DEMO_OWNER_ID) !== ownerId) return false;
      return true;
    });
  }

  saveEstimate(data: Omit<SavedFuelEstimate, 'id' | 'createdAt'>): SavedFuelEstimate {
    const record: SavedFuelEstimate = {
      ...data,
      id: `EST-${String(this.nextSeq++).padStart(3, '0')}`,
      ownerId: data.ownerId || DEMO_OWNER_ID,
      createdAt: new Date().toISOString(),
    };
    this.estimates.unshift(record);
    this.persist();
    this.notify();
    return record;
  }

  deleteEstimate(id: string): void {
    this.estimates = this.estimates.filter((e) => e.id !== id);
    this.persist();
    this.notify();
  }
}

export const FuelEstimateService = new FuelEstimateServiceClass();
