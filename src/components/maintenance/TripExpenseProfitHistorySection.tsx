import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Clock,
  Edit3,
  History,
  Plus,
  Receipt,
  Search,
  TrendingUp,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import { MaintenanceService } from '../../services/maintenanceService';
import { TripService } from '../../services/tripService';
import { FuelReceiptService } from '../../services/fuelReceiptService';
import { InvoiceService } from '../../services/invoiceService';
import {
  buildTripFinancialStatement,
  TripFinancialStatement,
} from '../../utils/tripProfitLoss';
import { getLorryExpenseItems } from '../../utils/expensesAggregation';

interface TripExpenseProfitHistorySectionProps {
  lorry: Lorry;
  onBackToMaintenance: () => void;
  onEditTrip: (tripId: string) => void;
}

type HistoryPaymentFilter = 'all' | 'pending' | 'paid';

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatINRRounded(val: number): string {
  const abs = Math.abs(Math.round(Number(val || 0)));
  const str = '₹' + abs.toLocaleString('en-IN');
  return val < 0 ? `-${str}` : str;
}

function formatIsoDisplay(iso?: string): string {
  if (!iso) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const mon = SHORT_MONTHS[Number(match[2]) - 1] ?? '';
  return `${match[3]} ${mon} ${match[1]}`;
}

export const TripExpenseProfitHistorySection: React.FC<
  TripExpenseProfitHistorySectionProps
