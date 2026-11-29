import { Lorry, LorrySummaryMetrics } from '../types/lorry';
import { INITIAL_MOCK_LORRIES } from './mockLorryData';
import {
  createVersionedStorage,
  DEMO_OWNER_ID,
  ensureOwnerId,
  stripLargeDataUrl,
} from '../utils/storageAdapter';

type Listener = () => void;

const DEFAULT_TRUCK_IMAGE = 'images/fleetos-truck-hero.jpg';

const lorryStorage = createVersionedStorage<Lorry[]>({
  key: 'fleetos_lorries_v1',
  version: 1,
  validate: (data): data is Lorry[] =>
    Array.isArray(data) &&
    data.every(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof (item as Lorry).id === 'string' &&
        typeof (item as Lorry).registrationNumber === 'string'
    ),
  migrate: (oldData) => {
    if (!Array.isArray(oldData)) return null;
    return ensureOwnerId(oldData as Lorry[], DEMO_OWNER_ID);
  },
  sanitizeBeforeSave: (items) =>
    items.map((item) => ({
      ...item,
      photoUrl: item.photoUrl || DEFAULT_TRUCK_IMAGE,
      photoPreviewDataUrl: stripLargeDataUrl(item.photoPreviewDataUrl),
    })),
});

const computeNextSeq = (list: Lorry[]) =>
  Math.max(0, ...list.map((l) => Number(l.id.replace(/\D/g, '')) || 0)) + 1;

class LorryServiceClass {
  private lorries: Lorry[] = [];
  private listeners: Set<Listener> = new Set();
  // Monotonic ID counter: IDs are never reused, even after archiving, so a new lorry
  // can never inherit another lorry's historical financial records.
  private nextSeq: number = 1;
  private lastStorageError: string | null = null;

  constructor() {
    this.hydrate();
  }

  private hydrate(): void {
    const loaded = lorryStorage.load();
    if (loaded.status === 'ok' && loaded.data.length > 0) {
      const existingIds = new Set(loaded.data.map((l) => l.id));
      const existingRegs = new Set(
        loaded.data.map((l) => l.registrationNumber.trim().toUpperCase().replace(/\s+/g, ''))
      );
      // Gently seed new Phase 2 demo vehicles if upgrading from Phase 1 localStorage
      const phase2DemoIds = new Set(['LR-008', 'LR-009', 'LR-010', 'LR-011']);
      const missingPhase2Demos = INITIAL_MOCK_LORRIES.filter(
        (seed) =>
          phase2DemoIds.has(seed.id) &&
          !existingIds.has(seed.id) &&
          !existingRegs.has(seed.registrationNumber.trim().toUpperCase().replace(/\s+/g, ''))
      );
      const merged = [...missingPhase2Demos, ...loaded.data].map((item) => ({
        ...item,
        photoUrl: item.photoUrl || DEFAULT_TRUCK_IMAGE,
      }));
      this.lorries = ensureOwnerId(merged, DEMO_OWNER_ID);
      this.lastStorageError = null;
      if (missingPhase2Demos.length > 0) {
        this.persist();
      }
    } else if (loaded.status === 'corrupted') {
      // Fall back to demo seed in memory without overwriting corrupted storage key automatically
      this.lorries = ensureOwnerId([...INITIAL_MOCK_LORRIES], DEMO_OWNER_ID);
      this.lastStorageError = loaded.error;
    } else {
      this.lorries = ensureOwnerId([...INITIAL_MOCK_LORRIES], DEMO_OWNER_ID);
      this.lastStorageError = null;
      this.persist();
    }
    this.nextSeq = computeNextSeq(this.lorries);
  }

  private persist(): void {
    const res = lorryStorage.save(this.lorries);
    this.lastStorageError = res.ok ? null : (res.error ?? 'Storage error');
  }

