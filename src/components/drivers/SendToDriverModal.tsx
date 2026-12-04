import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Package,
  Phone,
  Send,
  User,
  UserCheck,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import {
  DriverAvailabilityStatus,
  DriverService,
  LorryDriver,
} from '../../services/driverService';
import {
  AssignmentType,
  DriverAssignmentService,
  DriverAssignmentSnapshot,
} from '../../services/driverAssignmentService';
import { formatDuration } from '../../services/routingService';
import { Modal } from '../common/Modal';
import { DEMO_OWNER_ID } from '../../utils/storageAdapter';

interface SendToDriverModalProps {
  isOpen: boolean;
  onClose: () => void;
  lorry: Lorry;
  assignmentType: AssignmentType;
  summary: DriverAssignmentSnapshot;
  /**
   * When true, allows the owner to explicitly confirm reassignment to an `On Trip` driver
   * or transfer an active assignment. Defaults to false (normal flow: Available drivers only).
   */
  supportsReassignment?: boolean;
  /**
   * Called when the owner clicks "Confirm & Send".
   * Must throw an Error if assignment creation fails so the modal shows the error safely.
   */
  onConfirmSend: (
    driver: LorryDriver,
    options?: { allowReassignment?: boolean }
  ) => Promise<void> | void;
}

const STATUS_STYLE: Record<DriverAvailabilityStatus, { pill: string; dot: string }> = {
  Available: { pill: 'bg-[#14532D] text-[#86EFAC]', dot: 'bg-[#86EFAC]' },
  'On Trip': { pill: 'bg-[#402D00] text-[#FFD98B]', dot: 'bg-[#FFD98B]' },
  Inactive: { pill: 'bg-[#272A30] text-[#A1A1AA]', dot: 'bg-[#A1A1AA]' },
};

