import { Lorry } from '../types/lorry';
import {
  createVersionedStorage,
  DEMO_OWNER_ID,
  ensureOwnerId,
  stripLargeDataUrl,
} from '../utils/storageAdapter';

export type DriverAvailabilityStatus = 'Available' | 'On Trip' | 'Inactive';
export type DriverRole = 'Primary Driver' | 'Secondary Driver';

export interface LorryDriver {
  id: string;
  ownerId: string;
  lorryId: string;
  name: string;
  mobile: string;
  licenceNumber?: string;
  licenceExpiryDate?: string;
  emergencyContact?: string;
  address?: string;
  photoDataUrl?: string;
  role: DriverRole;
  status: DriverAvailabilityStatus;
  migratedFromLorry?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateDriverInput {
  ownerId?: string;
  lorryId: string;
  name: string;
  mobile: string;
  licenceNumber?: string;
  licenceExpiryDate?: string;
  emergencyContact?: string;
  address?: string;
  photoDataUrl?: string;
  role?: DriverRole;
  status?: DriverAvailabilityStatus;
}

export type UpdateDriverInput = Partial<
  Omit<LorryDriver, 'id' | 'ownerId' | 'lorryId' | 'createdAt' | 'migratedFromLorry'>
>;

export interface LicenceValidityInfo {
  status: 'valid' | 'expiring' | 'expired' | 'missing';
  label: string;
  daysRemaining?: number;
}

export function normalizeMobileNumber(raw: string): string {
  return raw.replace(/[\s\-()+]/g, '').replace(/^91(?=\d{10}$)/, '');
}

export function isValidMobileNumber(raw: string): boolean {
  const digits = normalizeMobileNumber(raw);
  return /^\d{10,15}$/.test(digits);
}

export function normalizeLicenceNumber(raw?: string): string {
  return (raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

export function getLicenceValidityStatus(expiryDate?: string): LicenceValidityInfo {
  if (!expiryDate || !expiryDate.trim()) {
    return { status: 'missing', label: 'No Expiry Set' };
  }
  const ts = new Date(expiryDate).getTime();
  if (Number.isNaN(ts)) {
    return { status: 'missing', label: 'Invalid Date' };
  }
  const daysRemaining = Math.ceil((ts - Date.now()) / 86_400_000);
  if (daysRemaining < 0) {
    return { status: 'expired', label: 'Expired', daysRemaining };
  }
  if (daysRemaining <= 60) {
    return {
      status: 'expiring',
      label: daysRemaining === 0 ? 'Expires Today' : `Expires in ${daysRemaining}d`,
      daysRemaining,
    };
  }
  return { status: 'valid', label: 'Valid', daysRemaining };
}

type Listener = () => void;

const driverStorage = createVersionedStorage<LorryDriver[]>({
  key: 'fleetos_drivers_v1',
  version: 1,
  validate: (data): data is LorryDriver[] =>
    Array.isArray(data) &&
    data.every(
      (d) =>
        d &&
        typeof d === 'object' &&
        typeof (d as LorryDriver).id === 'string' &&
        typeof (d as LorryDriver).lorryId === 'string' &&
        typeof (d as LorryDriver).name === 'string'
    ),
  migrate: (oldData) => {
    if (!Array.isArray(oldData)) return null;
    return ensureOwnerId(oldData as LorryDriver[], DEMO_OWNER_ID);
  },
  sanitizeBeforeSave: (list) =>
    list.map((d) => ({
      ...d,
      photoDataUrl: stripLargeDataUrl(d.photoDataUrl),
    })),
});

const computeNextDriverSeq = (list: LorryDriver[]): number =>
  Math.max(
    1001,
    ...list.map((d) => {
      const m = d.id.match(/^DRV-(\d+)$/);
      return m ? Number(m[1]) + 1 : 1001;
    })
  );

function sanitizePhoto(photoDataUrl?: string): string | undefined {
  if (!photoDataUrl) return undefined;
  const trimmed = photoDataUrl.trim();
  if (!trimmed) return undefined;
  if (!trimmed.startsWith('data:image/')) {
    throw new Error('Profile photo must be a valid image file.');
  }
  const safe = stripLargeDataUrl(trimmed);
  if (!safe) {
    throw new Error('Profile photo is too large for local storage. Please choose a smaller image.');
  }
  return safe;
}

/**
 * Reactive persistent multi-driver store (`fleetos_drivers_v1`).
 * Scoped by ownerId + lorryId to prepare for future FastAPI + PostgreSQL authorization.
 * NOTE: Client-side localStorage persistence is owner-device demo storage only.
 */
class DriverServiceClass {
  private drivers: LorryDriver[] = [];
  private listeners: Set<Listener> = new Set();
  private nextSeq = 1001;
  private lastStorageError: string | null = null;

  constructor() {
    this.hydrate();
  }

  private hydrate(): void {
    const loaded = driverStorage.load();
    if (loaded.status === 'ok') {
      this.drivers = ensureOwnerId(loaded.data, DEMO_OWNER_ID);
      this.lastStorageError = null;
    } else if (loaded.status === 'corrupted') {
      this.drivers = [];
      this.lastStorageError = loaded.error;
    } else {
      this.drivers = [];
      this.lastStorageError = null;
    }
    this.nextSeq = computeNextDriverSeq(this.drivers);
  }

  private persist(): boolean {
    const res = driverStorage.save(this.drivers);
    this.lastStorageError = res.ok ? null : (res.error ?? 'Failed to save drivers.');
    return res.ok;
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

  private notify(): void {
    this.listeners.forEach((l) => l());
  }

  /**
   * Idempotently migrates a lorry's legacy primary driver (`Lorry.driverName`) into
   * `fleetos_drivers_v1` if no driver records exist yet for that lorry.
   * Uses deterministic ID `DRV-MIG-${lorry.id}` so repeat calls/reloads never duplicate.
   */
  ensurePrimaryDriverFromLorry(lorry: Lorry): LorryDriver | null {
    const ownerId = lorry.ownerId || DEMO_OWNER_ID;
    const legacyName = lorry.driverName?.trim();
    if (!legacyName) return null;

    const deterministicId = `DRV-MIG-${lorry.id}`;
    const existingMigrated = this.drivers.find(
      (d) => d.id === deterministicId && d.ownerId === ownerId
    );
    if (existingMigrated) return existingMigrated;

    const existingForLorry = this.drivers.some(
      (d) => d.lorryId === lorry.id && d.ownerId === ownerId
    );
    if (existingForLorry) return null;

    const now = new Date().toISOString();
    const initialStatus: DriverAvailabilityStatus =
      lorry.status === 'On Trip'
        ? 'On Trip'
        : lorry.status === 'Inactive'
          ? 'Inactive'
          : 'Available';

    const migrated: LorryDriver = {
      id: deterministicId,
      ownerId,
      lorryId: lorry.id,
      name: legacyName,
      mobile: lorry.driverMobile?.trim() || '',
      licenceNumber: lorry.driverLicenceNumber?.trim() || undefined,
      licenceExpiryDate: lorry.licenceExpiryDate || undefined,
      role: 'Primary Driver',
      status: initialStatus,
      migratedFromLorry: true,
      createdAt: lorry.createdAt || now,
      updatedAt: now,
    };

    this.drivers.push(migrated);
    if (!this.persist()) {
      this.drivers = this.drivers.filter((d) => d.id !== migrated.id);
      return null;
    }
    this.notify();
    return migrated;
  }

  getByLorryId(lorryId: string, ownerId: string = DEMO_OWNER_ID): LorryDriver[] {
    return this.drivers
      .filter((d) => d.lorryId === lorryId && (d.ownerId || DEMO_OWNER_ID) === ownerId)
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === 'Primary Driver' ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }

  getById(
    driverId: string,
    options?: { ownerId?: string; lorryId?: string }
  ): LorryDriver | undefined {
    const ownerFilter = options?.ownerId ?? DEMO_OWNER_ID;
    const lorryFilter = options?.lorryId;
    return this.drivers.find((d) => {
      if (d.id !== driverId) return false;
      if ((d.ownerId || DEMO_OWNER_ID) !== ownerFilter) return false;
      if (lorryFilter && d.lorryId !== lorryFilter) return false;
      return true;
    });
  }

  private assertNoDuplicate(params: {
    ownerId: string;
    lorryId: string;
    mobile: string;
    licenceNumber?: string;
    excludeDriverId?: string;
  }): void {
    const normMobile = normalizeMobileNumber(params.mobile);
    const normLic = normalizeLicenceNumber(params.licenceNumber);

    for (const d of this.drivers) {
      if ((d.ownerId || DEMO_OWNER_ID) !== params.ownerId) continue;
      if (d.lorryId !== params.lorryId) continue;
      if (params.excludeDriverId && d.id === params.excludeDriverId) continue;

      if (normMobile && normalizeMobileNumber(d.mobile) === normMobile) {
        throw new Error(
          `A driver with mobile number ${params.mobile} is already registered on this lorry (${d.name}).`
        );
      }
      if (normLic && normalizeLicenceNumber(d.licenceNumber) === normLic) {
        throw new Error(
          `A driver with driving licence ${params.licenceNumber} is already registered on this lorry (${d.name}).`
        );
      }
    }
  }

  addDriver(input: CreateDriverInput): LorryDriver {
    const ownerId = input.ownerId || DEMO_OWNER_ID;
    const lorryId = input.lorryId.trim();
    const name = input.name.trim();
    const mobile = input.mobile.trim();

    if (!lorryId) throw new Error('Lorry ID is required.');
    if (!name) throw new Error('Driver full name is required.');
    if (!mobile) throw new Error('Driver mobile number is required.');
    if (!isValidMobileNumber(mobile)) {
      throw new Error('Enter a valid 10 to 15 digit mobile number.');
    }
    if (input.emergencyContact?.trim() && !isValidMobileNumber(input.emergencyContact)) {
      throw new Error('Enter a valid 10 to 15 digit emergency contact number.');
    }

    const safePhoto = sanitizePhoto(input.photoDataUrl);
    this.assertNoDuplicate({
      ownerId,
      lorryId,
      mobile,
      licenceNumber: input.licenceNumber,
    });

    const now = new Date().toISOString();
    const record: LorryDriver = {
      id: `DRV-${this.nextSeq++}`,
      ownerId,
      lorryId,
      name,
      mobile,
      licenceNumber: input.licenceNumber?.trim() || undefined,
      licenceExpiryDate: input.licenceExpiryDate || undefined,
      emergencyContact: input.emergencyContact?.trim() || undefined,
      address: input.address?.trim() || undefined,
      photoDataUrl: safePhoto,
      role: input.role ?? 'Secondary Driver',
      status: input.status ?? 'Available',
      createdAt: now,
      updatedAt: now,
    };

    this.drivers.unshift(record);
    if (!this.persist()) {
      this.drivers = this.drivers.filter((d) => d.id !== record.id);
      throw new Error(this.lastStorageError || 'Unable to save driver.');
    }
    this.notify();
    return record;
  }

  updateDriver(
    driverId: string,
    updates: UpdateDriverInput,
    ownerId: string = DEMO_OWNER_ID
  ): LorryDriver {
    const idx = this.drivers.findIndex(
      (d) => d.id === driverId && (d.ownerId || DEMO_OWNER_ID) === ownerId
    );
    if (idx === -1) throw new Error(`Driver "${driverId}" not found.`);

    const curr = this.drivers[idx];
    const nextName = updates.name !== undefined ? updates.name.trim() : curr.name;
    const nextMobile = updates.mobile !== undefined ? updates.mobile.trim() : curr.mobile;
    if (!nextName) throw new Error('Driver full name cannot be empty.');
    if (!nextMobile) throw new Error('Driver mobile number cannot be empty.');
    if (!isValidMobileNumber(nextMobile)) {
      throw new Error('Enter a valid 10 to 15 digit mobile number.');
    }
    if (
      updates.emergencyContact !== undefined &&
      updates.emergencyContact.trim() &&
      !isValidMobileNumber(updates.emergencyContact)
    ) {
      throw new Error('Enter a valid 10 to 15 digit emergency contact number.');
    }

    const nextLicence =
      updates.licenceNumber !== undefined
        ? updates.licenceNumber.trim() || undefined
        : curr.licenceNumber;

    const nextPhoto =
      updates.photoDataUrl !== undefined
        ? sanitizePhoto(updates.photoDataUrl)
        : curr.photoDataUrl;

    this.assertNoDuplicate({
      ownerId,
      lorryId: curr.lorryId,
      mobile: nextMobile,
      licenceNumber: nextLicence,
      excludeDriverId: curr.id,
    });

    const updated: LorryDriver = {
      ...curr,
      ...updates,
      name: nextName,
      mobile: nextMobile,
      licenceNumber: nextLicence,
      emergencyContact:
        updates.emergencyContact !== undefined
          ? updates.emergencyContact.trim() || undefined
          : curr.emergencyContact,
      address:
        updates.address !== undefined ? updates.address.trim() || undefined : curr.address,
      photoDataUrl: nextPhoto,
      updatedAt: new Date().toISOString(),
    };

    const prev = this.drivers[idx];
    this.drivers[idx] = updated;
    if (!this.persist()) {
      this.drivers[idx] = prev;
      throw new Error(this.lastStorageError || 'Unable to update driver.');
    }
    this.notify();
    return updated;
  }

  setDriverStatus(
    driverId: string,
    status: DriverAvailabilityStatus,
    ownerId: string = DEMO_OWNER_ID
  ): LorryDriver {
    const idx = this.drivers.findIndex(
      (d) => d.id === driverId && (d.ownerId || DEMO_OWNER_ID) === ownerId
    );
    if (idx === -1) throw new Error(`Driver "${driverId}" not found.`);

    const prev = this.drivers[idx];
    const updated: LorryDriver = {
      ...prev,
      status,
      updatedAt: new Date().toISOString(),
    };
    this.drivers[idx] = updated;
    if (!this.persist()) {
      this.drivers[idx] = prev;
      throw new Error(this.lastStorageError || 'Unable to update driver status.');
    }
    this.notify();
    return updated;
  }
}

export const DriverService = new DriverServiceClass();
