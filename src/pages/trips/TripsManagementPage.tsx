import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowLeft,
  Bookmark,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  Navigation,
  Package,
  Play,
  Plus,
  Search,
  Send,
  TrendingDown,
  TrendingUp,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { clsx } from 'clsx';
import { FleetTripRecord, TripLifecycleStatus } from '../../types/fuelReceipt';
import { Lorry } from '../../types/lorry';
import { LorryService } from '../../services/lorryService';
import {
  ALLOWED_TRIP_TRANSITIONS,
  TripService,
} from '../../services/tripService';
import { SavedRouteService } from '../../services/savedRouteService';
import { FuelReceiptService } from '../../services/fuelReceiptService';
import { MaintenanceService } from '../../services/maintenanceService';
import { InvoiceService } from '../../services/invoiceService';
import { buildTripFinancialStatement } from '../../utils/tripProfitLoss';
import { formatDuration } from '../../services/routingService';
import { FleetOSLogo } from '../../components/common/FleetOSBrand';
import { formatINR } from '../../utils/formatters';
import { SendToDriverModal } from '../../components/drivers/SendToDriverModal';
import { DriverAssignmentService } from '../../services/driverAssignmentService';
import { LorryDriver } from '../../services/driverService';
import { DEMO_OWNER_ID } from '../../utils/storageAdapter';

const STATUS_BADGE: Record<TripLifecycleStatus, string> = {
  Scheduled: 'border-blue-400/30 bg-blue-500/15 text-blue-300',
  'In Transit': 'border-[#f5c431]/40 bg-[#f5c431]/15 text-[#f5c431]',
  Completed: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
  Cancelled: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
};

const todayIso = () => new Date().toISOString().slice(0, 10);