> = ({ lorry, onBackToMaintenance, onEditTrip }) => {
  const [tick, setTick] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [payFilter, setPayFilter] = useState<HistoryPaymentFilter>('all');
  const [expandedTripId, setExpandedTripId] = useState<string | null>(null);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const u1 = MaintenanceService.subscribe(bump);
    const u2 = TripService.subscribe(bump);
    const u3 = FuelReceiptService.subscribe(bump);
    const u4 = InvoiceService.subscribe(bump);
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, []);

  // Strictly isolated to the currently selected lorry
  const statements: TripFinancialStatement[] = useMemo(() => {
    const trips = TripService.getByLorryId(lorry.id);
    const allExpenses = getLorryExpenseItems(lorry.id);
    return trips.map((trip) => buildTripFinancialStatement(lorry.id, trip, allExpenses));
  }, [lorry.id, tick]);

  // Reset expanded card when lorry changes
  useEffect(() => {
    setExpandedTripId(statements.length > 0 ? statements[0].trip.id : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lorry.id]);

  // Vehicle-level summary totals across ALL saved trips for this lorry
  const vehicleTotals = useMemo(() => {
    let totalExpenses = 0;
    let totalPending = 0;
    let totalProfit = 0;
    let revenueTripsCount = 0;
    for (const st of statements) {
      totalExpenses += st.totalExpenses;
      if (st.hasRevenue) {
        revenueTripsCount += 1;
        totalPending += st.customerPending;
        totalProfit += st.netProfit;
      }
    }
    return {
      totalExpenses,
      totalPending,
      totalProfit,
      hasAnyRevenue: revenueTripsCount > 0,
    };
  }, [statements]);

  // Filter & search
  const filteredStatements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return statements.filter((st) => {
      if (payFilter === 'pending') {
        if (!st.hasRevenue || st.customerPending <= 0) return false;
      } else if (payFilter === 'paid') {
        if (!st.hasRevenue || st.customerPending > 0) return false;
      }

      if (q) {
        const clientName = st.invoices[0]?.client || st.trip.customerName || '';
        const haystack =
          `${st.trip.id} ${st.trip.startLocation} ${st.trip.destination} ${clientName}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [statements, payFilter, searchQuery]);

  // Helper to fetch saved notes per category for an expanded trip
  const getCategoryNotes = (tripId: string) => {
    const problems = MaintenanceService.getProblems(lorry.id).filter((r) => r.tripId === tripId);
    const services = MaintenanceService.getServices(lorry.id).filter((r) => r.tripId === tripId);
    const drivers = MaintenanceService.getDriverPayments(lorry.id).filter(
      (r) => r.tripId === tripId
    );
    const handlings = MaintenanceService.getHandlingCharges(lorry.id).filter(
      (r) => r.tripId === tripId
    );
    const others = MaintenanceService.getOtherExpenses(lorry.id).filter(
      (r) => r.tripId === tripId
    );

    return {
      repairs: problems
        .map((r) => r.description)
        .filter(Boolean)
        .join(' · '),
      service: services
        .map((r) => r.notes || r.serviceType)
        .filter(Boolean)
        .join(' · '),
      driver: drivers
        .map((r) => r.notes || r.driverName)
        .filter(Boolean)
        .join(' · '),
      loading: handlings
        .map((r) => `${r.chargeType}${r.location ? ` · ${r.location}` : ''}`)
        .filter(Boolean)
        .join(' · '),
      other: others
        .map((r) => r.description || r.expenseCategory)
        .filter(Boolean)
        .join(' · '),
    };
  };

  return (
    <div className="fleetos-calc-body -mx-1 sm:mx-0 rounded-[16px] bg-[#0E0E11] text-[#E4E1E6] border border-[#353438] p-4 sm:p-6 space-y-6 overflow-x-clip">
      {/* Contextual Top Header */}
      <div className="flex flex-col gap-3 border-b border-[#353438] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToMaintenance}
            aria-label="Back to Maintenance"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1B1B1E] border border-[#353438] text-[#C8C5CA] hover:text-[#E4E1E6] hover:border-[#F5B800] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#F5B800] text-[#1B1B1E]">
            <History className="h-5 w-5" />
          </div>

          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C8C5CA]">
              Maintenance / Trip Expense History
            </p>
            <h1 className="fleetos-calc-headline text-lg sm:text-xl font-bold text-[#E4E1E6] truncate">
              Trip Expense &amp; Profit History
            </h1>
          </div>
        </div>

        {/* Selected Truck Pill */}
        <div className="inline-flex items-center gap-2 rounded-full bg-[#1B1B1E] border border-[#353438] px-3.5 py-1.5 self-start sm:self-auto shrink-0">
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
      </div>

      {/* Subtitle + Add/Edit CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-[#C8C5CA]">
          All saved trips, expenses, client payments, and profit for{' '}
          <span className="fleetos-calc-mono font-semibold text-[#E4E1E6]">
            {lorry.registrationNumber}
          </span>
          .
        </p>
        <button
          type="button"
          onClick={onBackToMaintenance}
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[10px] bg-[#F5B800] px-4 py-2 text-xs font-bold text-[#1B1B1E] hover:bg-[#e0a800] transition-colors self-start sm:self-auto shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add / Edit Trip Expenses</span>
        </button>
      </div>

      {/* 3 SIMPLE SUMMARY CARDS */}
      <section
        aria-label="Vehicle Trip Totals"
        className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4"
      >
        <div className="rounded-[16px] bg-[#131316] border border-[#353438] p-4 flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-xs font-semibold text-[#C8C5CA]">Total Expenses</span>
            <span className="fleetos-calc-mono text-xl sm:text-[22px] font-bold text-[#F5B800] tabular-nums">
              {formatINRRounded(vehicleTotals.totalExpenses)}
            </span>
          </div>
          <Receipt className="h-6 w-6 text-[#F5B800] shrink-0" />
        </div>

        <div className="rounded-[16px] bg-[#131316] border border-[#353438] p-4 flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-xs font-semibold text-[#C8C5CA]">Client Should Pay</span>
            <span className="fleetos-calc-mono text-xl sm:text-[22px] font-bold text-[#FDE68A] tabular-nums">
              {vehicleTotals.hasAnyRevenue
                ? formatINRRounded(vehicleTotals.totalPending)
                : 'Unavailable'}
            </span>
          </div>
          <Clock className="h-6 w-6 text-[#FDE68A] shrink-0" />
        </div>

        <div className="rounded-[16px] bg-[#131316] border border-[#353438] p-4 flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-xs font-semibold text-[#C8C5CA]">Total Profit</span>
            <span
              className={clsx(
                'fleetos-calc-mono text-xl sm:text-[22px] font-bold tabular-nums',
                !vehicleTotals.hasAnyRevenue
                  ? 'text-[#C8C5CA]'
                  : vehicleTotals.totalProfit >= 0
                    ? 'text-[#86EFAC]'
                    : 'text-[#FFB4AB]'
              )}
            >
              {vehicleTotals.hasAnyRevenue
                ? formatINRRounded(vehicleTotals.totalProfit)
                : 'Unavailable'}
            </span>
          </div>
          <TrendingUp
            className={clsx(
              'h-6 w-6 shrink-0',
              !vehicleTotals.hasAnyRevenue
                ? 'text-[#C8C5CA]'
                : vehicleTotals.totalProfit >= 0
                  ? 'text-[#86EFAC]'
                  : 'text-[#FFB4AB]'
            )}
          />
        </div>
      </section>

      {/* SEARCH & PAYMENT FILTER BAR */}
      <section
        aria-label="Filter Trip History"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <label className="relative flex items-center w-full sm:w-80">
          <span className="sr-only">Search trip, route, or client</span>
          <Search className="h-4 w-4 text-[#9C8F78] absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search trip, route, or client..."
            className="min-h-[40px] w-full rounded-[10px] bg-[#131316] border border-[#353438] pl-9 pr-3 py-2 text-sm text-[#E4E1E6] placeholder:text-[#9C8F78] focus:border-[#F5B800] focus:outline-none focus:ring-1 focus:ring-[#F5B800]"
          />
        </label>

        <div
          role="group"
          aria-label="Client payment filter"
          className="inline-flex flex-wrap items-center gap-1 rounded-[12px] bg-[#131316] border border-[#353438] p-1 self-start sm:self-auto"
        >
          {(
            [
              { id: 'all', label: 'All Trips' },
              { id: 'pending', label: 'Pending' },
              { id: 'paid', label: 'Paid' },
            ] as const
          ).map(({ id, label }) => {
            const isAct = payFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setPayFilter(id)}
                className={clsx(
                  'min-h-[34px] rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors',
                  isAct
                    ? 'bg-[#F5B800] text-[#1B1B1E]'
                    : 'text-[#C8C5CA] hover:text-[#E4E1E6]'
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {/* EXPANDABLE SAVED TRIP CARDS */}
      <section aria-label="Trip Expense History List" className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1 gap-2">
          <span className="text-xs font-semibold text-[#C8C5CA]">
            Tap any trip to see full expenses &amp; payment details
          </span>
          <span className="fleetos-calc-mono text-xs font-semibold text-[#F5B800] tabular-nums shrink-0 whitespace-nowrap">
            {filteredStatements.length}{' '}
            {filteredStatements.length === 1 ? 'trip' : 'trips'}
          </span>
        </div>

        {filteredStatements.length === 0 ? (
          <div className="rounded-[16px] bg-[#131316] border border-[#353438] p-8 text-center space-y-1.5">
            <p className="text-sm font-semibold text-[#E4E1E6]">
              {statements.length === 0
                ? `No saved trips for ${lorry.registrationNumber}`
                : 'No trips match this filter'}
            </p>
            <p className="text-xs text-[#C8C5CA]">
              {statements.length === 0
                ? 'Trips recorded for this lorry will appear here with their expenses and profit/loss.'
                : 'Try clearing your search or switching the payment filter to All Trips.'}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredStatements.map((st) => {
              const isOpen = st.trip.id === expandedTripId;
              const clientName =
                st.invoices[0]?.client || st.trip.customerName || 'Client not recorded';
              const otherCombined =
                st.categoryTotals.tollsAndParking + st.categoryTotals.otherExpenses;
              const isProfit = st.netProfit >= 0;
              const pctPaid =
                st.hasRevenue && st.totalRevenue > 0
                  ? Math.min(100, Math.max(0, Math.round((st.customerReceived / st.totalRevenue) * 100)))
                  : 0;

              const notes = isOpen ? getCategoryNotes(st.trip.id) : null;
              const expItems = isOpen
                ? [
                    {
                      label: 'Diesel',
                      amt: st.categoryTotals.diesel,
                      note:
                        st.dieselPurchases.length > 0
                          ? `From Fuel History (${st.dieselPurchases.length} ${st.dieselPurchases.length === 1 ? 'receipt' : 'receipts'})`
                          : 'From Fuel History',
                    },
                    {
                      label: 'Problems & Repairs',
                      amt: st.categoryTotals.repairs,
                      note: notes?.repairs || '',
                    },
                    {
                      label: 'Service & Parts',
                      amt: st.categoryTotals.serviceAndParts,
                      note: notes?.service || '',
                    },
                    {
                      label: 'Driver Payments',
                      amt: st.categoryTotals.driverPayments,
                      note: notes?.driver || '',
                    },
                    {
                      label: 'Load & Handling',
                      amt: st.categoryTotals.loadingUnloading,
                      note: notes?.loading || '',
                    },
                    {
                      label: 'Other Expenses',
                      amt: otherCombined,
                      note: notes?.other || '',
                    },
                  ].filter((item) => item.amt > 0)
                : [];

              return (
                <div
                  key={st.trip.id}
                  className={clsx(
                    'rounded-[16px] bg-[#131316] border transition-colors overflow-hidden',
                    isOpen ? 'border-[#F5B800]' : 'border-[#353438]'
                  )}
                >
                  {/* Collapsed / Header Row */}
                  <button
                    type="button"
                    onClick={() => setExpandedTripId(isOpen ? null : st.trip.id)}
                    className="w-full text-left p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#1B1B1E]/50 transition-colors"
                  >
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="fleetos-calc-headline text-base font-bold text-[#E4E1E6]">
                          {st.trip.startLocation} → {st.trip.destination}
                        </span>
                        {st.hasRevenue ? (
                          st.customerPending > 0 ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-[#78350F] text-[#FDE68A] text-[11px] font-semibold tabular-nums">
                              Pending {formatINRRounded(st.customerPending)}
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full bg-[#14532D] text-[#86EFAC] text-[11px] font-semibold">
                              Paid
                            </span>
                          )
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#2A2A2D] text-[#C8C5CA] text-[11px] font-semibold">
                            No Invoice
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-[#C8C5CA]">
                        {formatIsoDisplay(st.trip.startDate)} · {clientName} ·{' '}
                        <span className="fleetos-calc-mono text-[#E4E1E6]">{st.trip.id}</span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="flex items-center gap-4">
                        <div className="flex flex-col sm:items-end">
                          <span className="text-[11px] font-semibold text-[#C8C5CA]">Expenses</span>
                          <span className="fleetos-calc-mono text-base font-bold text-[#F5B800] tabular-nums">
                            {formatINRRounded(st.totalExpenses)}
                          </span>
                        </div>
                        <div className="flex flex-col sm:items-end">
                          <span className="text-[11px] font-semibold text-[#C8C5CA]">
                            {st.hasRevenue ? (isProfit ? 'Profit' : 'Loss') : 'Profit'}
                          </span>
                          <span
                            className={clsx(
                              'fleetos-calc-mono text-base font-bold tabular-nums',
                              !st.hasRevenue
                                ? 'text-[#C8C5CA]'
                                : isProfit
                                  ? 'text-[#86EFAC]'
                                  : 'text-[#FFB4AB]'
                            )}
                          >
                            {st.hasRevenue
                              ? `${isProfit ? '+' : ''}${formatINRRounded(st.netProfit)}`
                              : '—'}
                          </span>
                        </div>
                      </div>
                      <ChevronDown
                        className={clsx(
                          'h-5 w-5 text-[#C8C5CA] transition-transform shrink-0',
                          isOpen && 'rotate-180 text-[#F5B800]'
                        )}
                      />
                    </div>
                  </button>

                  {/* Expanded Breakdown */}
                  {isOpen && (
                    <div className="border-t border-[#353438] bg-[#1B1B1E]/40 p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                      {/* Left: Client Payment Box */}
                      <div className="md:col-span-5 rounded-[12px] bg-[#131316] border border-[#353438] p-4 flex flex-col gap-3">
                        <span className="text-xs font-semibold text-[#E4E1E6]">Client Payment</span>

                        {st.hasRevenue ? (
                          <>
                            <div className="w-full h-2 rounded-full bg-[#1B1B1E] border border-[#353438] overflow-hidden">
                              <div
                                className="h-full bg-[#86EFAC] rounded-full"
                                style={{ width: `${pctPaid}%` }}
                              />
                            </div>
                            <div className="flex flex-col gap-2 text-sm">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#C8C5CA]">Total Fare</span>
                                <span className="fleetos-calc-mono text-xs text-[#E4E1E6] tabular-nums">
                                  {formatINRRounded(st.totalRevenue)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#C8C5CA]">Client Paid</span>
                                <span className="fleetos-calc-mono text-xs text-[#86EFAC] tabular-nums">
                                  {formatINRRounded(st.customerReceived)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#353438]">
                                <span
                                  className={clsx(
                                    'text-xs font-semibold',
                                    st.customerPending > 0 ? 'text-[#FDE68A]' : 'text-[#86EFAC]'
                                  )}
                                >
                                  Client Should Pay
                                </span>
                                <span
                                  className={clsx(
                                    'fleetos-calc-mono text-base font-bold tabular-nums',
                                    st.customerPending > 0 ? 'text-[#FDE68A]' : 'text-[#86EFAC]'
                                  )}
                                >
                                  {formatINRRounded(st.customerPending)}
                                </span>
                              </div>
                            </div>
                          </>
                        ) : (
                          <p className="text-xs text-[#C8C5CA]">
                            No freight invoice recorded for {st.trip.id} yet. Revenue and payment
                            status will appear once invoiced.
                          </p>
                        )}
                      </div>

                      {/* Right: Expense Breakdown + Edit Action */}
                      <div className="md:col-span-7 rounded-[12px] bg-[#131316] border border-[#353438] p-4 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#353438]">
                          <span className="text-xs font-semibold text-[#E4E1E6]">All Expenses</span>
                          <button
                            type="button"
                            onClick={() => onEditTrip(st.trip.id)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#F5B800] hover:underline"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit Trip Expenses</span>
                          </button>
                        </div>

                        {expItems.length === 0 ? (
                          <p className="py-3 text-xs text-[#C8C5CA]">
                            No diesel or maintenance expenses recorded for this trip yet.
                          </p>
                        ) : (
                          <div className="divide-y divide-[#353438]/60">
                            {expItems.map((item) => (
                              <div
                                key={item.label}
                                className="flex items-start justify-between gap-3 py-2"
                              >
                                <div className="flex flex-col min-w-0">
                                  <span className="text-sm text-[#E4E1E6]">{item.label}</span>
                                  {item.note && (
                                    <span className="text-xs text-[#C8C5CA] truncate">
                                      {item.note}
                                    </span>
                                  )}
                                </div>
                                <span className="fleetos-calc-mono text-xs font-semibold text-[#E4E1E6] tabular-nums shrink-0">
                                  {formatINRRounded(item.amt)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#353438]">
                          <span className="text-xs font-semibold text-[#E4E1E6]">
                            Total Expenses
                          </span>
                          <span className="fleetos-calc-mono text-base font-bold text-[#F5B800] tabular-nums">
                            {formatINRRounded(st.totalExpenses)}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
