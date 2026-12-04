import {
  createVersionedStorage,
  DEMO_OWNER_ID,
  ensureOwnerId,
} from '../utils/storageAdapter';
import { DriverAvailabilityStatus, DriverService } from './driverService';

export type AssignmentType = 'ROUTE' | 'TRIP_DESIGN';

export type AssignmentStatus =
  | 'ASSIGNED'
  | 'ACCEPTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export interface DriverAssignmentSnapshot {
  title: string;
  pickup: string;
  intermediateStops: string[];
  destination: string;
  distanceKm?: number;
  durationSeconds?: number;
  customerName?: string;
  goodsType?: string;
  startDate?: string;
  completionDate?: string;
  notes?: string;
}

export interface DriverAssignment {
  assignmentId: string;
  ownerId: string;
  driverId: string;
  lorryId: string;
  lorryRegistration: string;
  assignmentType: AssignmentType;
  routeId?: string;
  tripDesignId?: string;
  tripId?: string;
  assignedAt: string;
  assignmentStatus: AssignmentStatus;
  driverStatus: DriverAvailabilityStatus;
  acceptedAt?: string;
  startedAt?: string;
  completedAt?: string;
  snapshot: DriverAssignmentSnapshot;
}

export interface CreateAssignmentInput {
  ownerId?: string;
  driverId: string;
  lorryId: string;
  lorryRegistration: string;
  assignmentType: AssignmentType;
  routeId?: string;
  tripDesignId?: string;
  tripId?: string;
  snapshot: DriverAssignmentSnapshot;
  /**
   * Must be explicitly set to `true` by the owner to reassign to an `On Trip` driver
   * or override a conflicting active assignment for the same route/trip.
   */
  allowReassignment?: boolean;
}

export interface CreateAssignmentResult {
  assignment: DriverAssignment;
  duplicatePrevented: boolean;
}