export const TripsManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [tick, setTick] = useState(0);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [lorryFilter, setLorryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TripLifecycleStatus>('ALL');

  // Modals
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingTrip, setEditingTrip] = useState<FleetTripRecord | null>(null);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [tripToArchive, setTripToArchive] = useState<FleetTripRecord | null>(null);
  const [pendingSendTrip, setPendingSendTrip] = useState<{
    trip: FleetTripRecord;
    lorry: Lorry;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Form fields
  const [formLorryId, setFormLorryId] = useState('');
  const [formDriverName, setFormDriverName] = useState('');
  const [formDriverMobile, setFormDriverMobile] = useState('');
  const [formPickup, setFormPickup] = useState('');
  const [formDestination, setFormDestination] = useState('');
  const [formStopsText, setFormStopsText] = useState('');
  const [formCustomer, setFormCustomer] = useState('');
  const [formGoods, setFormGoods] = useState('');
  const [formStartDate, setFormStartDate] = useState(todayIso());
  const [formCompletionDate, setFormCompletionDate] = useState(todayIso());
  const [formSavedRouteId, setFormSavedRouteId] = useState('');
  const [formDistanceKm, setFormDistanceKm] = useState('');
  const [formDurationSec, setFormDurationSec] = useState<number | undefined>(undefined);
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const u1 = TripService.subscribe(() => setTick((t) => t + 1));
    const u2 = LorryService.subscribe(() => setTick((t) => t + 1));
    const u3 = FuelReceiptService.subscribe(() => setTick((t) => t + 1));
    const u4 = MaintenanceService.subscribe(() => setTick((t) => t + 1));
    const u5 = InvoiceService.subscribe(() => setTick((t) => t + 1));
    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  const lorries = useMemo(() => LorryService.getAllLorries(), [tick]);
  const lorryMap = useMemo(() => {
    const m = new Map<string, Lorry>();
    for (const l of lorries) m.set(l.id, l);
    return m;
  }, [lorries]);

  const trips = useMemo(() => TripService.getAllTrips(), [tick]);

  const savedRoutesForFormLorry = useMemo(
    () => (formLorryId ? SavedRouteService.getByLorryId(formLorryId) : []),
    [formLorryId, tick]
  );

  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trips.filter((t) => {
      if (lorryFilter !== 'ALL' && t.lorryId !== lorryFilter) return false;
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (q) {
        const lorryReg = lorryMap.get(t.lorryId)?.registrationNumber.toLowerCase() ?? '';
        return (
          t.id.toLowerCase().includes(q) ||
          t.startLocation.toLowerCase().includes(q) ||
          t.destination.toLowerCase().includes(q) ||
          (t.customerName || '').toLowerCase().includes(q) ||
          (t.driverName || '').toLowerCase().includes(q) ||
          lorryReg.includes(q)
        );
      }
      return true;
    });
  }, [trips, lorryFilter, statusFilter, searchQuery, lorryMap]);

  const counts = useMemo(() => {
    let scheduled = 0;
    let inTransit = 0;
    let completed = 0;
    for (const t of trips) {
      if (t.status === 'Scheduled') scheduled++;
      else if (t.status === 'In Transit') inTransit++;
      else if (t.status === 'Completed') completed++;
    }
    return { total: trips.length, scheduled, inTransit, completed };
  }, [trips]);

  const selectedTrip = useMemo(
    () => (selectedTripId ? trips.find((t) => t.id === selectedTripId) ?? null : null),
    [trips, selectedTripId]
  );

  const selectedTripStatement = useMemo(() => {
    if (!selectedTrip) return null;
    return buildTripFinancialStatement(selectedTrip.lorryId, selectedTrip);
  }, [selectedTrip, tick]);

  const openCreateModal = () => {
    const defaultLorry =
      (lorryFilter !== 'ALL' ? lorryMap.get(lorryFilter) : lorries[0]) ?? lorries[0];
    setEditingTrip(null);
    setFormLorryId(defaultLorry?.id ?? '');
    setFormDriverName(defaultLorry?.driverName ?? '');
    setFormDriverMobile(defaultLorry?.driverMobile ?? '');
    setFormPickup('');
    setFormDestination('');
    setFormStopsText('');
    setFormCustomer('');
    setFormGoods('');
    setFormStartDate(todayIso());
    setFormCompletionDate(todayIso());
    setFormSavedRouteId('');
    setFormDistanceKm('');
    setFormDurationSec(undefined);
    setFormNotes('');
    setFormError(null);
    setShowFormModal(true);
  };

  const openEditModal = (t: FleetTripRecord) => {
    setEditingTrip(t);
    setFormLorryId(t.lorryId);
    setFormDriverName(t.driverName || '');
    setFormDriverMobile(t.driverMobile || '');
    setFormPickup(t.startLocation);
    setFormDestination(t.destination);
    setFormStopsText((t.intermediateStops ?? []).join(', '));
    setFormCustomer(t.customerName || '');
    setFormGoods(t.goodsType || '');
    setFormStartDate(t.startDate);
    setFormCompletionDate(t.completionDate);
    setFormSavedRouteId(t.savedRouteId || '');
    setFormDistanceKm(t.distanceKm ? String(t.distanceKm) : '');
    setFormDurationSec(t.estimatedDurationSeconds);
    setFormNotes(t.notes || '');
    setFormError(null);
    setShowFormModal(true);
  };

  const handleLorryChange = (nextLorryId: string) => {
    setFormLorryId(nextLorryId);
    setFormSavedRouteId('');
    const nextLorry = lorryMap.get(nextLorryId);
    if (nextLorry && !editingTrip) {
      setFormDriverName(nextLorry.driverName || '');
      setFormDriverMobile(nextLorry.driverMobile || '');
    }
  };

  const handleSelectSavedRoute = (routeId: string) => {
    setFormSavedRouteId(routeId);
    if (!routeId) return;
    const found = savedRoutesForFormLorry.find((r) => r.id === routeId);
    if (!found) return;
    setFormPickup(found.startLocation.shortName || found.startLocation.label);
    setFormDestination(found.destination.shortName || found.destination.label);
    setFormStopsText(
      found.intermediateStops.map((s) => s.shortName || s.label).join(', ')
    );
    setFormDistanceKm(String(found.distanceKm));
    setFormDurationSec(found.durationSeconds);
  };

  const handleSaveTrip = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const stopsList = formStopsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const distNum = formDistanceKm.trim() ? Number(formDistanceKm) : undefined;
    if (distNum !== undefined && (!Number.isFinite(distNum) || distNum <= 0)) {
      setFormError('Route distance must be a positive number.');
      return;
    }

    try {
      let savedTrip: FleetTripRecord;
      if (editingTrip) {
        savedTrip = TripService.updateTrip(editingTrip.id, {
          driverName: formDriverName,
          driverMobile: formDriverMobile,
          startLocation: formPickup,
          destination: formDestination,
          intermediateStops: stopsList,
          customerName: formCustomer,
          goodsType: formGoods,
          startDate: formStartDate,
          completionDate: formCompletionDate,
          savedRouteId: formSavedRouteId || undefined,
          distanceKm: distNum,
          estimatedDurationSeconds: formDurationSec,
          notes: formNotes,
        });
        showToast(`Trip ${editingTrip.id} updated.`);
      } else {
        savedTrip = TripService.createTrip({
          lorryId: formLorryId,
          driverName: formDriverName,
          driverMobile: formDriverMobile,
          startLocation: formPickup,
          destination: formDestination,
          intermediateStops: stopsList,
          customerName: formCustomer,
          goodsType: formGoods,
          startDate: formStartDate,
          completionDate: formCompletionDate,
          savedRouteId: formSavedRouteId || undefined,
          distanceKm: distNum,
          estimatedDurationSeconds: formDurationSec,
          notes: formNotes,
        });
        showToast(`Trip ${savedTrip.id} created (Scheduled).`);
      }
      setShowFormModal(false);
      setEditingTrip(null);
      return savedTrip;
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save trip.');
      return null;
    }
  };

  const handleSaveAndSendTrip = () => {
    setFormError(null);
    const lorry = lorryMap.get(editingTrip ? editingTrip.lorryId : formLorryId);
    if (!lorry) {
      setFormError('Please select a valid lorry before sending to a driver.');
      return;
    }
    const syntheticEvent = { preventDefault: () => {} } as React.FormEvent;
    const savedTrip = handleSaveTrip(syntheticEvent);
    if (savedTrip) {
      setPendingSendTrip({ trip: savedTrip, lorry });
    }
  };

  const handleConfirmSendTripToDriver = (driver: LorryDriver) => {
    if (!pendingSendTrip) return;
    const { trip, lorry } = pendingSendTrip;
    const { assignment, duplicatePrevented } = DriverAssignmentService.createAssignment({
      ownerId: lorry.ownerId || DEMO_OWNER_ID,
      driverId: driver.id,
      lorryId: lorry.id,
      lorryRegistration: lorry.registrationNumber,
      assignmentType: 'TRIP_DESIGN',
      tripDesignId: trip.id,
      tripId: trip.id,
      snapshot: {
        title: `${trip.startLocation} → ${trip.destination}`,
        pickup: trip.startLocation,
        intermediateStops: trip.intermediateStops ?? [],
        destination: trip.destination,
        distanceKm: trip.distanceKm,
        durationSeconds: trip.estimatedDurationSeconds,
        customerName: trip.customerName,
        goodsType: trip.goodsType,
        startDate: trip.startDate,
        completionDate: trip.completionDate,
        notes: trip.notes,
      },
    });
    showToast(
      duplicatePrevented
        ? `Trip ${trip.id} is already assigned to ${driver.name} (${assignment.assignmentId}).`
        : `Trip ${trip.id} assigned to ${driver.name} (${assignment.assignmentId}).`
    );
  };

  const handleTransitionStatus = (tripId: string, nextStatus: TripLifecycleStatus) => {
    try {
      TripService.updateTripStatus(tripId, nextStatus);
      showToast(`Trip ${tripId} marked as ${nextStatus}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid status transition.');
    }
  };

  const handleConfirmArchiveTrip = () => {
    if (!tripToArchive) return;
    const targetId = tripToArchive.id;
    const ok = TripService.archiveTrip(targetId);
    setTripToArchive(null);
    if (ok) {
      if (selectedTripId === targetId) setSelectedTripId(null);
      showToast(`Trip ${targetId} archived.`);
    }
  };

  const inputCls =
    'min-h-[44px] w-full rounded-xl border border-white/10 bg-[#080c15] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#f5c431] focus:outline-none';

  return (
    <div className="min-h-screen w-full bg-[#05070b] text-white">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-[#111624] px-4 py-3 text-xs font-semibold text-white shadow-2xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#05070b]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => navigate('/fleet')}
            className="focus:outline-none"
          >
            <FleetOSLogo variant="dark" subtitle="Trip Management" />
          </button>

          <button
            type="button"
            onClick={() => navigate('/fleet')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#111624] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-white/25 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Fleet Home
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pb-16 pt-6 sm:px-6">
        {/* Title & Primary Create CTA */}
        <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-blue-400">
              Dispatch &amp; Trip P&amp;L
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Trip Management
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Plan trips, manage explicit lifecycle transitions, and review live P&amp;L from Fuel, Maintenance, and Invoices.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#f5c431] px-5 py-3 text-sm font-extrabold text-[#0b101d] shadow-md hover:bg-[#ffd24d] sm:w-auto"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            Create Trip
          </button>
        </section>

        {/* KPI Overview Strip */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-[#111624] p-4">
            <p className="text-[11px] font-semibold text-slate-400">Total Active Trips</p>
            <p className="mt-1.5 font-mono text-2xl font-extrabold text-white">{counts.total}</p>
          </div>
          <div className="rounded-2xl border border-blue-400/20 bg-blue-500/10 p-4">
            <p className="text-[11px] font-semibold text-blue-300">Scheduled</p>
            <p className="mt-1.5 font-mono text-2xl font-extrabold text-white">{counts.scheduled}</p>
          </div>
          <div className="rounded-2xl border border-[#f5c431]/25 bg-[#f5c431]/10 p-4">
            <p className="text-[11px] font-semibold text-[#f5c431]">In Transit</p>
            <p className="mt-1.5 font-mono text-2xl font-extrabold text-[#f5c431]">{counts.inTransit}</p>
          </div>
          <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-4">
            <p className="text-[11px] font-semibold text-emerald-300">Completed</p>
            <p className="mt-1.5 font-mono text-2xl font-extrabold text-emerald-300">{counts.completed}</p>
          </div>
        </section>

        {/* Search, Lorry Filter & Status Filter */}
        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#111624] p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search trip ID, route, customer, driver, or lorry..."
                className="h-11 w-full rounded-xl border border-white/10 bg-[#080c15] pl-10 pr-9 text-sm text-white placeholder:text-slate-500 focus:border-[#f5c431] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="Filter by lorry"
              value={lorryFilter}
              onChange={(e) => setLorryFilter(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/10 bg-[#080c15] px-3 text-sm text-white focus:border-[#f5c431] focus:outline-none"
            >
              <option value="ALL">All Lorries</option>
              {lorries.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.registrationNumber} — {l.model}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {(['ALL', 'Scheduled', 'In Transit', 'Completed', 'Cancelled'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={clsx(
                  'flex-shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors',
                  statusFilter === st
                    ? 'border-[#f5c431]/60 bg-[#f5c431] text-[#0b101d]'
                    : 'border-white/10 bg-[#0a0e18] text-slate-300 hover:text-white'
                )}
              >
                {st === 'ALL' ? 'All' : st}
              </button>
            ))}
          </div>
        </section>

        {/* Trips List */}
        {filteredTrips.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#111624] px-6 py-14 text-center">
            <Navigation className="h-8 w-8 text-slate-500" />
            <h3 className="mt-3 text-base font-bold text-white">No trips found</h3>
            <p className="mt-1 max-w-sm text-xs text-slate-400">
              Create a new trip or adjust your lorry/status filters.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#f5c431] px-4 py-2 text-xs font-extrabold text-[#0b101d]"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Trip
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredTrips.map((trip) => {
              const lorry = lorryMap.get(trip.lorryId);
              const stmt = buildTripFinancialStatement(trip.lorryId, trip);
              const transitions = ALLOWED_TRIP_TRANSITIONS[trip.status];

              return (
                <article
                  key={trip.id}
                  className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#111624] p-4 space-y-3.5 transition-colors hover:border-blue-400/35"
                >
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-blue-300">{trip.id}</span>
                        <span
                          className={clsx(
                            'rounded-full border px-2 py-0.5 text-[10px] font-bold',
                            STATUS_BADGE[trip.status]
                          )}
                        >
                          {trip.status}
                        </span>
                        {trip.isDemoSeed && (
                          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-400">
                            Demo
                          </span>
                        )}
                      </div>
                      <h2 className="text-base font-extrabold text-white truncate">
                        {trip.startLocation} → {trip.destination}
                      </h2>
                      {trip.intermediateStops && trip.intermediateStops.length > 0 && (
                        <p className="text-[11px] text-slate-400 truncate">
                          Via: {trip.intermediateStops.join(' · ')}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit ${trip.id}`}
                        onClick={() => openEditModal(trip)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Archive ${trip.id}`}
                        onClick={() => setTripToArchive(trip)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:border-rose-400/40 hover:text-rose-300"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Metadata */}
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/5 bg-[#0a0e18] p-3 text-xs text-slate-300">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Truck className="h-3.5 w-3.5 text-[#f5c431] flex-shrink-0" />
                      <span className="font-mono font-semibold truncate">
                        {lorry?.registrationNumber || trip.lorryId}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <User className="h-3.5 w-3.5 text-blue-400 flex-shrink-0" />
                      <span className="truncate">{trip.driverName || lorry?.driverName || 'Unassigned'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Calendar className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
                      <span>{trip.startDate}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <MapPin className="h-3.5 w-3.5 text-emerald-400 flex-shrink-0" />
                      <span>
                        {trip.distanceKm ? `${trip.distanceKm} km` : 'Distance N/A'}
                        {trip.estimatedDurationSeconds
                          ? ` · ${formatDuration(trip.estimatedDurationSeconds)}`
                          : ''}
                      </span>
                    </span>
                  </div>

                  {/* Live P&L Snapshot (Authoritative Services Only) */}
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-xl border border-white/5 bg-[#0a0e18] p-2.5">
                      <p className="text-[10px] text-slate-400">Revenue</p>
                      <p className="mt-0.5 font-mono font-bold text-white">
                        {formatINR(stmt.totalRevenue)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/5 bg-[#0a0e18] p-2.5">
                      <p className="text-[10px] text-slate-400">Expenses</p>
                      <p className="mt-0.5 font-mono font-bold text-white">
                        {formatINR(stmt.totalExpenses)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/5 bg-[#0a0e18] p-2.5">
                      <p className="text-[10px] text-slate-400">Net P&amp;L</p>
                      <p
                        className={clsx(
                          'mt-0.5 font-mono font-bold',
                          stmt.status === 'PROFIT'
                            ? 'text-emerald-400'
                            : stmt.status === 'LOSS'
                              ? 'text-rose-400'
                              : 'text-[#f5c431]'
                        )}
                      >
                        {stmt.status === 'INCOMPLETE' ? 'Incomplete' : formatINR(stmt.netProfit)}
                      </p>
                    </div>
                  </div>

                  {/* Explicit Lifecycle Actions & View P&L */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      {transitions.includes('In Transit') && (
                        <button
                          type="button"
                          onClick={() => handleTransitionStatus(trip.id, 'In Transit')}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#f5c431]/40 bg-[#f5c431]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#f5c431] hover:bg-[#f5c431]/25"
                        >
                          <Play className="h-3 w-3" />
                          Start Trip
                        </button>
                      )}
                      {transitions.includes('Completed') && (
                        <button
                          type="button"
                          onClick={() => handleTransitionStatus(trip.id, 'Completed')}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Complete
                        </button>
                      )}
                      {transitions.includes('Cancelled') && (
                        <button
                          type="button"
                          onClick={() => handleTransitionStatus(trip.id, 'Cancelled')}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20"
                        >
                          <XCircle className="h-3 w-3" />
                          Cancel
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedTripId(trip.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
                    >
                      <TrendingUp className="h-3.5 w-3.5 text-[#f5c431]" />
                      View Details &amp; P&amp;L
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Create / Edit Trip Modal */}
      {showFormModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setShowFormModal(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
          />
          <form
            onSubmit={handleSaveTrip}
            className="relative z-10 flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#0e1320] text-white shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 bg-[#141b2c] px-5 py-4">
              <h2 className="text-base font-extrabold text-white">
                {editingTrip ? `Edit Trip — ${editingTrip.id}` : 'Create New Trip'}
              </h2>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {formError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-400" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Lorry * {editingTrip && <span className="font-normal text-slate-500">(locked)</span>}
                  </label>
                  <select
                    required
                    disabled={!!editingTrip}
                    value={formLorryId}
                    onChange={(e) => handleLorryChange(e.target.value)}
                    className={clsx(
                      inputCls,
                      editingTrip && 'cursor-not-allowed opacity-60'
                    )}
                  >
                    <option value="">Select lorry</option>
                    {lorries.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.registrationNumber} — {l.model}
                      </option>
                    ))}
                  </select>
                  {editingTrip && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Lorry cannot be changed after trip creation to preserve linked records.
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-300">
                    <Bookmark className="h-3.5 w-3.5 text-[#f5c431]" />
                    Saved Route (Optional Prefill)
                  </label>
                  <select
                    value={formSavedRouteId}
                    onChange={(e) => handleSelectSavedRoute(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Manual route entry</option>
                    {savedRoutesForFormLorry.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.startLocation.shortName} → {r.destination.shortName} ({r.distanceKm} km)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Pickup Location *</label>
                  <input
                    type="text"
                    required
                    value={formPickup}
                    onChange={(e) => setFormPickup(e.target.value)}
                    placeholder="e.g. Hyderabad"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Destination *</label>
                  <input
                    type="text"
                    required
                    value={formDestination}
                    onChange={(e) => setFormDestination(e.target.value)}
                    placeholder="e.g. Vijayawada"
                    className={inputCls}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Intermediate Stops (comma-separated, optional)
                  </label>
                  <input
                    type="text"
                    value={formStopsText}
                    onChange={(e) => setFormStopsText(e.target.value)}
                    placeholder="e.g. Suryapet, Kodad"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Driver Name</label>
                  <input
                    type="text"
                    value={formDriverName}
                    onChange={(e) => setFormDriverName(e.target.value)}
                    placeholder="Assigned driver"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Driver Mobile</label>
                  <input
                    type="tel"
                    value={formDriverMobile}
                    onChange={(e) => setFormDriverMobile(e.target.value)}
                    placeholder="10-digit mobile"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Customer Name</label>
                  <input
                    type="text"
                    value={formCustomer}
                    onChange={(e) => setFormCustomer(e.target.value)}
                    placeholder="e.g. Deccan Logistics"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Goods Type</label>
                  <input
                    type="text"
                    value={formGoods}
                    onChange={(e) => setFormGoods(e.target.value)}
                    placeholder="e.g. Packaged FMCG / Steel"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={formStartDate}
                    onChange={(e) => setFormStartDate(e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Expected Completion</label>
                  <input
                    type="date"
                    value={formCompletionDate}
                    onChange={(e) => setFormCompletionDate(e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Route Distance (km)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={formDistanceKm}
                    onChange={(e) => setFormDistanceKm(e.target.value)}
                    placeholder="Optional or from Saved Route"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Notes</label>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Dispatch remarks"
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-white/10 bg-[#141b2c] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="min-h-[42px] rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] rounded-xl border border-white/15 bg-[#17181C] px-4 py-2 text-xs font-semibold text-white hover:border-[#FACC15]"
              >
                {editingTrip ? 'Save Only' : 'Save Only'}
              </button>
              <button
                type="button"
                onClick={handleSaveAndSendTrip}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#f5c431] px-5 py-2 text-xs font-extrabold text-[#0b101d] hover:bg-[#ffd24d]"
              >
                <Send className="h-3.5 w-3.5" />
                Save &amp; Send to Driver
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Archive Confirmation Modal */}
      {tripToArchive && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Archive trip ${tripToArchive.id}`}
        >
          <div
            onClick={() => setTripToArchive(null)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
          />
          <div className="relative z-10 w-full max-w-md rounded-t-3xl border border-white/10 bg-[#0e1320] p-5 text-white shadow-2xl sm:rounded-3xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-300">
                <Archive className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-extrabold text-white">Archive Trip?</h2>
                <p className="mt-1 text-xs text-slate-300">
                  <span className="font-mono font-bold text-blue-300">{tripToArchive.id}</span> ·{' '}
                  {tripToArchive.startLocation} → {tripToArchive.destination}
                </p>
                <p className="mt-1.5 text-xs text-slate-400">
                  This hides the trip from active trip lists while preserving all linked fuel, maintenance, and invoice records for historical financial reporting.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setTripToArchive(null)}
                className="min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmArchiveTrip}
                className="min-h-[44px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-500"
              >
                Confirm Archive
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Trip Detail & Live P&L Modal */}
      {selectedTrip && selectedTripStatement && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setSelectedTripId(null)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
          />
          <div className="relative z-10 flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#0e1320] text-white shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#141b2c] px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-blue-300">{selectedTrip.id}</span>
                  <span className={clsx('rounded-full border px-2 py-0.5 text-[10px] font-bold', STATUS_BADGE[selectedTrip.status])}>
                    {selectedTrip.status}
                  </span>
                </div>
                <h2 className="mt-0.5 text-base font-extrabold text-white truncate">
                  {selectedTrip.startLocation} → {selectedTrip.destination}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTripId(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Incomplete Warning */}
              {selectedTripStatement.missingDataNotes.length > 0 && (
                <div className="rounded-xl border border-[#f5c431]/30 bg-[#f5c431]/10 p-3.5 text-xs text-amber-100 space-y-1">
                  <p className="flex items-center gap-1.5 font-bold text-[#f5c431]">
                    <AlertTriangle className="h-4 w-4" />
                    Incomplete P&amp;L Statement (missing values are never invented)
                  </p>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {selectedTripStatement.missingDataNotes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Authoritative Financial Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-[#141b2c] p-3.5">
                  <p className="text-[10px] uppercase text-slate-400">Revenue Earned</p>
                  <p className="mt-1 font-mono text-lg font-extrabold text-white">
                    {formatINR(selectedTripStatement.totalRevenue)}
                  </p>
                  <p className="text-[11px] text-emerald-300">
                    Cash Received: {formatINR(selectedTripStatement.customerReceived)}
                  </p>
                  <p className="text-[11px] text-[#f5c431]">
                    Outstanding: {formatINR(selectedTripStatement.customerPending)}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#141b2c] p-3.5">
                  <p className="text-[10px] uppercase text-slate-400">Expenses Incurred</p>
                  <p className="mt-1 font-mono text-lg font-extrabold text-white">
                    {formatINR(selectedTripStatement.totalExpenses)}
                  </p>
                  <p className="text-[11px] text-emerald-300">
                    Paid: {formatINR(selectedTripStatement.expensesPaid)}
                  </p>
                  <p className="text-[11px] text-rose-300">
                    Outstanding: {formatINR(selectedTripStatement.expensesPending)}
                  </p>
                </div>

                <div className="col-span-2 rounded-xl border border-white/10 bg-[#141b2c] p-3.5 sm:col-span-1">
                  <p className="text-[10px] uppercase text-slate-400">Net Trip P&amp;L</p>
                  <div className="mt-1 flex items-center gap-1.5">
                    {selectedTripStatement.status === 'PROFIT' && (
                      <TrendingUp className="h-5 w-5 text-emerald-400" />
                    )}
                    {selectedTripStatement.status === 'LOSS' && (
                      <TrendingDown className="h-5 w-5 text-rose-400" />
                    )}
                    <p
                      className={clsx(
                        'font-mono text-lg font-extrabold',
                        selectedTripStatement.status === 'PROFIT'
                          ? 'text-emerald-400'
                          : selectedTripStatement.status === 'LOSS'
                            ? 'text-rose-400'
                            : 'text-[#f5c431]'
                      )}
                    >
                      {selectedTripStatement.status === 'INCOMPLETE'
                        ? 'Incomplete'
                        : formatINR(selectedTripStatement.netProfit)}
                    </p>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {selectedTripStatement.profitMarginPct !== null
                      ? `Margin: ${selectedTripStatement.profitMarginPct}%`
                      : 'Awaiting invoice revenue'}
                  </p>
                </div>
              </div>

              {/* Category Expense Breakdown */}
              <div className="rounded-xl border border-white/10 bg-[#111624] p-4 space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                  Trip Expense Breakdown (Fuel &amp; Maintenance — Estimates Excluded)
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  {[
                    { label: 'Diesel (Actual)', val: selectedTripStatement.categoryTotals.diesel },
                    { label: 'Repairs', val: selectedTripStatement.categoryTotals.repairs },
                    { label: 'Service & Parts', val: selectedTripStatement.categoryTotals.serviceAndParts },
                    { label: 'Driver Payments', val: selectedTripStatement.categoryTotals.driverPayments },
                    { label: 'Load & Handling', val: selectedTripStatement.categoryTotals.loadingUnloading },
                    { label: 'Tolls & Parking', val: selectedTripStatement.categoryTotals.tollsAndParking },
                    { label: 'Other Expenses', val: selectedTripStatement.categoryTotals.otherExpenses },
                  ].map((c) => (
                    <div key={c.label} className="rounded-lg border border-white/5 bg-[#0a0e18] p-2.5">
                      <p className="text-[10px] text-slate-400">{c.label}</p>
                      <p className="mt-0.5 font-mono font-bold text-white">{formatINR(c.val)}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Trip Metadata Summary */}
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-white/10 bg-[#111624] p-4 text-xs text-slate-300 sm:grid-cols-2">
                <p className="flex items-center gap-1.5">
                  <Package className="h-3.5 w-3.5 text-[#f5c431]" />
                  Goods: <strong className="text-white">{selectedTrip.goodsType || 'Not specified'}</strong>
                </p>
                <p className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-blue-400" />
                  Dates:{' '}
                  <strong className="text-white">
                    {selectedTrip.startDate} → {selectedTrip.completionDate}
                  </strong>
                </p>
                {selectedTrip.customerName && (
                  <p>
                    Customer: <strong className="text-white">{selectedTrip.customerName}</strong>
                  </p>
                )}
                {selectedTrip.notes && (
                  <p className="sm:col-span-2 text-slate-400">Notes: {selectedTrip.notes}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Save & Send Trip Design to Driver Modal */}
      {pendingSendTrip && (
        <SendToDriverModal
          isOpen={true}
          onClose={() => setPendingSendTrip(null)}
          lorry={pendingSendTrip.lorry}
          assignmentType="TRIP_DESIGN"
          summary={{
            title: `${pendingSendTrip.trip.startLocation} → ${pendingSendTrip.trip.destination}`,
            pickup: pendingSendTrip.trip.startLocation,
            intermediateStops: pendingSendTrip.trip.intermediateStops ?? [],
            destination: pendingSendTrip.trip.destination,
            distanceKm: pendingSendTrip.trip.distanceKm,
            durationSeconds: pendingSendTrip.trip.estimatedDurationSeconds,
            customerName: pendingSendTrip.trip.customerName,
            goodsType: pendingSendTrip.trip.goodsType,
            startDate: pendingSendTrip.trip.startDate,
            completionDate: pendingSendTrip.trip.completionDate,
            notes: pendingSendTrip.trip.notes,
          }}
          onConfirmSend={handleConfirmSendTripToDriver}
        />
      )}
    </div>
  );
};