  /** Reinitializes state from localStorage (used for refresh/reinit verification). */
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
    this.listeners.forEach((listener) => listener());
  }

  getAllLorries(options?: { ownerId?: string; includeArchived?: boolean }): Lorry[] {
    const ownerFilter = options?.ownerId;
    const includeArchived = options?.includeArchived ?? false;
    return this.lorries.filter((l) => {
      if (!includeArchived && l.archivedAt) return false;
      if (ownerFilter && (l.ownerId ?? DEMO_OWNER_ID) !== ownerFilter) return false;
      return true;
    });
  }

  getLorriesByOwner(ownerId: string, includeArchived: boolean = false): Lorry[] {
    return this.getAllLorries({ ownerId, includeArchived });
  }

  getLorryById(id: string, options?: { ownerId?: string; includeArchived?: boolean }): Lorry | undefined {
    const includeArchived = options?.includeArchived ?? false;
    const ownerFilter = options?.ownerId;
    return this.lorries.find((l) => {
      if (l.id !== id) return false;
      if (!includeArchived && l.archivedAt) return false;
      if (ownerFilter && (l.ownerId ?? DEMO_OWNER_ID) !== ownerFilter) return false;
      return true;
    });
  }

  isRegistrationUnique(regNumber: string, excludeLorryId?: string): boolean {
    const clean = regNumber.trim().toUpperCase().replace(/\s+/g, '');
    const existing = this.lorries.find(
      (l) => !l.archivedAt && l.registrationNumber.trim().toUpperCase().replace(/\s+/g, '') === clean
    );
    if (!existing) return true;
    return existing.id === excludeLorryId;
  }

  // Exact 5 metrics over active (non-archived) lorries
  getSummaryMetrics(ownerId?: string): LorrySummaryMetrics {
    const activeList = this.getAllLorries({ ownerId, includeArchived: false });
    const totalLorries = activeList.length;
    let activeLorries = 0;
    let onTripLorries = 0;
    let maintenanceLorries = 0;
    let availableLorries = 0;

    for (const l of activeList) {
      if (l.status === 'Active') activeLorries++;
      else if (l.status === 'On Trip') onTripLorries++;
      else if (l.status === 'Maintenance') maintenanceLorries++;
      else if (l.status === 'Available') availableLorries++;
    }

    return {
      totalLorries,
      activeLorries,
      onTripLorries,
      maintenanceLorries,
      availableLorries,
    };
  }

  createLorry(lorryData: Omit<Lorry, 'id' | 'createdAt' | 'updatedAt'>): Lorry {
    const cleanReg = lorryData.registrationNumber.trim().toUpperCase();
    if (!this.isRegistrationUnique(cleanReg)) {
      throw new Error(`Registration number "${cleanReg}" already exists in FleetOS.`);
    }

    const newLorry: Lorry = {
      ...lorryData,
      id: `LR-${String(this.nextSeq++).padStart(3, '0')}`,
      ownerId: lorryData.ownerId || DEMO_OWNER_ID,
      registrationNumber: cleanReg,
      photoUrl: lorryData.photoUrl || DEFAULT_TRUCK_IMAGE,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.lorries.unshift(newLorry);
    this.persist();
    this.notify();
    return newLorry;
  }

  updateLorry(id: string, updates: Partial<Omit<Lorry, 'id' | 'createdAt'>>): Lorry {
    const index = this.lorries.findIndex((l) => l.id === id);
    if (index === -1) {
      throw new Error(`Lorry with ID "${id}" not found.`);
    }

    if (updates.registrationNumber) {
      const cleanReg = updates.registrationNumber.trim().toUpperCase();
      if (!this.isRegistrationUnique(cleanReg, id)) {
        throw new Error(`Registration number "${cleanReg}" is already registered to another vehicle.`);
      }
      updates.registrationNumber = cleanReg;
    }

    const existing = this.lorries[index];
    const updated: Lorry = {
      ...existing,
      ...updates,
      ownerId: updates.ownerId || existing.ownerId || DEMO_OWNER_ID,
      updatedAt: new Date().toISOString(),
    };

    this.lorries[index] = updated;
    this.persist();
    this.notify();
    return updated;
  }

  /**
   * Soft-archives a lorry instead of hard-deleting it, preventing orphaned historical
   * diesel, maintenance, and invoice records while hiding it from active fleet lists.
   */
  archiveLorry(id: string): boolean {
    const index = this.lorries.findIndex((l) => l.id === id && !l.archivedAt);
    if (index === -1) return false;
    const ts = new Date().toISOString();
    this.lorries[index] = {
      ...this.lorries[index],
      status: 'Inactive',
      archivedAt: ts,
      updatedAt: ts,
    };
    this.persist();
    this.notify();
    return true;
  }

  /** Preserves existing method name; delegates to safe soft-archive to protect financial history. */
  deleteLorry(id: string): boolean {
    return this.archiveLorry(id);
  }
}

export const LorryService = new LorryServiceClass();