export const ALLOWED_ASSIGNMENT_TRANSITIONS: Record<AssignmentStatus, AssignmentStatus[]> = {
  ASSIGNED: ['ACCEPTED', 'REJECTED', 'CANCELLED'],
  ACCEPTED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

const ACTIVE_STATUSES: ReadonlySet<AssignmentStatus> = new Set([
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
]);

type Listener = () => void;

const assignmentStorage = createVersionedStorage<DriverAssignment[]>({
  key: 'fleetos_driver_assignments_v1',
  version: 1,
  validate: (data): data is DriverAssignment[] =>
    Array.isArray(data) &&
    data.every(
      (a) =>
        a &&
        typeof a === 'object' &&
        typeof (a as DriverAssignment).assignmentId === 'string' &&
        typeof (a as DriverAssignment).driverId === 'string' &&
        typeof (a as DriverAssignment).lorryId === 'string' &&
        typeof (a as DriverAssignment).assignmentType === 'string'
    ),
  migrate: (oldData) => {
    if (!Array.isArray(oldData)) return null;
    return ensureOwnerId(oldData as DriverAssignment[], DEMO_OWNER_ID);
  },
});

const computeNextAssignmentSeq = (list: DriverAssignment[]): number =>
  Math.max(
    1,
    ...list.map((a) => {
      const m = a.assignmentId.match(/(\d+)$/);
      return m ? Number(m[1]) + 1 : 1;
    })
  );

/**
 * Strictly isolated persistent Driver Assignment store (`fleetos_driver_assignments_v1`).
 * - Stored separately from reusable `fleetos_saved_routes_v1` and `fleetos_trips_v1`.
 * - Enforces ownerId + lorryId + driverId isolation on every read and write.
 * - Designed for straightforward migration to FastAPI + PostgreSQL with server-side RLS.
 * - NOTE: Client-side localStorage is owner-device demo persistence, not real cross-device push.
 */
class DriverAssignmentServiceClass {
  private assignments: DriverAssignment[] = [];
  private listeners: Set<Listener> = new Set();
  private nextSeq = 1;
  private lastStorageError: string | null = null;

  constructor() {
    this.hydrate();
  }

  private hydrate(): void {
    const loaded = assignmentStorage.load();
    if (loaded.status === 'ok') {
      this.assignments = ensureOwnerId(loaded.data, DEMO_OWNER_ID);
      this.lastStorageError = null;
    } else if (loaded.status === 'corrupted') {
      this.assignments = [];
      this.lastStorageError = loaded.error;
    } else {
      this.assignments = [];
      this.lastStorageError = null;
    }
    this.nextSeq = computeNextAssignmentSeq(this.assignments);
  }

  private persist(): boolean {
    const res = assignmentStorage.save(this.assignments);
    this.lastStorageError = res.ok ? null : (res.error ?? 'Failed to save assignment.');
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
   * Creates a driver-specific assignment after verifying:
   * 1. Selected driver exists under the same ownerId and lorryId.
   * 2. Driver is not Inactive.
   * 3. No duplicate active assignment already exists for the same source route/trip + driver.
   * Rolls back cleanly and throws if localStorage persistence fails.
   */
  createAssignment(input: CreateAssignmentInput): CreateAssignmentResult {
    const ownerId = input.ownerId || DEMO_OWNER_ID;
    const lorryId = input.lorryId.trim();
    const driverId = input.driverId.trim();

    if (!lorryId) throw new Error('Lorry ID is required to create an assignment.');
    if (!driverId) throw new Error('Please select a driver before sending.');

    if (input.assignmentType === 'ROUTE' && !input.routeId) {
      throw new Error('Route ID is required for a route assignment.');
    }
    if (input.assignmentType === 'TRIP_DESIGN' && !input.tripDesignId && !input.tripId) {
      throw new Error('Trip ID is required for a trip design assignment.');
    }

    // Strict ownership + lorry membership check
    const driver = DriverService.getById(driverId, { ownerId, lorryId });
    if (!driver) {
      throw new Error(
        'Selected driver is not assigned to this lorry or does not belong to this owner.'
      );
    }
    if (driver.status === 'Inactive') {
      throw new Error('Cannot send assignment to an Inactive driver.');
    }

    const driverHasActiveTrip = this.assignments.some(
      (a) =>
        (a.ownerId || DEMO_OWNER_ID) === ownerId &&
        a.lorryId === lorryId &&
        a.driverId === driverId &&
        a.assignmentStatus === 'IN_PROGRESS'
    );

    if ((driver.status === 'On Trip' || driverHasActiveTrip) && !input.allowReassignment) {
      throw new Error(
        'Selected driver is currently On Trip. Only Available drivers can be assigned unless explicit reassignment is confirmed.'
      );
    }

    // Duplicate-click prevention for active assignments targeting the same driver + source record
    const sourceKey =
      input.assignmentType === 'ROUTE'
        ? input.routeId
        : (input.tripDesignId || input.tripId);

    const existingActive = this.assignments.find((a) => {
      if (a.ownerId !== ownerId || a.lorryId !== lorryId || a.driverId !== driverId) {
        return false;
      }
      if (a.assignmentType !== input.assignmentType) return false;
      if (!ACTIVE_STATUSES.has(a.assignmentStatus)) return false;
      const existingSourceKey =
        a.assignmentType === 'ROUTE' ? a.routeId : (a.tripDesignId || a.tripId);
      return existingSourceKey === sourceKey;
    });

    if (existingActive) {
      return { assignment: existingActive, duplicatePrevented: true };
    }

    // Conflict protection: check if another driver on this lorry has an active assignment for the exact same route/trip
    const conflictingOtherDrivers = this.assignments.filter((a) => {
      if (a.ownerId !== ownerId || a.lorryId !== lorryId || a.driverId === driverId) {
        return false;
      }
      if (a.assignmentType !== input.assignmentType) return false;
      if (!ACTIVE_STATUSES.has(a.assignmentStatus)) return false;
      const existingSourceKey =
        a.assignmentType === 'ROUTE' ? a.routeId : (a.tripDesignId || a.tripId);
      return existingSourceKey === sourceKey;
    });

    if (conflictingOtherDrivers.length > 0 && !input.allowReassignment) {
      throw new Error(
        'This route or trip is already actively assigned to another driver on this lorry. Confirm explicit reassignment to transfer it.'
      );
    }

    const previousSnapshot = this.assignments.map((a) => ({ ...a }));

    if (conflictingOtherDrivers.length > 0 && input.allowReassignment) {
      const conflictIds = new Set(conflictingOtherDrivers.map((c) => c.assignmentId));
      this.assignments = this.assignments.map((a) =>
        conflictIds.has(a.assignmentId)
          ? { ...a, assignmentStatus: 'CANCELLED' as AssignmentStatus }
          : a
      );
    }

    const now = new Date().toISOString();
    const record: DriverAssignment = {
      assignmentId: `ASN-2026-${String(this.nextSeq++).padStart(3, '0')}`,
      ownerId,
      driverId,
      lorryId,
      lorryRegistration: input.lorryRegistration,
      assignmentType: input.assignmentType,
      routeId: input.routeId,
      tripDesignId: input.tripDesignId,
      tripId: input.tripId,
      assignedAt: now,
      assignmentStatus: 'ASSIGNED',
      driverStatus: driver.status,
      snapshot: {
        ...input.snapshot,
        intermediateStops: [...input.snapshot.intermediateStops],
      },
    };

    this.assignments.unshift(record);
    if (!this.persist()) {
      // Safe partial-failure rollback: restore previous state completely
      this.assignments = previousSnapshot;
      throw new Error(
        this.lastStorageError || 'Unable to persist driver assignment to storage.'
      );
    }

    this.notify();
    return { assignment: record, duplicatePrevented: false };
  }

  /**
   * Strict driver-isolated query: verifies ownerId + lorryId + driverId.
   * Driver 2 will NEVER receive assignments belonging to Driver 1.
   */
  getAssignmentsForDriver(params: {
    driverId: string;
    lorryId: string;
    ownerId?: string;
  }): DriverAssignment[] {
    const ownerId = params.ownerId || DEMO_OWNER_ID;
    const driver = DriverService.getById(params.driverId, {
      ownerId,
      lorryId: params.lorryId,
    });
    if (!driver) return [];

    return this.assignments
      .filter(
        (a) =>
          (a.ownerId || DEMO_OWNER_ID) === ownerId &&
          a.lorryId === params.lorryId &&
          a.driverId === params.driverId
      )
      .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
  }

  /**
   * Strict single-record lookup preventing cross-driver / cross-lorry / cross-owner access.
   */
  getAssignmentByIdForDriver(params: {
    assignmentId: string;
    driverId: string;
    lorryId: string;
    ownerId?: string;
  }): DriverAssignment | undefined {
    const ownerId = params.ownerId || DEMO_OWNER_ID;
    const driver = DriverService.getById(params.driverId, {
      ownerId,
      lorryId: params.lorryId,
    });
    if (!driver) return undefined;

    return this.assignments.find(
      (a) =>
        a.assignmentId === params.assignmentId &&
        (a.ownerId || DEMO_OWNER_ID) === ownerId &&
        a.lorryId === params.lorryId &&
        a.driverId === params.driverId
    );
  }

  updateAssignmentStatus(params: {
    assignmentId: string;
    driverId: string;
    lorryId: string;
    ownerId?: string;
    nextStatus: AssignmentStatus;
  }): DriverAssignment {
    const ownerId = params.ownerId || DEMO_OWNER_ID;
    const idx = this.assignments.findIndex(
      (a) =>
        a.assignmentId === params.assignmentId &&
        (a.ownerId || DEMO_OWNER_ID) === ownerId &&
        a.lorryId === params.lorryId &&
        a.driverId === params.driverId
    );
    if (idx === -1) {
      throw new Error('Assignment not found or access denied for this driver.');
    }

    const curr = this.assignments[idx];
    const allowed = ALLOWED_ASSIGNMENT_TRANSITIONS[curr.assignmentStatus];
    if (!allowed.includes(params.nextStatus)) {
      throw new Error(
        `Cannot transition assignment from "${curr.assignmentStatus}" to "${params.nextStatus}".`
      );
    }

    const now = new Date().toISOString();
    const updated: DriverAssignment = {
      ...curr,
      assignmentStatus: params.nextStatus,
      acceptedAt: params.nextStatus === 'ACCEPTED' ? now : curr.acceptedAt,
      startedAt: params.nextStatus === 'IN_PROGRESS' ? now : curr.startedAt,
      completedAt: params.nextStatus === 'COMPLETED' ? now : curr.completedAt,
    };

    const prev = this.assignments[idx];
    this.assignments[idx] = updated;
    if (!this.persist()) {
      this.assignments[idx] = prev;
      throw new Error(this.lastStorageError || 'Unable to update assignment status.');
    }
    this.notify();
    return updated;
  }
}

export const DriverAssignmentService = new DriverAssignmentServiceClass();
