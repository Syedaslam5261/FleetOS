import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Clock,
  Droplets,
  FileImage,
  Fuel,
  IndianRupee,
  Receipt,
  Route,
  ScanLine,
  ShieldCheck,
  X,
  ZoomIn,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import {
  FleetTripRecord,
  FuelReceiptRecord,
  ReceiptPaymentMethod,
} from '../../types/fuelReceipt';
import { FuelReceiptService } from '../../services/fuelReceiptService';
import { TripService } from '../../services/tripService';

interface FuelReceiptsSectionProps {
  lorry: Lorry;
  onOpenScanner: () => void;
}

type HistoryTab = 'trip' | 'weekly' | 'monthly' | 'yearly';
type PaymentFilter = 'ALL' | 'UNPAID' | 'PAID';

interface GroupStats {
  count: number;
  litres: number;
  total: number;
  paid: number;
  unpaid: number;
}

interface HistoryGroup {
  key: string;
  title: string;
  subtitle: string;
  shortLabel: string;
  tripId?: string;
  pickup?: string;
  destination?: string;
  tripDate?: string;
  receipts: FuelReceiptRecord[];
  stats: GroupStats;
}

const PAYMENT_METHODS: ReceiptPaymentMethod[] = [
  'Cash',
  'UPI',
  'Card',
  'Bank Transfer',
  'Other',
];

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatINR2(val: number): string {
  return (
    '₹' +
    Number(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function formatCompactINR(val: number): string {
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(1)}k`;
  return `₹${Math.round(val)}`;
}

function parseIsoDateParts(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return { y, m, d };
}

function formatIsoDisplay(iso?: string): string {
  if (!iso) return '—';
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const dd = String(parts.d).padStart(2, '0');
  const mon = SHORT_MONTHS[parts.m - 1] ?? '';
  return `${dd} ${mon} ${parts.y}`;
}

/**
 * Pure UTC-safe Monday–Sunday calendar week bucket calculation.
 * Never shifts dates across timezones.
 */
function getMondaySundayWeekBucket(isoDate: string): {
  key: string;
  title: string;
  shortLabel: string;
} {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    return { key: '0000-00-00', title: 'Unknown Week', shortLabel: 'Unknown' };
  }
  const utc = new Date(Date.UTC(parts.y, parts.m - 1, parts.d));
  const day = utc.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;

  const mon = new Date(Date.UTC(parts.y, parts.m - 1, parts.d + diffToMon));
  const sun = new Date(Date.UTC(mon.getUTCFullYear(), mon.getUTCMonth(), mon.getUTCDate() + 6));

  const pad = (n: number) => String(n).padStart(2, '0');
  const key = `${mon.getUTCFullYear()}-${pad(mon.getUTCMonth() + 1)}-${pad(mon.getUTCDate())}`;
  const startLabel = `${pad(mon.getUTCDate())} ${SHORT_MONTHS[mon.getUTCMonth()]}`;
  const endLabel = `${pad(sun.getUTCDate())} ${SHORT_MONTHS[sun.getUTCMonth()]}`;
  const title =
    mon.getUTCFullYear() === sun.getUTCFullYear()
      ? `${startLabel} – ${endLabel} ${sun.getUTCFullYear()}`
      : `${startLabel} ${mon.getUTCFullYear()} – ${endLabel} ${sun.getUTCFullYear()}`;

  return { key, title, shortLabel: startLabel };
}

function getMonthBucket(isoDate: string): {
  key: string;
  title: string;
  shortLabel: string;
} {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    return { key: '0000-00', title: 'Unknown Month', shortLabel: 'Unknown' };
  }
  const mm = String(parts.m).padStart(2, '0');
  const key = `${parts.y}-${mm}`;
  const title = `${FULL_MONTHS[parts.m - 1] ?? ''} ${parts.y}`;
  const shortLabel = `${SHORT_MONTHS[parts.m - 1] ?? ''} ${String(parts.y).slice(-2)}`;
  return { key, title, shortLabel };
}

function sumStats(list: FuelReceiptRecord[]): GroupStats {
  let litres = 0;
  let total = 0;
  let paid = 0;
  let unpaid = 0;
  for (const r of list) {
    litres += r.dieselLitres;
    total += r.totalAmount;
    if (r.paymentStatus === 'PAID') paid += r.totalAmount;
    else unpaid += r.totalAmount;
  }
  return { count: list.length, litres, total, paid, unpaid };
}

function buildGroupsForTab(
  tab: HistoryTab,
  list: FuelReceiptRecord[],
  tripMap: Map<string, FleetTripRecord>
): HistoryGroup[] {
  const map = new Map<
    string,
    {
      key: string;
      title: string;
      subtitle: string;
      shortLabel: string;
      tripId?: string;
      pickup?: string;
      destination?: string;
      tripDate?: string;
      sortDate: string;
      receipts: FuelReceiptRecord[];
    }
  >();

  for (const r of list) {
    let key: string;
    let title: string;
    let subtitle: string;
    let shortLabel: string;
    let tripId: string | undefined;
    let pickup: string | undefined;
    let destination: string | undefined;
    let tripDate: string | undefined;

    if (tab === 'trip') {
      if (r.tripId) {
        const trip = tripMap.get(r.tripId);
        key = r.tripId;
        tripId = r.tripId;
        pickup = trip?.startLocation;
        destination = trip?.destination;
        tripDate = trip?.startDate;
        title =
          trip?.startLocation && trip?.destination
            ? `${trip.startLocation} → ${trip.destination}`
            : `Trip ${r.tripId}`;
        subtitle = trip?.startDate
          ? `${r.tripId} · ${formatIsoDisplay(trip.startDate)}`
          : r.tripId;
        shortLabel = r.tripId;
      } else {
        key = 'UNASSIGNED';
        title = 'Unassigned Fuel Purchases';
        subtitle = 'No trip linked';
        shortLabel = 'Unassigned';
      }
    } else if (tab === 'weekly') {
      const b = getMondaySundayWeekBucket(r.receiptDate);
      key = b.key;
      title = b.title;
      subtitle = 'Mon – Sun weekly summary';
      shortLabel = b.shortLabel;
    } else if (tab === 'monthly') {
      const b = getMonthBucket(r.receiptDate);
      key = b.key;
      title = b.title;
      subtitle = 'Monthly summary';
      shortLabel = b.shortLabel;
    } else {
      const parts = parseIsoDateParts(r.receiptDate);
      const yr = parts ? String(parts.y) : 'Unknown';
      key = yr;
      title = yr === 'Unknown' ? 'Unknown Year' : `Year ${yr}`;
      subtitle = 'Annual summary';
      shortLabel = yr;
    }

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        title,
        subtitle,
        shortLabel,
        tripId,
        pickup,
        destination,
        tripDate,
        sortDate: tripDate || r.receiptDate || '',
        receipts: [r],
      });
    } else {
      existing.receipts.push(r);
      if ((r.receiptDate || '') > existing.sortDate && !existing.tripDate) {
        existing.sortDate = r.receiptDate;
      }
    }
  }

  const groups: HistoryGroup[] = Array.from(map.values()).map((g) => ({
    key: g.key,
    title: g.title,
    subtitle: g.subtitle,
    shortLabel: g.shortLabel,
    tripId: g.tripId,
    pickup: g.pickup,
    destination: g.destination,
    tripDate: g.tripDate,
    receipts: g.receipts,
    stats: sumStats(g.receipts),
  }));

  if (tab === 'trip') {
    groups.sort((a, b) => {
      if (a.key === 'UNASSIGNED') return 1;
      if (b.key === 'UNASSIGNED') return -1;
      const aDate = a.tripDate || a.receipts[0]?.receiptDate || '';
      const bDate = b.tripDate || b.receipts[0]?.receiptDate || '';
      return bDate.localeCompare(aDate) || a.key.localeCompare(b.key);
    });
  } else {
    groups.sort((a, b) => b.key.localeCompare(a.key));
  }

  return groups;
}

export const FuelReceiptsSection: React.FC<FuelReceiptsSectionProps> = ({
  lorry,
  onOpenScanner,
}) => {
  // Strictly isolated to the selected lorry
  const [receipts, setReceipts] = useState<FuelReceiptRecord[]>(() =>
    FuelReceiptService.getByLorryId(lorry.id)
  );
  const [trips, setTrips] = useState<FleetTripRecord[]>(() =>
    TripService.getByLorryId(lorry.id)
  );

  const [activeTab, setActiveTab] = useState<HistoryTab>('trip');
  const [payFilter, setPayFilter] = useState<PaymentFilter>('ALL');
  const [selectedKeys, setSelectedKeys] = useState<Record<HistoryTab, string | null>>({
    trip: null,
    weekly: null,
    monthly: null,
    yearly: null,
  });

  // Receipt Details Modal + Safe Mark Paid state
  const [modalReceiptId, setModalReceiptId] = useState<string | null>(null);
  const [showMarkPaidForm, setShowMarkPaidForm] = useState(false);
  const [payDate, setPayDate] = useState(todayIso());
  const [payMethod, setPayMethod] = useState<ReceiptPaymentMethod>('UPI');
  const [payError, setPayError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setReceipts(FuelReceiptService.getByLorryId(lorry.id));
    setTrips(TripService.getByLorryId(lorry.id));
    setSelectedKeys({ trip: null, weekly: null, monthly: null, yearly: null });
    setModalReceiptId(null);
    setShowMarkPaidForm(false);

    const unsubReceipts = FuelReceiptService.subscribe(() => {
      setReceipts(FuelReceiptService.getByLorryId(lorry.id));
    });
    const unsubTrips = TripService.subscribe(() => {
      setTrips(TripService.getByLorryId(lorry.id));
    });
    return () => {
      unsubReceipts();
      unsubTrips();
    };
  }, [lorry.id]);

  // Close modal on Escape
  useEffect(() => {
    if (!modalReceiptId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalReceiptId(null);
        setShowMarkPaidForm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalReceiptId]);

  const tripMap = useMemo(() => {
    const m = new Map<string, FleetTripRecord>();
    for (const t of trips) m.set(t.id, t);
    return m;
  }, [trips]);

  // Vehicle-level KPIs: ALWAYS based on ALL receipts of the selected truck,
  // independent of active tab or payment filter.
  const overallStats = useMemo(() => sumStats(receipts), [receipts]);

  // Filtered receipts for groups, chart, and detail list
  const filteredReceipts = useMemo(() => {
    if (payFilter === 'ALL') return receipts;
    return receipts.filter((r) => r.paymentStatus === payFilter);
  }, [receipts, payFilter]);

  const groups = useMemo(
    () => buildGroupsForTab(activeTab, filteredReceipts, tripMap),
    [activeTab, filteredReceipts, tripMap]
  );

  // Resolve active group key cleanly without stale keys
  const activeKey = useMemo(() => {
    const saved = selectedKeys[activeTab];
    if (saved && groups.some((g) => g.key === saved)) return saved;
    return groups.length > 0 ? groups[0].key : null;
  }, [selectedKeys, activeTab, groups]);

  const activeGroup = useMemo(
    () => (activeKey ? groups.find((g) => g.key === activeKey) ?? null : null),
    [groups, activeKey]
  );

  // Yearly monthly breakdown (calculated dynamically from the filtered receipts of that year)
  const yearlyMonthlyBreakdown = useMemo(() => {
    if (activeTab !== 'yearly' || !activeGroup) return [];
    const monthly = buildGroupsForTab('monthly', activeGroup.receipts, tripMap);
    return monthly;
  }, [activeTab, activeGroup, tripMap]);

  // Trend chart items (up to 6 most recent periods, ordered oldest -> newest left-to-right)
  const chartItems = useMemo(() => {
    if (activeTab === 'trip' || groups.length === 0) return [];
    return groups.slice(0, 6).reverse();
  }, [activeTab, groups]);

  const maxChartTotal = useMemo(
    () => Math.max(...chartItems.map((i) => i.stats.total), 1),
    [chartItems]
  );

  // Active modal receipt (always live from current lorry's receipts)
  const modalReceipt = useMemo(
    () => (modalReceiptId ? receipts.find((r) => r.id === modalReceiptId) ?? null : null),
    [modalReceiptId, receipts]
  );

  const openReceiptModal = (rec: FuelReceiptRecord, openPayForm = false) => {
    setModalReceiptId(rec.id);
    setShowMarkPaidForm(openPayForm && rec.paymentStatus === 'UNPAID');
    setPayDate(todayIso());
    setPayMethod('UPI');
    setPayError(null);
  };

  const handleConfirmMarkPaid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalReceipt) return;
    try {
      const updated = FuelReceiptService.markAsPaid(modalReceipt.id, payDate, payMethod);
      setShowMarkPaidForm(false);
      setPayError(null);
      setNotice(
        `Receipt ${updated.receiptNumber} marked as PAID (${updated.paymentMethod} on ${formatIsoDisplay(updated.paymentDate)}).`
      );
      window.setTimeout(() => setNotice(null), 4500);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Unable to update payment status.');
    }
  };

  const handleSelectGroup = (key: string) => {
    setSelectedKeys((prev) => ({ ...prev, [activeTab]: key }));
  };

  const listTitleMap: Record<HistoryTab, string> = {
    trip: 'Trips',
    weekly: 'Weeks',
    monthly: 'Months',
    yearly: 'Years',
  };

  const kickerMap: Record<HistoryTab, string> = {
    trip: 'Selected Trip',
    weekly: 'Selected Week',
    monthly: 'Selected Month',
    yearly: 'Selected Year',
  };

  const chartTitleMap: Record<Exclude<HistoryTab, 'trip'>, string> = {
    weekly: 'Weekly Fuel Expense Trend',
    monthly: 'Monthly Fuel Expense Trend',
    yearly: 'Yearly Fuel Expense Comparison',
  };

  const formatTripRouteLine = (rec: FuelReceiptRecord): string => {
    if (!rec.tripId) return 'Unassigned Fuel Purchase';
    const trip = tripMap.get(rec.tripId);
    if (trip?.startLocation && trip?.destination) {
      return `${rec.tripId} · ${trip.startLocation} → ${trip.destination}`;
    }
    return rec.tripId;
  };

  return (
    <div className="fleetos-calc-body -mx-1 sm:mx-0 rounded-[16px] bg-[#0E0E11] text-[#E4E1E6] border border-[#353438] p-4 sm:p-6 space-y-5 overflow-x-clip">
      {/* Contextual Top Header */}
      <div className="flex flex-col gap-3 border-b border-[#353438] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#F5B800] text-[#1B1B1E]">
            <Fuel className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C8C5CA]">
              Diesel Management / Fuel History
            </p>
            <h1 className="fleetos-calc-headline text-lg sm:text-xl font-bold text-[#E4E1E6] truncate">
              Fuel History
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Selected Truck Identification Pill */}
          <div className="inline-flex items-center gap-2 rounded-full bg-[#1B1B1E] border border-[#353438] px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-[#F5B800]" aria-hidden="true" />
            <span className="fleetos-calc-mono text-xs font-bold text-[#F5B800] tabular-nums">
              {lorry.registrationNumber}
            </span>
            {lorry.model && (
              <span className="hidden md:inline text-xs text-[#C8C5CA]">
                · {lorry.model}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[10px] bg-[#F5B800] px-3.5 py-2 text-xs font-semibold text-[#1B1B1E] hover:bg-[#e0a800] transition-colors"
          >
            <ScanLine className="h-4 w-4" />
            <span>Scan Receipt</span>
          </button>
        </div>
      </div>

      {/* Confirmation Notice */}
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[#14532D] bg-[#14532D]/40 px-4 py-3 text-xs font-medium text-[#86EFAC]">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span className="truncate">{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[#86EFAC]/80 hover:text-[#86EFAC]"
            aria-label="Dismiss notice"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Vehicle Subtitle + Scope Indicator */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-sm text-[#C8C5CA]">
          View fuel consumption and expenses for{' '}
          <span className="font-semibold text-[#E4E1E6]">
            {lorry.registrationNumber}
            {lorry.model ? ` · ${lorry.model}` : ''}
          </span>
          .
        </p>
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#C8C5CA]">
          <ShieldCheck className="h-4 w-4 text-[#F5B800] shrink-0" />
          <span>This truck&apos;s records only</span>
        </div>
      </div>

      {/* 4 Compact KPI Summary Cards (Always full selected-truck totals) */}
      <section
        aria-label="Vehicle Fuel Summary"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        <div className="rounded-[16px] bg-[#131316] border border-[#353438] p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#C8C5CA]">Total Diesel</span>
            <Droplets className="h-4 w-4 text-[#C8C5CA] shrink-0" />
          </div>
          <span className="fleetos-calc-mono text-lg sm:text-[22px] font-bold text-[#E4E1E6] tabular-nums">
            {overallStats.litres.toFixed(2)} L
          </span>
        </div>

        <div className="rounded-[16px] bg-[#131316] border border-[#353438] p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#C8C5CA]">Total Expense</span>
            <IndianRupee className="h-4 w-4 text-[#F5B800] shrink-0" />
          </div>
          <span className="fleetos-calc-mono text-lg sm:text-[22px] font-bold text-[#F5B800] tabular-nums">
            {formatINR2(overallStats.total)}
          </span>
        </div>

        <div className="rounded-[16px] bg-[#131316] border border-[#353438] p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#C8C5CA]">Paid Amount</span>
            <CheckCircle2 className="h-4 w-4 text-[#86EFAC] shrink-0" />
          </div>
          <span className="fleetos-calc-mono text-lg sm:text-[22px] font-bold text-[#86EFAC] tabular-nums">
            {formatINR2(overallStats.paid)}
          </span>
        </div>

        <div className="rounded-[16px] bg-[#131316] border border-[#353438] p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#C8C5CA]">Unpaid Amount</span>
            <Clock className="h-4 w-4 text-[#FDE68A] shrink-0" />
          </div>
          <span className="fleetos-calc-mono text-lg sm:text-[22px] font-bold text-[#FDE68A] tabular-nums">
            {formatINR2(overallStats.unpaid)}
          </span>
        </div>
      </section>

      {/* Navigation Tabs + Quick Payment Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <nav
          aria-label="Fuel History Views"
          className="flex-1 rounded-[16px] bg-[#131316] border border-[#353438] p-1.5"
        >
          <div role="tablist" aria-label="History grouping" className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(
              [
                { id: 'trip', label: 'Trip-wise', Icon: Route },
                { id: 'weekly', label: 'Weekly', Icon: CalendarRange },
                { id: 'monthly', label: 'Monthly', Icon: CalendarDays },
                { id: 'yearly', label: 'Yearly', Icon: Calendar },
              ] as const
            ).map(({ id, label, Icon }) => {
              const isAct = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={isAct}
                  onClick={() => setActiveTab(id)}
                  className={clsx(
                    'flex min-h-[40px] items-center justify-center gap-1.5 rounded-[12px] px-3 py-2 text-sm font-semibold transition-colors',
                    isAct
                      ? 'bg-[#F5B800] text-[#1B1B1E]'
                      : 'text-[#C8C5CA] hover:bg-[#1B1B1E] hover:text-[#E4E1E6]'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* 1-tap Payment Filter */}
        <div
          role="group"
          aria-label="Payment status filter"
          className="inline-flex items-center gap-1 rounded-[16px] bg-[#131316] border border-[#353438] p-1.5 self-start lg:self-auto"
        >
          {(
            [
              { id: 'ALL', label: 'All' },
              { id: 'UNPAID', label: 'Unpaid Only' },
              { id: 'PAID', label: 'Paid' },
            ] as const
          ).map(({ id, label }) => {
            const isAct = payFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setPayFilter(id)}
                className={clsx(
                  'min-h-[38px] rounded-[12px] px-3 py-1.5 text-xs font-semibold transition-colors',
                  isAct
                    ? 'bg-[#1B1B1E] text-[#E4E1E6] border border-[#353438]'
                    : 'text-[#C8C5CA] hover:text-[#E4E1E6]'
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Restrained Trend Chart (Weekly / Monthly / Yearly only — hidden on Trip-wise) */}
      {activeTab !== 'trip' && chartItems.length > 0 && (
        <section
          aria-label="Fuel Expense Trend"
          className="rounded-[16px] bg-[#131316] border border-[#353438] p-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="fleetos-calc-headline text-base font-semibold text-[#E4E1E6]">
              {chartTitleMap[activeTab]}
            </h2>
            <span className="text-[11px] font-semibold text-[#C8C5CA]">
              Tap any bar to inspect
            </span>
          </div>

          <div
            className="grid gap-2 sm:gap-3 items-end pt-2"
            style={{
              gridTemplateColumns: `repeat(${chartItems.length}, minmax(0, 1fr))`,
            }}
          >
            {chartItems.map((item) => {
              const pct = Math.max(14, Math.round((item.stats.total / maxChartTotal) * 100));
              const isAct = item.key === activeKey;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSelectGroup(item.key)}
                  className="group flex flex-col items-center gap-1.5 text-center focus:outline-none min-w-0"
                >
                  <span
                    className={clsx(
                      'fleetos-calc-mono text-[11px] sm:text-xs tabular-nums truncate max-w-full',
                      isAct ? 'text-[#F5B800] font-bold' : 'text-[#C8C5CA]'
                    )}
                  >
                    {formatCompactINR(item.stats.total)}
                  </span>
                  <div
                    className={clsx(
                      'w-full max-w-[56px] h-20 rounded-[10px] bg-[#1B1B1E] border flex items-end p-1 transition-colors',
                      isAct
                        ? 'border-[#F5B800]'
                        : 'border-[#353438] group-hover:border-[#9C8F78]'
                    )}
                  >
                    <div
                      className={clsx(
                        'w-full rounded-[4px] transition-all',
                        isAct
                          ? 'bg-[#F5B800]'
                          : 'bg-[#F5B800]/45 group-hover:bg-[#F5B800]/75'
                      )}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span
                    className={clsx(
                      'text-[11px] font-semibold truncate max-w-full',
                      isAct ? 'text-[#E4E1E6]' : 'text-[#C8C5CA]'
                    )}
                  >
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* MASTER-DETAIL WORKSPACE */}
      <section
        aria-label="Fuel History Explorer"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
      >
        {/* LEFT PANEL: Group List */}
        <div className="lg:col-span-5 rounded-[16px] bg-[#131316] border border-[#353438] overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[#353438] bg-[#1B1B1E] flex items-center justify-between gap-2">
            <h2 className="fleetos-calc-headline text-base font-semibold text-[#E4E1E6]">
              {listTitleMap[activeTab]}
            </h2>
            <span className="text-[11px] font-semibold text-[#F5B800] tabular-nums">
              {groups.length} {groups.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {groups.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-sm font-medium text-[#E4E1E6]">
                {receipts.length === 0
                  ? `No fuel receipts for ${lorry.registrationNumber}`
                  : 'No matching fuel records'}
              </p>
              <p className="text-xs text-[#C8C5CA]">
                {receipts.length === 0
                  ? 'Scan a diesel receipt for this truck to see Trip-wise, Weekly, Monthly, and Yearly history.'
                  : 'Try switching the payment filter to All to view all saved fuel receipts.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#353438]">
              {groups.map((g) => {
                const isSelected = g.key === activeKey;
                return (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => handleSelectGroup(g.key)}
                    className={clsx(
                      'w-full text-left p-4 flex flex-col gap-1.5 transition-colors',
                      isSelected
                        ? 'bg-[#1B1B1E] border-l-2 border-l-[#F5B800]'
                        : 'hover:bg-[#1B1B1E]/60'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={clsx(
                          'text-sm font-semibold min-w-0 break-words',
                          isSelected ? 'text-[#F5B800]' : 'text-[#E4E1E6]'
                        )}
                      >
                        {g.title}
                      </span>
                      <span className="fleetos-calc-mono text-sm font-bold text-[#F5B800] tabular-nums shrink-0">
                        {formatINR2(g.stats.total)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-[#C8C5CA]">
                      <span className="fleetos-calc-mono tabular-nums truncate">
                        {g.subtitle}
                      </span>
                      <span className="fleetos-calc-mono tabular-nums shrink-0">
                        {g.stats.litres.toFixed(2)} L · {g.stats.count}{' '}
                        {g.stats.count === 1 ? 'bill' : 'bills'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-0.5 gap-2">
                      {g.stats.unpaid > 0 ? (
                        <span className="inline-flex items-center rounded-full bg-[#78350F] px-2.5 py-0.5 text-[11px] font-semibold text-[#FDE68A] tabular-nums">
                          Unpaid {formatINR2(g.stats.unpaid)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-[#14532D] px-2.5 py-0.5 text-[11px] font-semibold text-[#86EFAC]">
                          All Paid
                        </span>
                      )}
                      <span
                        className={clsx(
                          'text-[11px] font-semibold',
                          isSelected ? 'text-[#F5B800]' : 'text-[#C8C5CA]'
                        )}
                      >
                        {isSelected ? 'Viewing →' : 'View →'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT PANEL: Selected Group Summary + Individual Receipts */}
        <div className="lg:col-span-7 rounded-[16px] bg-[#131316] border border-[#353438] overflow-hidden lg:sticky lg:top-6">
          {/* Selected Group Header */}
          <div className="p-4 border-b border-[#353438] bg-[#1B1B1E] flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div className="min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F5B800]">
                  {kickerMap[activeTab]}
                </span>
                <h2 className="fleetos-calc-headline text-lg font-bold text-[#E4E1E6] truncate">
                  {activeGroup ? activeGroup.title : 'No records'}
                </h2>
              </div>
              <span className="fleetos-calc-mono text-xs text-[#C8C5CA] tabular-nums shrink-0">
                {activeGroup ? activeGroup.subtitle : '—'}
              </span>
            </div>

            {/* 4 Mini Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-[10px] bg-[#131316] border border-[#353438] px-3 py-2 flex flex-col">
                <span className="text-[11px] font-semibold text-[#C8C5CA]">Diesel</span>
                <span className="fleetos-calc-mono text-sm font-bold text-[#E4E1E6] tabular-nums">
                  {activeGroup ? `${activeGroup.stats.litres.toFixed(2)} L` : '0.00 L'}
                </span>
              </div>
              <div className="rounded-[10px] bg-[#131316] border border-[#353438] px-3 py-2 flex flex-col">
                <span className="text-[11px] font-semibold text-[#C8C5CA]">Total</span>
                <span className="fleetos-calc-mono text-sm font-bold text-[#F5B800] tabular-nums">
                  {activeGroup ? formatINR2(activeGroup.stats.total) : '₹0.00'}
                </span>
              </div>
              <div className="rounded-[10px] bg-[#131316] border border-[#353438] px-3 py-2 flex flex-col">
                <span className="text-[11px] font-semibold text-[#C8C5CA]">Paid</span>
                <span className="fleetos-calc-mono text-sm font-bold text-[#86EFAC] tabular-nums">
                  {activeGroup ? formatINR2(activeGroup.stats.paid) : '₹0.00'}
                </span>
              </div>
              <div className="rounded-[10px] bg-[#131316] border border-[#353438] px-3 py-2 flex flex-col">
                <span className="text-[11px] font-semibold text-[#C8C5CA]">Unpaid</span>
                <span className="fleetos-calc-mono text-sm font-bold text-[#FDE68A] tabular-nums">
                  {activeGroup ? formatINR2(activeGroup.stats.unpaid) : '₹0.00'}
                </span>
              </div>
            </div>
          </div>

          {/* Monthly Breakdown (Shown only in Yearly view) */}
          {activeTab === 'yearly' && yearlyMonthlyBreakdown.length > 0 && (
            <div className="p-4 border-b border-[#353438] flex flex-col gap-2.5">
              <span className="text-xs font-semibold text-[#C8C5CA]">Monthly Breakdown</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {yearlyMonthlyBreakdown.map((m) => (
                  <div
                    key={m.key}
                    className="rounded-[10px] bg-[#1B1B1E] border border-[#353438] px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-semibold text-[#E4E1E6] truncate">
                        {m.title}
                      </span>
                      <span className="fleetos-calc-mono text-[11px] text-[#C8C5CA] tabular-nums">
                        {m.stats.count} {m.stats.count === 1 ? 'bill' : 'bills'} ·{' '}
                        {m.stats.litres.toFixed(2)} L
                      </span>
                    </div>
                    <span className="fleetos-calc-mono text-xs font-bold text-[#F5B800] tabular-nums shrink-0">
                      {formatINR2(m.stats.total)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Individual Fuel Receipts Header */}
          <div className="px-4 py-3 border-b border-[#353438] flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#E4E1E6]">Fuel Receipts</span>
            <span className="text-[11px] font-semibold text-[#C8C5CA] tabular-nums">
              {activeGroup ? activeGroup.receipts.length : 0}{' '}
              {(activeGroup?.receipts.length ?? 0) === 1 ? 'receipt' : 'receipts'}
            </span>
          </div>

          {/* Individual Fuel Receipts List */}
          {!activeGroup || activeGroup.receipts.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#C8C5CA]">
              No individual fuel receipts to display for this selection.
            </div>
          ) : (
            <div className="divide-y divide-[#353438]">
              {activeGroup.receipts.map((rec) => {
                const isPaid = rec.paymentStatus === 'PAID';
                return (
                  <div
                    key={rec.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#1B1B1E]/50 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {/* Receipt Thumbnail or Clean Icon */}
                      <button
                        type="button"
                        onClick={() => openReceiptModal(rec, false)}
                        aria-label={`View receipt ${rec.receiptNumber}`}
                        className="relative w-12 h-14 rounded-[8px] overflow-hidden border border-[#353438] hover:border-[#F5B800] bg-[#1B1B1E] text-[#9C8F78] flex items-center justify-center shrink-0 transition-colors"
                      >
                        {rec.imageDataUrl ? (
                          <>
                            <img
                              src={rec.imageDataUrl}
                              alt={`Receipt ${rec.receiptNumber}`}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded bg-[#0E0E11]/85 text-[#F5B800] flex items-center justify-center">
                              <ZoomIn className="h-2.5 w-2.5" />
                            </span>
                          </>
                        ) : (
                          <Receipt className="h-5 w-5" />
                        )}
                      </button>

                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-[#E4E1E6] break-words">
                            {rec.fuelStation}
                          </span>
                          <span
                            className={clsx(
                              'px-2 py-0.5 rounded-full text-[11px] font-semibold',
                              isPaid
                                ? 'bg-[#14532D] text-[#86EFAC]'
                                : 'bg-[#78350F] text-[#FDE68A]'
                            )}
                          >
                            {isPaid ? 'Paid' : 'Unpaid'}
                          </span>
                        </div>

                        <span className="fleetos-calc-mono text-xs text-[#C8C5CA] tabular-nums break-words">
                          {formatIsoDisplay(rec.receiptDate)}
                          {rec.receiptTime ? ` · ${rec.receiptTime}` : ''} · {rec.receiptNumber} ·{' '}
                          {rec.dieselLitres.toFixed(2)} L @ ₹{rec.pricePerLitre.toFixed(2)}/L
                        </span>

                        {activeTab !== 'trip' && (
                          <span className="text-xs text-[#C8C5CA] truncate">
                            {formatTripRouteLine(rec)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <span className="fleetos-calc-mono text-base font-bold text-[#F5B800] tabular-nums">
                        {formatINR2(rec.totalAmount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => openReceiptModal(rec, false)}
                        className="min-h-[34px] rounded-[8px] bg-[#1B1B1E] border border-[#353438] px-3 py-1.5 text-xs font-semibold text-[#E4E1E6] hover:border-[#F5B800] transition-colors"
                      >
                        View Receipt
                      </button>
                      {!isPaid && (
                        <button
                          type="button"
                          onClick={() => openReceiptModal(rec, true)}
                          className="min-h-[34px] rounded-[8px] bg-[#F5B800] px-3 py-1.5 text-xs font-semibold text-[#1B1B1E] hover:bg-[#e0a800] transition-colors"
                        >
                          Mark Paid
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* STITCH-STYLE RECEIPT DETAILS MODAL */}
      {modalReceipt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="fuel-history-receipt-modal-title"
          className="fixed inset-0 z-50 bg-[#0E0E11]/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setModalReceiptId(null);
              setShowMarkPaidForm(false);
            }
          }}
        >
          <div className="w-full max-w-2xl rounded-[16px] bg-[#131316] border border-[#353438] p-4 sm:p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#353438]">
              <div className="flex items-center gap-2.5 min-w-0">
                <h3
                  id="fuel-history-receipt-modal-title"
                  className="fleetos-calc-headline text-lg font-bold text-[#E4E1E6] truncate"
                >
                  Fuel Receipt · {modalReceipt.receiptNumber}
                </h3>
                <span
                  className={clsx(
                    'px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0',
                    modalReceipt.paymentStatus === 'PAID'
                      ? 'bg-[#14532D] text-[#86EFAC]'
                      : 'bg-[#78350F] text-[#FDE68A]'
                  )}
                >
                  {modalReceipt.paymentStatus === 'PAID' ? 'Paid' : 'Unpaid'}
                </span>
              </div>
              <button
                type="button"
                aria-label="Close receipt details"
                onClick={() => {
                  setModalReceiptId(null);
                  setShowMarkPaidForm(false);
                }}
                className="w-9 h-9 rounded-full bg-[#1B1B1E] border border-[#353438] text-[#C8C5CA] hover:text-[#E4E1E6] hover:border-[#F5B800] flex items-center justify-center shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              {/* Left: Original Receipt Image or Clean Empty State */}
              <div className="md:col-span-5 rounded-[12px] bg-[#1B1B1E] border border-[#353438] p-3 flex flex-col items-center justify-center">
                {modalReceipt.imageDataUrl ? (
                  <img
                    src={modalReceipt.imageDataUrl}
                    alt={`Original receipt ${modalReceipt.receiptNumber}`}
                    className="w-full max-h-72 rounded-[8px] object-contain bg-[#0E0E11]"
                  />
                ) : (
                  <div className="py-10 px-4 flex flex-col items-center gap-2 text-center">
                    <FileImage className="h-8 w-8 text-[#9C8F78]" />
                    <span className="text-xs font-medium text-[#C8C5CA]">
                      No receipt photo attached
                    </span>
                  </div>
                )}
              </div>

              {/* Right: Actual Saved Receipt Details */}
              <div className="md:col-span-7 grid grid-cols-2 gap-2.5">
                <div className="col-span-2 rounded-[10px] bg-[#1B1B1E] border border-[#353438] p-3 flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold text-[#C8C5CA]">Fuel Station</span>
                  <span className="text-sm font-semibold text-[#E4E1E6]">
                    {modalReceipt.fuelStation}
                  </span>
                  {modalReceipt.stationLocation && (
                    <span className="text-xs text-[#C8C5CA]">
                      {modalReceipt.stationLocation}
                    </span>
                  )}
                </div>

                <div className="rounded-[10px] bg-[#1B1B1E] border border-[#353438] p-3 flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold text-[#C8C5CA]">Receipt No.</span>
                  <span className="fleetos-calc-mono text-xs font-bold text-[#E4E1E6] tabular-nums">
                    {modalReceipt.receiptNumber}
                  </span>
                </div>

                <div className="rounded-[10px] bg-[#1B1B1E] border border-[#353438] p-3 flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold text-[#C8C5CA]">Date &amp; Time</span>
                  <span className="fleetos-calc-mono text-xs text-[#E4E1E6] tabular-nums">
                    {formatIsoDisplay(modalReceipt.receiptDate)}
                    {modalReceipt.receiptTime ? ` · ${modalReceipt.receiptTime}` : ''}
                  </span>
                </div>

                <div className="rounded-[10px] bg-[#1B1B1E] border border-[#353438] p-3 flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold text-[#C8C5CA]">Quantity &amp; Rate</span>
                  <span className="fleetos-calc-mono text-xs text-[#E4E1E6] tabular-nums">
                    {modalReceipt.dieselLitres.toFixed(2)} L @ ₹
                    {modalReceipt.pricePerLitre.toFixed(2)}/L
                  </span>
                </div>

                <div className="rounded-[10px] bg-[#1B1B1E] border border-[#353438] p-3 flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold text-[#C8C5CA]">Total Amount</span>
                  <span className="fleetos-calc-mono text-base font-bold text-[#F5B800] tabular-nums">
                    {formatINR2(modalReceipt.totalAmount)}
                  </span>
                </div>

                <div className="col-span-2 rounded-[10px] bg-[#1B1B1E] border border-[#353438] p-3 flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold text-[#C8C5CA]">Associated Trip</span>
                  <span className="text-xs font-semibold text-[#E4E1E6]">
                    {formatTripRouteLine(modalReceipt)}
                  </span>
                </div>

                <div className="col-span-2 rounded-[10px] bg-[#1B1B1E] border border-[#353438] p-3 flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-[#C8C5CA]">
                    Payment, Odometer &amp; Notes
                  </span>
                  <span className="text-xs text-[#E4E1E6]">
                    {modalReceipt.paymentStatus === 'PAID'
                      ? `Paid on ${formatIsoDisplay(modalReceipt.paymentDate)}${
                          modalReceipt.paymentMethod ? ` · ${modalReceipt.paymentMethod}` : ''
                        }`
                      : 'Unpaid — pending settlement'}
                  </span>
                  {modalReceipt.odometerReadingKm !== undefined && (
                    <span className="fleetos-calc-mono text-xs text-[#C8C5CA] tabular-nums">
                      Odometer: {modalReceipt.odometerReadingKm.toLocaleString('en-IN')} km
                    </span>
                  )}
                  {modalReceipt.gstDetails && (
                    <span className="fleetos-calc-mono text-xs text-[#C8C5CA]">
                      {modalReceipt.gstDetails}
                    </span>
                  )}
                  {modalReceipt.notes && (
                    <span className="text-xs text-[#C8C5CA]">Notes: {modalReceipt.notes}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Safe Persistent Mark Paid Action (via FuelReceiptService.markAsPaid) */}
            {modalReceipt.paymentStatus === 'UNPAID' && (
              <div className="rounded-[12px] border border-[#78350F] bg-[#78350F]/25 p-4 space-y-3">
                {!showMarkPaidForm ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-[#FDE68A]">
                      This receipt is currently <strong>Unpaid</strong>. Original purchase date and
                      time are preserved when confirming payment.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPayDate(todayIso());
                        setShowMarkPaidForm(true);
                      }}
                      className="min-h-[38px] shrink-0 rounded-[10px] bg-[#F5B800] px-4 py-2 text-xs font-semibold text-[#1B1B1E] hover:bg-[#e0a800]"
                    >
                      Mark as Paid
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleConfirmMarkPaid} className="space-y-3">
                    <p className="text-xs font-semibold text-[#E4E1E6]">
                      Confirm Payment for {modalReceipt.receiptNumber} (
                      {formatINR2(modalReceipt.totalAmount)})
                    </p>
                    {payError && (
                      <div className="rounded-[8px] border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
                        {payError}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-[#C8C5CA]">
                          Payment Date *
                        </label>
                        <input
                          type="date"
                          required
                          value={payDate}
                          onChange={(e) => setPayDate(e.target.value)}
                          className="min-h-[40px] w-full rounded-[10px] border border-[#353438] bg-[#131316] px-3 text-xs text-[#E4E1E6] focus:border-[#F5B800] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-[#C8C5CA]">
                          Payment Method *
                        </label>
                        <select
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value as ReceiptPaymentMethod)}
                          className="min-h-[40px] w-full rounded-[10px] border border-[#353438] bg-[#131316] px-3 text-xs text-[#E4E1E6] focus:border-[#F5B800] focus:outline-none"
                        >
                          {PAYMENT_METHODS.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowMarkPaidForm(false)}
                        className="min-h-[38px] rounded-[10px] border border-[#353438] bg-[#1B1B1E] px-3.5 py-2 text-xs font-semibold text-[#C8C5CA] hover:text-[#E4E1E6]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="min-h-[38px] rounded-[10px] bg-[#F5B800] px-4 py-2 text-xs font-semibold text-[#1B1B1E] hover:bg-[#e0a800]"
                      >
                        Confirm Payment
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