export const SendToDriverModal: React.FC<SendToDriverModalProps> = ({
  isOpen,
  onClose,
  lorry,
  assignmentType,
  summary,
  supportsReassignment = false,
  onConfirmSend,
}) => {
  const [tick, setTick] = useState(0);
  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [allowReassignment, setAllowReassignment] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ownerId = lorry.ownerId || DEMO_OWNER_ID;

  useEffect(() => {
    if (!isOpen) return;
    DriverService.ensurePrimaryDriverFromLorry(lorry);
    setTick((t) => t + 1);
    setError(null);
    setIsSending(false);
    setAllowReassignment(false);
    const u1 = DriverService.subscribe(() => setTick((t) => t + 1));
    const u2 = DriverAssignmentService.subscribe(() => setTick((t) => t + 1));
    return () => {
      u1();
      u2();
    };
  }, [isOpen, lorry]);

  const lorryDrivers = useMemo(
    () => DriverService.getByLorryId(lorry.id, ownerId),
    [lorry.id, ownerId, tick]
  );

  // Check whether a driver has an IN_PROGRESS assignment on this lorry
  const activeTripDriverIds = useMemo(() => {
    const busy = new Set<string>();
    for (const d of lorryDrivers) {
      const work = DriverAssignmentService.getAssignmentsForDriver({
        driverId: d.id,
        lorryId: lorry.id,
        ownerId,
      });
      if (work.some((a) => a.assignmentStatus === 'IN_PROGRESS')) {
        busy.add(d.id);
      }
    }
    return busy;
  }, [lorryDrivers, lorry.id, ownerId]);

  const isDriverSelectable = (d: LorryDriver): boolean => {
    if (d.status === 'Inactive') return false;
    const isBusy = d.status === 'On Trip' || activeTripDriverIds.has(d.id);
    if (isBusy) return supportsReassignment && allowReassignment;
    return true;
  };

  // Auto-select first Available driver when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const current = lorryDrivers.find((d) => d.id === selectedDriverId);
    if (current && isDriverSelectable(current)) return;
    const firstAvailable = lorryDrivers.find(
      (d) => d.status === 'Available' && !activeTripDriverIds.has(d.id)
    );
    setSelectedDriverId(firstAvailable?.id ?? '');
  }, [isOpen, lorryDrivers, selectedDriverId, allowReassignment, activeTripDriverIds]);

  const selectedDriver = useMemo(
    () => lorryDrivers.find((d) => d.id === selectedDriverId) ?? null,
    [lorryDrivers, selectedDriverId]
  );

  const hasOnTripDrivers = useMemo(
    () =>
      lorryDrivers.some(
        (d) => d.status === 'On Trip' || activeTripDriverIds.has(d.id)
      ),
    [lorryDrivers, activeTripDriverIds]
  );

  const handleConfirm = async () => {
    if (isSending) return;
    if (!selectedDriver) {
      setError('Please select an eligible Available driver assigned to this lorry.');
      return;
    }
    if (!isDriverSelectable(selectedDriver)) {
      setError(
        selectedDriver.status === 'Inactive'
          ? 'Inactive drivers cannot receive new assignments.'
          : 'This driver is currently On Trip. Select an Available driver.'
      );
      return;
    }

    setError(null);
    setIsSending(true);
    try {
      await onConfirmSend(selectedDriver, {
        allowReassignment: supportsReassignment && allowReassignment,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to create driver assignment. Please try again.'
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isSending) onClose();
      }}
      title={
        assignmentType === 'ROUTE'
          ? 'Assign Driver to Route'
          : 'Assign Driver to Trip'
      }
      subtitle={`Lorry ${lorry.registrationNumber} · ${lorry.model}`}
      maxWidth="lg"
    >
      <div className="space-y-5 fleetos-home-font text-[#F4F4F5]">
        {/* Assignment Preview Summary */}
        <section className="space-y-3 rounded-[16px] border border-[#272A30] bg-[#17181C] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#FACC15]">
              {assignmentType === 'ROUTE' ? 'Route Summary' : 'Trip Design Summary'}
            </span>
            <span className="font-mono text-xs text-[#A1A1AA] tabular-nums">
              {lorry.registrationNumber}
            </span>
          </div>

          {/* Ordered Waypoints */}
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#86EFAC]" />
              <span className="font-medium text-[#F4F4F5]">{summary.pickup}</span>
              <span className="ml-auto text-[11px] text-[#A1A1AA]">Pickup</span>
            </div>

            {summary.intermediateStops.map((stop, idx) => (
              <div key={`${stop}-${idx}`} className="flex items-center gap-2">
                <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#FACC15] text-[10px] font-bold text-[#0A0B0D] tabular-nums">
                  {idx + 1}
                </span>
                <span className="text-[#A1A1AA]">{stop}</span>
                <span className="ml-auto text-[11px] text-[#A1A1AA]">Stop {idx + 1}</span>
              </div>
            ))}

            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#EF4444]" />
              <span className="font-medium text-[#F4F4F5]">{summary.destination}</span>
              <span className="ml-auto text-[11px] text-[#A1A1AA]">Destination</span>
            </div>
          </div>

          {/* Distance, Duration & Optional Trip Details */}
          <div className="grid grid-cols-2 gap-2.5 border-t border-[#272A30] pt-3 sm:grid-cols-3">
            {summary.distanceKm !== undefined && summary.distanceKm > 0 && (
              <div className="rounded-xl border border-[#272A30] bg-[#121316] px-3 py-2">
                <span className="flex items-center gap-1 text-[11px] text-[#A1A1AA]">
                  <MapPin className="h-3 w-3 text-[#86EFAC]" />
                  Road Distance
                </span>
                <span className="mt-0.5 block font-mono text-sm font-bold text-[#F4F4F5] tabular-nums">
                  {summary.distanceKm.toLocaleString('en-IN')} km
                </span>
              </div>
            )}

            {summary.durationSeconds !== undefined && summary.durationSeconds > 0 && (
              <div className="rounded-xl border border-[#272A30] bg-[#121316] px-3 py-2">
                <span className="flex items-center gap-1 text-[11px] text-[#A1A1AA]">
                  <Clock className="h-3 w-3 text-[#FACC15]" />
                  Est. Duration
                </span>
                <span className="mt-0.5 block font-mono text-sm font-bold text-[#F4F4F5] tabular-nums">
                  {formatDuration(summary.durationSeconds)}
                </span>
              </div>
            )}

            {summary.startDate && (
              <div className="rounded-xl border border-[#272A30] bg-[#121316] px-3 py-2">
                <span className="flex items-center gap-1 text-[11px] text-[#A1A1AA]">
                  <Calendar className="h-3 w-3 text-[#93C5FD]" />
                  Schedule
                </span>
                <span className="mt-0.5 block font-mono text-xs font-semibold text-[#F4F4F5] tabular-nums">
                  {summary.startDate}
                  {summary.completionDate && summary.completionDate !== summary.startDate
                    ? ` → ${summary.completionDate}`
                    : ''}
                </span>
              </div>
            )}
          </div>

          {(summary.customerName || summary.goodsType) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#A1A1AA]">
              {summary.customerName && (
                <span>
                  Customer: <strong className="text-[#F4F4F5]">{summary.customerName}</strong>
                </span>
              )}
              {summary.goodsType && (
                <span className="inline-flex items-center gap-1">
                  <Package className="h-3 w-3 text-[#FACC15]" />
                  {summary.goodsType}
                </span>
              )}
            </div>
          )}
        </section>

        {/* Driver Selection List (Strictly Scoped to Selected Lorry) */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
              Select an Available Driver for {lorry.registrationNumber}
            </span>
            <span className="text-[11px] text-[#A1A1AA]">
              Only selected driver will receive this assignment
            </span>
          </div>

          {lorryDrivers.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-[#272A30] bg-[#121316] p-6 text-center">
              <User className="mx-auto h-6 w-6 text-[#A1A1AA]" />
              <p className="mt-2 text-sm font-semibold text-[#F4F4F5]">
                No drivers assigned to {lorry.registrationNumber}
              </p>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                Open the Drivers section for this lorry to add a driver before sending assignments.
              </p>
            </div>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {lorryDrivers.map((driver) => {
                const selectable = isDriverSelectable(driver);
                const isSelected = driver.id === selectedDriverId && selectable;
                const effectiveStatus: DriverAvailabilityStatus =
                  driver.status === 'Inactive'
                    ? 'Inactive'
                    : driver.status === 'On Trip' || activeTripDriverIds.has(driver.id)
                      ? 'On Trip'
                      : 'Available';
                const badgeStyle = STATUS_STYLE[effectiveStatus];

                return (
                  <button
                    key={driver.id}
                    type="button"
                    disabled={!selectable || isSending}
                    onClick={() => setSelectedDriverId(driver.id)}
                    className={clsx(
                      'flex w-full items-center justify-between gap-3 rounded-[14px] border p-3.5 text-left transition-colors',
                      !selectable
                        ? 'cursor-not-allowed border-[#272A30] bg-[#121316]/60 opacity-60'
                        : isSelected
                          ? 'border-2 border-[#FACC15] bg-[#FACC15]/10'
                          : 'border-[#272A30] bg-[#121316] hover:border-[#FACC15]/60'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {driver.photoDataUrl ? (
                        <img
                          src={driver.photoDataUrl}
                          alt={driver.name}
                          className={clsx(
                            'h-11 w-11 shrink-0 rounded-full object-cover border',
                            isSelected ? 'border-[#FACC15]' : 'border-[#272A30]'
                          )}
                        />
                      ) : (
                        <div
                          className={clsx(
                            'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                            isSelected
                              ? 'bg-[#FACC15] text-[#0A0B0D]'
                              : 'border border-[#272A30] bg-[#17181C] text-[#F4F4F5]'
                          )}
                        >
                          {isSelected ? (
                            <UserCheck className="h-4 w-4" />
                          ) : (
                            driver.name
                              .split(' ')
                              .map((p) => p[0])
                              .slice(0, 2)
                              .join('')
                              .toUpperCase()
                          )}
                        </div>
                      )}

                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#F4F4F5]">
                          {driver.name}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#A1A1AA]">
                          <span className="font-mono text-[#FACC15]">{driver.id}</span>
                          <span>· {driver.role}</span>
                          {driver.mobile && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Phone className="h-3 w-3" />
                              {driver.mobile}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className={clsx(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold',
                        badgeStyle.pill
                      )}
                    >
                      <span className={clsx('h-1.5 w-1.5 rounded-full', badgeStyle.dot)} />
                      {effectiveStatus}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Explicit Owner Reassignment Confirmation (only when explicitly supported) */}
          {supportsReassignment && hasOnTripDrivers && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#FACC15]/30 bg-[#FACC15]/10 px-3.5 py-2.5 text-xs text-[#FDE68A]">
              <input
                type="checkbox"
                checked={allowReassignment}
                onChange={(e) => setAllowReassignment(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#272A30] bg-[#121316] text-[#FACC15] focus:ring-[#FACC15]"
              />
              <span>
                <strong>Confirm explicit reassignment:</strong> Allow assigning to an On Trip
                driver and automatically cancel any conflicting active assignment on this route or
                trip.
              </span>
            </label>
          )}
        </section>

        {/* Honest Architecture Notice */}
        <div className="flex items-start gap-2 rounded-xl border border-[#272A30] bg-[#121316] px-3.5 py-2.5 text-[11px] text-[#A1A1AA]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FACC15]" />
          <span>
            Owner-device demo storage (<code className="font-mono text-[#F4F4F5]">localStorage</code>).
            Assignments are strictly scoped to the selected driver locally; cross-device delivery
            requires the future FastAPI + PostgreSQL backend.
          </span>
        </div>

        {/* Error Banner */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#272A30] pt-4">
          <button
            type="button"
            disabled={isSending}
            onClick={onClose}
            className="min-h-[42px] rounded-full border border-[#272A30] bg-[#17181C] px-4 py-2 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FACC15] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSending || !selectedDriver || !isDriverSelectable(selectedDriver)}
            onClick={handleConfirm}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full bg-[#FACC15] px-5 py-2 text-xs font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSending ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 animate-pulse" />
                Confirming...
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                Confirm Assignment
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
};
