import { FleetTripRecord } from '../types/fuelReceipt';
import { LorryInvoice } from '../types/lorryRecords';
import { InvoiceRecord } from '../types/invoice';
import { TripService } from '../services/tripService';
import { InvoiceService } from '../services/invoiceService';
import { FuelReceiptService } from '../services/fuelReceiptService';
import {
  AggregatedExpenseItem,
  getLorryExpenseItems,
} from './expensesAggregation';
import { getWeekBounds } from './tripDieselAnalytics';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type FinancialPeriodMode = 'weekly' | 'monthly' | 'yearly';

export interface TripDieselPurchaseDetail {
  id: string;
  receiptNumber: string;
  date: string;
  fuelStation: string;
  litres: number;
  pricePerLitre: number;
  amount: number;
  paymentStatus: 'PAID' | 'UNPAID';
  sourceRoute: string;
}

export interface TripExpenseCategoryTotals {
  diesel: number;
  repairs: number;
  serviceAndParts: number;
  driverPayments: number;
  loadingUnloading: number;
  tollsAndParking: number;
  otherExpenses: number;
}

export interface TripFinancialStatement {
  trip: FleetTripRecord;
  lorryId: string;
  // Revenue (Earned vs Cash Received kept strictly separate)
  invoices: LorryInvoice[];
  freightAmount: number;
  additionalCharges: number;
  totalRevenue: number;
  customerReceived: number;
  customerPending: number;
  // Expenses (Incurred vs Paid kept strictly separate)
  expenses: AggregatedExpenseItem[];
  dieselPurchases: TripDieselPurchaseDetail[];
  categoryTotals: TripExpenseCategoryTotals;
  totalExpenses: number;
  expensesPaid: number;
  expensesPending: number;
  // Profit & Loss (Revenue Earned - Expenses Incurred)
  netProfit: number;
  profitMarginPct: number | null;
  status: 'PROFIT' | 'LOSS' | 'INCOMPLETE';
  hasRevenue: boolean;
  hasExpenses: boolean;
  missingDataNotes: string[];
}

export interface LorryPeriodFinancialReport {
  lorryId: string;
  mode: FinancialPeriodMode;
  periodLabel: string;
  trips: TripFinancialStatement[];
  totalTrips: number;
  completeTripsCount: number;
  incompleteTripsCount: number;
  // Aggregated Revenue & Cash
  totalRevenue: number;
  customerReceived: number;
  customerPending: number;
  // Aggregated Expenses
  tripExpensesTotal: number;
  unassignedExpenses: AggregatedExpenseItem[];
  unassignedExpensesTotal: number;
  /** Historical financial activity from archived trips in this period (kept separate from active trip list) */
  archivedTripsCount: number;
  archivedTripsRevenue: number;
  archivedTripsExpenses: number;
  totalExpenses: number;
  expensesPaid: number;
  expensesPending: number;
  // P&L
  netProfit: number;
  profitMarginPct: number | null;
  mostProfitableTrip: TripFinancialStatement | null;
  lossMakingTrips: TripFinancialStatement[];
  categoryBreakdown: { label: string; amount: number; color: string }[];
  chartData: { name: string; tripId: string; revenue: number; expenses: number; profit: number }[];
}

/**
 * Reads trip-linked invoices EXCLUSIVELY from authoritative InvoiceService.
 * Never merges legacy LorryRecordsService data (prevents duplicate revenue).
 */
