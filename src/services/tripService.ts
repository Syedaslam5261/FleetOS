import { FleetTripRecord, TripLifecycleStatus } from '../types/fuelReceipt';
import {
  createVersionedStorage,
  DEMO_OWNER_ID,
  ensureOwnerId,
} from '../utils/storageAdapter';

type Listener = () => void;

/**
 * Allowed explicit trip lifecycle transitions.
 * Completed and Cancelled are terminal states.
 */
export const ALLOWED_TRIP_TRANSITIONS: Record<TripLifecycleStatus, TripLifecycleStatus[]> = {
  Scheduled: ['In Transit', 'Cancelled'],
  'In Transit': ['Completed', 'Cancelled'],
  Completed: [],
  Cancelled: [],
};

export function isValidTripTransition(
  from: TripLifecycleStatus,
  to: TripLifecycleStatus
): boolean {
  if (from === to) return true;
  return ALLOWED_TRIP_TRANSITIONS[from].includes(to);
}

/**
 * DEMO DATA ONLY.
 * Preserves existing LR-001..LR-006 trips and includes illustrative Phase 5 demo trips
 * for LR-008..LR-011. LR-007 (GJ 18 GH 5566) intentionally has 0 trips for empty-state coverage.
 */
export const DEMO_TRIPS: FleetTripRecord[] = [
  // Phase 5 illustrative demo trips for Phase 2 Home lorries (LR-008..LR-011)
  {
    id: 'TRP-2026-901',
    lorryId: 'LR-009',
    startLocation: 'Hyderabad',
    destination: 'Vijayawada',
    intermediateStops: ['Suryapet'],
    startDate: '2026-11-28',
    completionDate: '2026-11-30',
    status: 'In Transit',
    driverName: 'Suresh',
    driverMobile: '9849022334',
    customerName: 'Deccan Agro Logistics',
    goodsType: 'Packaged FMCG',
    distanceKm: 275,
    estimatedDurationSeconds: 16200,
    notes: 'Demo trip — currently in transit on NH-65.',
    isDemoSeed: true,
    createdAt: '2026-11-28T06:00:00Z',
    updatedAt: '2026-11-28T11:45:00Z',
  },
  {
    id: 'TRP-2026-801',
    lorryId: 'LR-008',
    startLocation: 'Hyderabad',
    destination: 'Warangal',
    startDate: '2026-12-01',
    completionDate: '2026-12-02',
    status: 'Scheduled',
    driverName: 'Ramesh Kumar',
    driverMobile: '9848011223',
    customerName: 'Telangana Builders Supply',
    goodsType: 'Hardware & Pipes',
    distanceKm: 148,
    estimatedDurationSeconds: 10800,
    notes: 'Demo trip — scheduled morning dispatch.',
    isDemoSeed: true,
    createdAt: '2026-11-28T09:00:00Z',
    updatedAt: '2026-11-28T09:00:00Z',
  },
  {
    id: 'TRP-2026-1101',
    lorryId: 'LR-011',
    startLocation: 'Hyderabad',
    destination: 'Nagpur',
    intermediateStops: ['Nizamabad', 'Adilabad'],
    startDate: '2026-11-22',
    completionDate: '2026-11-24',
    status: 'Completed',
    driverName: 'Mahesh',
    driverMobile: '9701044556',
    customerName: 'Central Pharma Dist.',
    goodsType: 'Medical Supplies',
    distanceKm: 502,
    estimatedDurationSeconds: 32400,
    notes: 'Demo trip — delivered on schedule.',
    isDemoSeed: true,
    createdAt: '2026-11-22T05:30:00Z',
    updatedAt: '2026-11-24T17:00:00Z',
  },
  {
    id: 'TRP-2026-1001',
    lorryId: 'LR-010',
    startLocation: 'Vijayawada',
    destination: 'Visakhapatnam',
    startDate: '2026-11-18',
    completionDate: '2026-11-20',
    status: 'Completed',
    driverName: 'Ravi Kumar',
    driverMobile: '9866033445',
    customerName: 'Coastal Steel Corp',
    goodsType: 'Steel Coils',
    distanceKm: 348,
    estimatedDurationSeconds: 23400,
    notes: 'Demo trip — completed prior to scheduled workshop maintenance.',
    isDemoSeed: true,
    createdAt: '2026-11-18T07:00:00Z',
    updatedAt: '2026-11-20T16:30:00Z',
  },

  // LR-001 (MH 12 RN 4821)
  { id: 'TRP-2026-101', lorryId: 'LR-001', startLocation: 'Mumbai', destination: 'Bengaluru', startDate: '2026-11-23', completionDate: '2026-11-26', status: 'In Transit', isDemoSeed: true },
  { id: 'TRP-2026-098', lorryId: 'LR-001', startLocation: 'Pune', destination: 'Hyderabad', startDate: '2026-11-16', completionDate: '2026-11-19', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2026-092', lorryId: 'LR-001', startLocation: 'Mumbai', destination: 'Ahmedabad', startDate: '2026-11-04', completionDate: '2026-11-06', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2026-081', lorryId: 'LR-001', startLocation: 'Bengaluru', destination: 'Mumbai', startDate: '2026-10-14', completionDate: '2026-10-17', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2026-064', lorryId: 'LR-001', startLocation: 'Mumbai', destination: 'Chennai', startDate: '2026-08-10', completionDate: '2026-08-14', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2025-412', lorryId: 'LR-001', startLocation: 'Mumbai', destination: 'Delhi', startDate: '2025-11-12', completionDate: '2025-11-16', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2025-318', lorryId: 'LR-001', startLocation: 'Pune', destination: 'Bengaluru', startDate: '2025-07-08', completionDate: '2025-07-11', status: 'Completed', isDemoSeed: true },

  // LR-002 (NL 01 AA 6512)
  { id: 'TRP-2026-204', lorryId: 'LR-002', startLocation: 'Surat', destination: 'Mumbai', startDate: '2026-11-24', completionDate: '2026-11-26', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2026-197', lorryId: 'LR-002', startLocation: 'Ahmedabad', destination: 'Pune', startDate: '2026-11-11', completionDate: '2026-11-14', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2026-175', lorryId: 'LR-002', startLocation: 'Surat', destination: 'Indore', startDate: '2026-10-05', completionDate: '2026-10-08', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2025-510', lorryId: 'LR-002', startLocation: 'Vapi', destination: 'Nagpur', startDate: '2025-09-18', completionDate: '2025-09-21', status: 'Completed', isDemoSeed: true },

  // LR-003 (KA 04 D 7712)
  { id: 'TRP-2026-305', lorryId: 'LR-003', startLocation: 'Bengaluru', destination: 'Chennai', startDate: '2026-11-23', completionDate: '2026-11-25', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2026-288', lorryId: 'LR-003', startLocation: 'Chennai', destination: 'Coimbatore', startDate: '2026-11-08', completionDate: '2026-11-10', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2025-602', lorryId: 'LR-003', startLocation: 'Bengaluru', destination: 'Hyderabad', startDate: '2025-10-10', completionDate: '2025-10-12', status: 'Completed', isDemoSeed: true },

  // LR-004 (TS 09 AB 1234)
  { id: 'TRP-2026-402', lorryId: 'LR-004', startLocation: 'Hyderabad', destination: 'Vijayawada', startDate: '2026-11-24', completionDate: '2026-11-25', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2026-391', lorryId: 'LR-004', startLocation: 'Vijayawada', destination: 'Visakhapatnam', startDate: '2026-11-12', completionDate: '2026-11-14', status: 'Completed', isDemoSeed: true },

  // LR-005 (AP 39 CD 9087)
  { id: 'TRP-2026-501', lorryId: 'LR-005', startLocation: 'Vijayawada', destination: 'Chennai Port', startDate: '2026-11-23', completionDate: '2026-11-26', status: 'In Transit', isDemoSeed: true },
  { id: 'TRP-2026-489', lorryId: 'LR-005', startLocation: 'Nellore', destination: 'Bengaluru', startDate: '2026-11-05', completionDate: '2026-11-07', status: 'Completed', isDemoSeed: true },

  // LR-006 (TN 22 EF 3344)
  { id: 'TRP-2026-601', lorryId: 'LR-006', startLocation: 'Chennai', destination: 'Coimbatore', startDate: '2026-11-24', completionDate: '2026-11-26', status: 'Completed', isDemoSeed: true },
  { id: 'TRP-2026-588', lorryId: 'LR-006', startLocation: 'Coimbatore', destination: 'Madurai', startDate: '2026-11-10', completionDate: '2026-11-11', status: 'Completed', isDemoSeed: true },
];

const tripStorage = createVersionedStorage<FleetTripRecord[]>({
  key: 'fleetos_trips_v1',
  version: 1,
  validate: (data): data is FleetTripRecord[] =>
    Array.isArray(data) &&
    data.every(
      (t) =>
        t &&
        typeof t === 'object' &&
        typeof (t as FleetTripRecord).id === 'string' &&
        typeof (t as FleetTripRecord).lorryId === 'string' &&
        typeof (t as FleetTripRecord).startLocation === 'string' &&
        typeof (t as FleetTripRecord).destination === 'string'
    ),
  migrate: (oldData) => {
    if (!Array.isArray(oldData)) return null;
    return ensureOwnerId(oldData as FleetTripRecord[], DEMO_OWNER_ID);
  },
});

const computeNextSeq = (list: FleetTripRecord[]) =>
  Math.max(
    1200,
    ...list.map((t) => {
      const m = t.id.match(/(\d+)$/);
      return m ? Number(m[1]) + 1 : 1200;
    })
  );

export type CreateTripInput = Omit<
  FleetTripRecord,
  'id' | 'status' | 'archivedAt' | 'isDemoSeed' | 'createdAt' | 'updatedAt'
> & {
  status?: TripLifecycleStatus;
};

/**
 * Authoritative reactive TripService with versioned localStorage persistence (`fleetos_trips_v1`).
 * Never stores duplicate financial totals; Fuel, Maintenance, and Invoices remain authoritative.
 * Never automatically mutates LorryService status.
 */
class TripServiceClass {
  private trips: FleetTripRecord[] = [];
  private listeners: Set<Listener> = new Set();
  private nextSeq = 1200;
  private lastStorageError: string | null = null;

  constructor() {
    this.hydrate();
  }

  private hydrate(): void {
    const loaded = tripStorage.load();
    if (loaded.status === 'ok' && loaded.data.length > 0) {
      const existingIds = new Set(loaded.data.map((t) => t.id));
      const phase5DemoIds = new Set(['TRP-2026-901', 'TRP-2026-801', 'TRP-2026-1101', 'TRP-2026-1001']);
      const missingPhase5Demos = DEMO_TRIPS.filter(
        (seed) => phase5DemoIds.has(seed.id) && !existingIds.has(seed.id)
      );
      const merged = [...missingPhase5Demos, ...loaded.data];
      this.trips = ensureOwnerId(merged, DEMO_OWNER_ID);
      this.lastStorageError = null;
      if (missingPhase5Demos.length > 0) {
        this.persist();
      }
    } else if (loaded.status === 'corrupted') {
      this.trips = ensureOwnerId([...DEMO_TRIPS], DEMO_OWNER_ID);
      this.lastStorageError = loaded.error;
    } else {
      this.trips = ensureOwnerId([...DEMO_TRIPS], DEMO_OWNER_ID);
      this.lastStorageError = null;
      this.persist();
    }
    this.nextSeq = computeNextSeq(this.trips);
  }

  private persist(): void {
    const res = tripStorage.save(this.trips);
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

  private notify(): void {
    this.listeners.forEach((l) => l());
  }

  getAllTrips(options?: { ownerId?: string; includeArchived?: boolean }): FleetTripRecord[] {
    const ownerFilter = options?.ownerId;
    const includeArchived = options?.includeArchived ?? false;
    return this.trips
      .filter((t) => {
        if (!includeArchived && t.archivedAt) return false;
        if (ownerFilter && (t.ownerId ?? DEMO_OWNER_ID) !== ownerFilter) return false;
        return true;
      })
      .sort((a, b) => b.startDate.localeCompare(a.startDate) || b.id.localeCompare(a.id));
  }

  getByLorryId(
    lorryId: string,
    options?: { ownerId?: string; includeArchived?: boolean }
  ): FleetTripRecord[] {
    return this.getAllTrips(options).filter((t) => t.lorryId === lorryId);
  }

  getById(
    tripId: string,
    options?: { ownerId?: string; includeArchived?: boolean }
  ): FleetTripRecord | undefined {
    const ownerFilter = options?.ownerId;
    const includeArchived = options?.includeArchived ?? false;
    return this.trips.find((t) => {
      if (t.id !== tripId) return false;
      if (!includeArchived && t.archivedAt) return false;
      if (ownerFilter && (t.ownerId ?? DEMO_OWNER_ID) !== ownerFilter) return false;
      return true;
    });
  }

  createTrip(input: CreateTripInput): FleetTripRecord {
    if (!input.lorryId.trim()) throw new Error('Lorry selection is required.');
    if (!input.startLocation.trim()) throw new Error('Pickup location is required.');
    if (!input.destination.trim()) throw new Error('Destination is required.');
    if (!input.startDate) throw new Error('Trip start date is required.');
    const completionDate = input.completionDate || input.startDate;
    if (completionDate < input.startDate) {
      throw new Error('Completion date cannot be earlier than start date.');
    }

    const ts = new Date().toISOString();
    const record: FleetTripRecord = {
      ...input,
      id: `TRP-2026-${this.nextSeq++}`,
      ownerId: input.ownerId || DEMO_OWNER_ID,
      startLocation: input.startLocation.trim(),
      destination: input.destination.trim(),
      intermediateStops: (input.intermediateStops ?? [])
        .map((s) => s.trim())
        .filter(Boolean),
      completionDate,
      status: input.status ?? 'Scheduled',
      driverName: input.driverName?.trim() || undefined,
      driverMobile: input.driverMobile?.trim() || undefined,
      customerName: input.customerName?.trim() || undefined,
      goodsType: input.goodsType?.trim() || undefined,
      distanceKm:
        input.distanceKm !== undefined && Number.isFinite(input.distanceKm) && input.distanceKm > 0
          ? Math.round(input.distanceKm * 10) / 10
          : undefined,
      estimatedDurationSeconds:
        input.estimatedDurationSeconds !== undefined &&
        Number.isFinite(input.estimatedDurationSeconds) &&
        input.estimatedDurationSeconds > 0
          ? Math.round(input.estimatedDurationSeconds)
          : undefined,
      savedRouteId: input.savedRouteId || undefined,
      notes: input.notes?.trim() || undefined,
      isDemoSeed: false,
      createdAt: ts,
      updatedAt: ts,
    };

    this.trips.unshift(record);
    this.persist();
    this.notify();
    return record;
  }

  updateTrip(
    tripId: string,
    updates: Partial<
      Omit<FleetTripRecord, 'id' | 'ownerId' | 'lorryId' | 'status' | 'archivedAt' | 'createdAt'>
    >
  ): FleetTripRecord {
    const idx = this.trips.findIndex((t) => t.id === tripId && !t.archivedAt);
    if (idx === -1) throw new Error(`Trip "${tripId}" not found.`);

    const curr = this.trips[idx];

    // Runtime guard: prevent programmatic lorryId reassignment on existing trips
    const maybeLorryId = (updates as Record<string, unknown>).lorryId;
    if (maybeLorryId !== undefined && maybeLorryId !== curr.lorryId) {
      throw new Error('Cannot reassign lorry on an existing trip. Create a new trip instead.');
    }

    const nextStartLocation =
      updates.startLocation !== undefined ? updates.startLocation.trim() : curr.startLocation;
    if (!nextStartLocation) {
      throw new Error('Pickup location cannot be empty.');
    }

    const nextDestination =
      updates.destination !== undefined ? updates.destination.trim() : curr.destination;
    if (!nextDestination) {
      throw new Error('Destination cannot be empty.');
    }

    const nextStart = updates.startDate ?? curr.startDate;
    const nextEnd = updates.completionDate ?? curr.completionDate;
    if (!nextStart) {
      throw new Error('Trip start date cannot be empty.');
    }
    if (nextEnd < nextStart) {
      throw new Error('Completion date cannot be earlier than start date.');
    }

    const updated: FleetTripRecord = {
      ...curr,
      ...updates,
      lorryId: curr.lorryId,
      startLocation: nextStartLocation,
      destination: nextDestination,
      intermediateStops:
        updates.intermediateStops !== undefined
          ? updates.intermediateStops.map((s) => s.trim()).filter(Boolean)
          : curr.intermediateStops,
      driverName:
        updates.driverName !== undefined ? updates.driverName.trim() || undefined : curr.driverName,
      driverMobile:
        updates.driverMobile !== undefined
          ? updates.driverMobile.trim() || undefined
          : curr.driverMobile,
      customerName:
        updates.customerName !== undefined
          ? updates.customerName.trim() || undefined
          : curr.customerName,
      goodsType:
        updates.goodsType !== undefined ? updates.goodsType.trim() || undefined : curr.goodsType,
      notes: updates.notes !== undefined ? updates.notes.trim() || undefined : curr.notes,
      updatedAt: new Date().toISOString(),
    };

    this.trips[idx] = updated;
    this.persist();
    this.notify();
    return updated;
  }

  updateTripStatus(tripId: string, nextStatus: TripLifecycleStatus): FleetTripRecord {
    const idx = this.trips.findIndex((t) => t.id === tripId && !t.archivedAt);
    if (idx === -1) throw new Error(`Trip "${tripId}" not found.`);

    const curr = this.trips[idx];
    if (!isValidTripTransition(curr.status, nextStatus)) {
      throw new Error(
        `Invalid trip status transition: cannot move "${curr.status}" to "${nextStatus}".`
      );
    }

    const ts = new Date().toISOString();
    const updated: FleetTripRecord = {
      ...curr,
      status: nextStatus,
      completionDate:
        nextStatus === 'Completed' && curr.completionDate < curr.startDate
          ? ts.slice(0, 10)
          : curr.completionDate,
      updatedAt: ts,
    };

    this.trips[idx] = updated;
    this.persist();
    this.notify();
    return updated;
  }

  archiveTrip(tripId: string): boolean {
    const idx = this.trips.findIndex((t) => t.id === tripId && !t.archivedAt);
    if (idx === -1) return false;
    const ts = new Date().toISOString();
    this.trips[idx] = {
      ...this.trips[idx],
      archivedAt: ts,
      updatedAt: ts,
    };
    this.persist();
    this.notify();
    return true;
  }
}

export const TripService = new TripServiceClass();