function getUniqueTripInvoices(lorryId: string, tripId: string): {
  records: InvoiceRecord[];
  viewInvoices: LorryInvoice[];
} {
  const seen = new Set<string>();
  const records: InvoiceRecord[] = [];
  const viewInvoices: LorryInvoice[] = [];

  for (const inv of InvoiceService.getInvoicesByLorryId(lorryId)) {
    if (inv.lorryId !== lorryId || inv.tripId !== tripId) continue;
    const dedupeKey = `${inv.invoiceId}|${inv.invoiceNumber}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    records.push(inv);
    viewInvoices.push({
      id: inv.invoiceId,
      lorryId: inv.lorryId,
      invoiceNo: inv.invoiceNumber,
      date: inv.invoiceDate,
      dueDate: inv.dueDate,
      client: inv.customer.name,
      tripRef: inv.tripId || tripId,
      amount: inv.subtotal,
      additionalCharges: inv.tax,
      amountReceived: inv.amountPaid,
      status:
        inv.paymentStatus === 'PAID'
          ? 'Paid'
          : inv.paymentStatus === 'OVERDUE'
            ? 'Overdue'
            : 'Pending',
    });
  }
  return { records, viewInvoices };
}

/**
 * Builds an accurate, read-only financial statement for a single trip.
 * - Reads revenue & payments strictly from InvoiceService.
 * - Reads actual fuel strictly from FuelReceiptService (never estimates).
 * - Reads maintenance/driver/toll costs strictly from MaintenanceService.
 * - Never counts the same invoice or expense twice.
 * - Never auto-assigns unlinked expenses to a trip.
 * - Keeps Revenue Earned, Cash Received, Expenses Incurred, and Expenses Paid strictly separate.
 */
export function buildTripFinancialStatement(
  lorryId: string,
  trip: FleetTripRecord,
  preloadedExpenses?: AggregatedExpenseItem[]
): TripFinancialStatement {
  const allLorryExpenses = preloadedExpenses ?? getLorryExpenseItems(lorryId);
  const tripExpenses = allLorryExpenses.filter(
    (e) => e.lorryId === lorryId && e.tripId === trip.id
  );

  // Authoritative deduplicated invoices from InvoiceService
  const { records: authInvoices, viewInvoices: invoices } = getUniqueTripInvoices(lorryId, trip.id);
  const freightAmount = round2(authInvoices.reduce((s, i) => s + i.subtotal, 0));
  const additionalCharges = round2(authInvoices.reduce((s, i) => s + i.tax, 0));
  const totalRevenue = round2(authInvoices.reduce((s, i) => s + i.totalAmount, 0));
  const customerReceived = round2(authInvoices.reduce((s, i) => s + i.amountPaid, 0));
  const customerPending = round2(authInvoices.reduce((s, i) => s + i.outstandingAmount, 0));

  // Individual diesel purchases linked strictly to this trip
  const dieselReceipts = FuelReceiptService.getByLorryId(lorryId).filter(
    (r) => r.tripId === trip.id
  );
  const seenDiesel = new Set<string>();
  const dieselPurchases: TripDieselPurchaseDetail[] = [];
  for (const r of dieselReceipts) {
    if (seenDiesel.has(r.id)) continue;
    seenDiesel.add(r.id);
    dieselPurchases.push({
      id: r.id,
      receiptNumber: r.receiptNumber,
      date: r.receiptDate,
      fuelStation: r.fuelStation,
      litres: r.dieselLitres,
      pricePerLitre: r.pricePerLitre,
      amount: round2(r.totalAmount),
      paymentStatus: r.paymentStatus,
      sourceRoute: `/fleet/${lorryId}/diesel/receipts`,
    });
  }

  // Category-wise expense totals (each unique expense counted in exactly one bucket)
  const categoryTotals: TripExpenseCategoryTotals = {
    diesel: 0,
    repairs: 0,
    serviceAndParts: 0,
    driverPayments: 0,
    loadingUnloading: 0,
    tollsAndParking: 0,
    otherExpenses: 0,
  };

  for (const e of tripExpenses) {
    if (e.sourceType === 'DIESEL') categoryTotals.diesel = round2(categoryTotals.diesel + e.amount);
    else if (e.sourceType === 'REPAIR') categoryTotals.repairs = round2(categoryTotals.repairs + e.amount);
    else if (e.sourceType === 'SERVICE') categoryTotals.serviceAndParts = round2(categoryTotals.serviceAndParts + e.amount);
    else if (e.sourceType === 'DRIVER_PAYMENT') categoryTotals.driverPayments = round2(categoryTotals.driverPayments + e.amount);
    else if (e.sourceType === 'HANDLING') categoryTotals.loadingUnloading = round2(categoryTotals.loadingUnloading + e.amount);
    else if (
      e.sourceType === 'OTHER_EXPENSE' &&
      (e.category === 'Toll charges' || e.category === 'Parking')
    ) {
      categoryTotals.tollsAndParking = round2(categoryTotals.tollsAndParking + e.amount);
    } else {
      categoryTotals.otherExpenses = round2(categoryTotals.otherExpenses + e.amount);
    }
  }

  const totalExpenses = round2(
    categoryTotals.diesel +
      categoryTotals.repairs +
      categoryTotals.serviceAndParts +
      categoryTotals.driverPayments +
      categoryTotals.loadingUnloading +
      categoryTotals.tollsAndParking +
      categoryTotals.otherExpenses
  );
  const expensesPaid = round2(tripExpenses.reduce((s, e) => s + e.paidAmount, 0));
  const expensesPending = round2(tripExpenses.reduce((s, e) => s + e.unpaidAmount, 0));

  const hasRevenue = invoices.length > 0 && totalRevenue > 0;
  const hasExpenses = tripExpenses.length > 0;
  const missingDataNotes: string[] = [];
  if (!hasRevenue) missingDataNotes.push('Freight invoice / revenue not yet recorded for this trip.');
  if (!hasExpenses) missingDataNotes.push('No Diesel or Maintenance expenses linked to this trip yet.');

  const netProfit = round2(totalRevenue - totalExpenses);
  const profitMarginPct = totalRevenue > 0 ? round2((netProfit / totalRevenue) * 100) : null;
  const status: 'PROFIT' | 'LOSS' | 'INCOMPLETE' = !hasRevenue
    ? 'INCOMPLETE'
    : netProfit >= 0
      ? 'PROFIT'
      : 'LOSS';

  return {
    trip,
    lorryId,
    invoices,
    freightAmount,
    additionalCharges,
    totalRevenue,
    customerReceived,
    customerPending,
    expenses: tripExpenses,
    dieselPurchases,
    categoryTotals,
    totalExpenses,
    expensesPaid,
    expensesPending,
    netProfit,
    profitMarginPct,
    status,
    hasRevenue,
    hasExpenses,
    missingDataNotes,
  };
}

export function getAllTripStatementsForLorry(lorryId: string): TripFinancialStatement[] {
  const trips = TripService.getByLorryId(lorryId);
  const allExpenses = getLorryExpenseItems(lorryId);
  return trips.map((trip) => buildTripFinancialStatement(lorryId, trip, allExpenses));
}

/**
 * Aggregates underlying trip financial statements for Weekly, Monthly, or Yearly periods.
 * Unassigned expenses (without a Trip ID) are tracked separately and never forced into trips.
 */
export function buildLorryPeriodFinancialReport(
  lorryId: string,
  mode: FinancialPeriodMode,
  selection: {
    weekAnchor: string; // YYYY-MM-DD
    month: string; // YYYY-MM
    year: string; // YYYY
  }
): LorryPeriodFinancialReport {
  const matchesDate = (isoDate: string): boolean => {
    if (mode === 'weekly') {
      const { start, end } = getWeekBounds(selection.weekAnchor);
      return isoDate >= start && isoDate <= end;
    }
    if (mode === 'monthly') return isoDate.startsWith(selection.month);
    return isoDate.startsWith(selection.year);
  };

  const periodLabel =
    mode === 'weekly'
      ? `${getWeekBounds(selection.weekAnchor).start} to ${getWeekBounds(selection.weekAnchor).end}`
      : mode === 'monthly'
        ? selection.month
        : `Year ${selection.year}`;

  const allExpenses = getLorryExpenseItems(lorryId);
  const allTripsIncludingArchived = TripService.getByLorryId(lorryId, { includeArchived: true });
  const activeTrips = allTripsIncludingArchived.filter((t) => !t.archivedAt);
  const archivedTrips = allTripsIncludingArchived.filter((t) => Boolean(t.archivedAt));

  const periodTrips = activeTrips.filter((t) => matchesDate(t.startDate));
  const statements = periodTrips.map((t) =>
    buildTripFinancialStatement(lorryId, t, allExpenses)
  );

  // Archived trips in this period (excluded from active `trips`, but preserved in financial totals)
  const archivedPeriodTrips = archivedTrips.filter((t) => matchesDate(t.startDate));
  const archivedStatements = archivedPeriodTrips.map((t) =>
    buildTripFinancialStatement(lorryId, t, allExpenses)
  );

  // Track every expense already accounted for by active or archived period trips to prevent double-counting
  const accountedExpenseKeys = new Set<string>();
  for (const s of statements) {
    for (const e of s.expenses) accountedExpenseKeys.add(e.uniqueKey);
  }
  for (const s of archivedStatements) {
    for (const e of s.expenses) accountedExpenseKeys.add(e.uniqueKey);
  }

  // Unassigned lorry expenses in the same period + any orphaned archived-trip expenses dated in this period
  const archivedTripIds = new Set(archivedTrips.map((t) => t.id));
  const unassignedExpenses = allExpenses.filter(
    (e) =>
      !accountedExpenseKeys.has(e.uniqueKey) &&
      (!e.tripId || archivedTripIds.has(e.tripId)) &&
      matchesDate(e.date)
  );
  const unassignedExpensesTotal = round2(
    unassignedExpenses.reduce((s, e) => s + e.amount, 0)
  );

  const archivedTripsCount = archivedStatements.length;
  const archivedTripsRevenue = round2(archivedStatements.reduce((s, t) => s + t.totalRevenue, 0));
  const archivedTripsExpenses = round2(archivedStatements.reduce((s, t) => s + t.totalExpenses, 0));

  const totalRevenue = round2(
    statements.reduce((s, t) => s + t.totalRevenue, 0) + archivedTripsRevenue
  );
  const customerReceived = round2(
    statements.reduce((s, t) => s + t.customerReceived, 0) +
      archivedStatements.reduce((s, t) => s + t.customerReceived, 0)
  );
  const customerPending = round2(
    statements.reduce((s, t) => s + t.customerPending, 0) +
      archivedStatements.reduce((s, t) => s + t.customerPending, 0)
  );
  const tripExpensesTotal = round2(statements.reduce((s, t) => s + t.totalExpenses, 0));
  const totalExpenses = round2(tripExpensesTotal + archivedTripsExpenses + unassignedExpensesTotal);

  const tripPaid = statements.reduce((s, t) => s + t.expensesPaid, 0);
  const archivedPaid = archivedStatements.reduce((s, t) => s + t.expensesPaid, 0);
  const unassignedPaid = unassignedExpenses.reduce((s, e) => s + e.paidAmount, 0);
  const expensesPaid = round2(tripPaid + archivedPaid + unassignedPaid);

  const tripPending = statements.reduce((s, t) => s + t.expensesPending, 0);
  const archivedPending = archivedStatements.reduce((s, t) => s + t.expensesPending, 0);
  const unassignedPending = unassignedExpenses.reduce((s, e) => s + e.unpaidAmount, 0);
  const expensesPending = round2(tripPending + archivedPending + unassignedPending);

  const netProfit = round2(totalRevenue - totalExpenses);
  const profitMarginPct = totalRevenue > 0 ? round2((netProfit / totalRevenue) * 100) : null;

  const completeStatements = statements.filter((s) => s.status !== 'INCOMPLETE');
  const incompleteTripsCount = statements.length - completeStatements.length;

  const mostProfitableTrip =
    completeStatements.length > 0
      ? completeStatements.reduce((best, curr) =>
          curr.netProfit > best.netProfit ? curr : best
        )
      : null;

  const lossMakingTrips = completeStatements.filter((s) => s.netProfit < 0);

  // Category breakdown across active period trips + archived period trips + unassigned period expenses
  const cat = {
    diesel: 0,
    repairs: 0,
    service: 0,
    driver: 0,
    handling: 0,
    tollsParking: 0,
    other: 0,
  };
  for (const s of [...statements, ...archivedStatements]) {
    cat.diesel += s.categoryTotals.diesel;
    cat.repairs += s.categoryTotals.repairs;
    cat.service += s.categoryTotals.serviceAndParts;
    cat.driver += s.categoryTotals.driverPayments;
    cat.handling += s.categoryTotals.loadingUnloading;
    cat.tollsParking += s.categoryTotals.tollsAndParking;
    cat.other += s.categoryTotals.otherExpenses;
  }
  for (const u of unassignedExpenses) {
    if (u.sourceType === 'DIESEL') cat.diesel += u.amount;
    else if (u.sourceType === 'REPAIR') cat.repairs += u.amount;
    else if (u.sourceType === 'SERVICE') cat.service += u.amount;
    else if (u.sourceType === 'DRIVER_PAYMENT') cat.driver += u.amount;
    else if (u.sourceType === 'HANDLING') cat.handling += u.amount;
    else if (u.category === 'Toll charges' || u.category === 'Parking') cat.tollsParking += u.amount;
    else cat.other += u.amount;
  }

  const categoryBreakdown = [
    { label: 'Diesel', amount: round2(cat.diesel), color: '#4f46e5' },
    { label: 'Repairs', amount: round2(cat.repairs), color: '#dc2626' },
    { label: 'Service & Parts', amount: round2(cat.service), color: '#2563eb' },
    { label: 'Driver Payments', amount: round2(cat.driver), color: '#059669' },
    { label: 'Loading & Unloading', amount: round2(cat.handling), color: '#d97706' },
    { label: 'Tolls & Parking', amount: round2(cat.tollsParking), color: '#0891b2' },
    { label: 'Other Expenses', amount: round2(cat.other), color: '#64748b' },
  ].filter((c) => c.amount > 0);

  const chartData = [...statements]
    .reverse()
    .map((s) => ({
      name: s.trip.id.replace('TRP-', ''),
      tripId: s.trip.id,
      revenue: s.totalRevenue,
      expenses: s.totalExpenses,
      profit: s.netProfit,
    }));

  return {
    lorryId,
    mode,
    periodLabel,
    trips: statements,
    totalTrips: statements.length,
    completeTripsCount: completeStatements.length,
    incompleteTripsCount,
    totalRevenue,
    customerReceived,
    customerPending,
    tripExpensesTotal,
    unassignedExpenses,
    unassignedExpensesTotal,
    archivedTripsCount,
    archivedTripsRevenue,
    archivedTripsExpenses,
    totalExpenses,
    expensesPaid,
    expensesPending,
    netProfit,
    profitMarginPct,
    mostProfitableTrip,
    lossMakingTrips,
    categoryBreakdown,
    chartData,
  };
}
