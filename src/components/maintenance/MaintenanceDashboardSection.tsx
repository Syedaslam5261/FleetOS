import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  Edit3,
  History,
  Package,
  Receipt,
  Save,
  Settings,
  ShieldCheck,
  UserRound,
  Wrench,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import { FleetTripRecord } from '../../types/fuelReceipt';
import {
  DriverPaymentRecord,
  HandlingChargeRecord,
  OtherExpenseCategory,
  OtherExpenseRecord,
  ProblemRecord,
  ProblemType,
  ServicePartRecord,
} from '../../types/maintenance';
import {
  deriveReminderStatus,
  MaintenanceService,
} from '../../services/maintenanceService';
import { TripService } from '../../services/tripService';
import { FuelReceiptService } from '../../services/fuelReceiptService';
import { InvoiceService } from '../../services/invoiceService';
import {
  buildTripFinancialStatement,
  TripFinancialStatement,
} from '../../utils/tripProfitLoss';
import { getLorryExpenseItems } from '../../utils/expensesAggregation';

export type MaintenanceSubKey =
  | 'history'
  | 'problems'
  | 'service'
  | 'reminders'
  | 'driver-payments'
  | 'load-handling'
  | 'other-expenses'
  | 'cost-reports';

interface MaintenanceDashboardSectionProps {
  lorry: Lorry;
  initialTripId?: string;
  onOpenSection: (sub: MaintenanceSubKey) => void;
}

type CategoryKey = 'repairs' | 'service' | 'driver' | 'loading' | 'other';

interface ExpenseCategoryConfig {
  key: CategoryKey;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  quickTags: string[];
}

const EXPENSE_CATEGORIES: ExpenseCategoryConfig[] = [
  {
    key: 'repairs',
    title: 'Problems & Repairs',
    subtitle: 'Breakdowns, puncture, tyre, brake & workshop repairs',
    icon: AlertTriangle,
    quickTags: ['Puncture', 'Tyre Repair', 'Brake Repair', 'Engine', 'Electrical'],
  },
  {
    key: 'service',
    title: 'Service & Parts',
    subtitle: 'Oil changes, spare parts, filters & servicing',
    icon: Settings,
    quickTags: ['Oil Change', 'Spare Parts', 'Servicing'],
  },
  {
    key: 'driver',
    title: 'Driver Payments',
    subtitle: 'Salary, trip bata, food allowance & advances',
    icon: UserRound,
    quickTags: ['Trip Bata', 'Food Allowance', 'Advance'],
  },
  {
    key: 'loading',
    title: 'Load & Handling Expenses',
    subtitle: 'Cargo details, loading & unloading labour',
    icon: Package,
    quickTags: ['Loading', 'Unloading', 'Weighbridge'],
  },
  {
    key: 'other',
    title: 'Other Lorry Expenses',
    subtitle: 'Tolls, parking, washing, permits & misc',
    icon: Receipt,
    quickTags: ['Tolls', 'Parking', 'Washing', 'Permits'],
  },
];

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const round2 = (n: number) => Math.round(n * 100) / 100;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatINR2(val: number): string {
  const abs = Math.abs(Number(val || 0));
  const formatted =
    '₹' +
    abs.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  return val < 0 ? `-${formatted}` : formatted;
}

function formatIsoDisplay(iso?: string): string {
  if (!iso) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const mon = SHORT_MONTHS[Number(match[2]) - 1] ?? '';
  return `${match[3]} ${mon} ${match[1]}`;
}

function inferProblemType(note: string): ProblemType {
  const s = note.toLowerCase();
  if (s.includes('tyre') || s.includes('puncture')) return 'Tyre problem';
  if (s.includes('brake')) return 'Brake problem';
  if (s.includes('engine')) return 'Engine problem';
  if (s.includes('battery')) return 'Battery problem';
  if (s.includes('clutch')) return 'Clutch problem';
  if (s.includes('gear')) return 'Gearbox problem';
  if (s.includes('electric')) return 'Electrical problem';
  if (s.includes('accident')) return 'Accident damage';
  return 'Other';
}

function inferOtherCategory(note: string): OtherExpenseCategory {
  const s = note.toLowerCase();
  if (s.includes('toll')) return 'Toll charges';
  if (s.includes('park')) return 'Parking';
  if (s.includes('wash')) return 'Truck washing';
  if (s.includes('permit')) return 'Permits';
  if (s.includes('penalt') || s.includes('fine')) return 'Penalties';
  if (s.includes('roadside')) return 'Roadside expenses';
  return 'Miscellaneous';
}

interface TripSavedBuckets {
  problems: ProblemRecord[];
  services: ServicePartRecord[];
  drivers: DriverPaymentRecord[];
  handlings: HandlingChargeRecord[];
  others: OtherExpenseRecord[];
  amounts: Record<CategoryKey, number>;
  notes: Record<CategoryKey, string>;
}

function getTripSavedBuckets(lorryId: string, tripId: string): TripSavedBuckets {
  const problems = MaintenanceService.getProblems(lorryId).filter((r) => r.tripId === tripId);
  const services = MaintenanceService.getServices(lorryId).filter((r) => r.tripId === tripId);
  const drivers = MaintenanceService.getDriverPayments(lorryId).filter((r) => r.tripId === tripId);
  const handlings = MaintenanceService.getHandlingCharges(lorryId).filter((r) => r.tripId === tripId);
  const others = MaintenanceService.getOtherExpenses(lorryId).filter((r) => r.tripId === tripId);

  const amounts: Record<CategoryKey, number> = {
    repairs: round2(problems.reduce((s, r) => s + (r.repairCost ?? 0), 0)),
    service: round2(services.reduce((s, r) => s + r.totalAmount, 0)),
    driver: round2(drivers.reduce((s, r) => s + r.amountPaid + r.remainingPayable, 0)),
    loading: round2(handlings.reduce((s, r) => s + r.amount, 0)),
    other: round2(others.reduce((s, r) => s + r.amount, 0)),
  };

  const notes: Record<CategoryKey, string> = {
    repairs: problems
      .map((r) => r.description)
      .filter(Boolean)
      .join(' | '),
    service: services
      .map((r) => r.notes || r.serviceType)
      .filter(Boolean)
      .join(' | '),
    driver: drivers
      .map((r) => r.notes || `${r.driverName} payment`)
      .filter(Boolean)
      .join(' | '),
    loading: handlings
      .map((r) => `${r.chargeType}${r.location ? ` · ${r.location}` : ''}`)
      .filter(Boolean)
      .join(' | '),
    other: others
      .map((r) => r.description || r.expenseCategory)
      .filter(Boolean)
      .join(' | '),
  };

  return { problems, services, drivers, handlings, others, amounts, notes };
}

export const MaintenanceDashboardSection: React.FC<MaintenanceDashboardSectionProps> = ({
  lorry,
  initialTripId,
  onOpenSection,
}) => {
  const [tick, setTick] = useState(0);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(initialTripId ?? null);

  useEffect(() => {
    if (initialTripId) {
      setSelectedTripId(initialTripId);
    }
  }, [initialTripId]);

  const [draftAmounts, setDraftAmounts] = useState<Record<CategoryKey, string>>({
    repairs: '',
    service: '',
    driver: '',
    loading: '',
    other: '',
  });
  const [draftNotes, setDraftNotes] = useState<Record<CategoryKey, string>>({
    repairs: '',
    service: '',
    driver: '',
    loading: '',
    other: '',
  });
  const [isDirty, setIsDirty] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Subscribe to all authoritative services for live synchronization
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

  // Strictly isolated trips for the currently selected lorry
  const lorryTrips: FleetTripRecord[] = useMemo(
    () => TripService.getByLorryId(lorry.id),
    [lorry.id, tick]
  );

  // Authoritative deduplicated P&L statements for all trips of this lorry
  const tripStatements: TripFinancialStatement[] = useMemo(() => {
    const allExpenses = getLorryExpenseItems(lorry.id);
    return lorryTrips.map((trip) => buildTripFinancialStatement(lorry.id, trip, allExpenses));
  }, [lorry.id, lorryTrips, tick]);

  const statementMap = useMemo(() => {
    const m = new Map<string, TripFinancialStatement>();
    for (const st of tripStatements) m.set(st.trip.id, st);
    return m;
  }, [tripStatements]);

  // Resolve active trip ID cleanly when lorry changes
  const activeTripId = useMemo(() => {
    if (selectedTripId && lorryTrips.some((t) => t.id === selectedTripId)) {
      return selectedTripId;
    }
    return lorryTrips.length > 0 ? lorryTrips[0].id : null;
  }, [selectedTripId, lorryTrips]);

  const activeTrip = useMemo(
    () => (activeTripId ? lorryTrips.find((t) => t.id === activeTripId) ?? null : null),
    [activeTripId, lorryTrips]
  );

  const activeStatement = useMemo(
    () => (activeTripId ? statementMap.get(activeTripId) ?? null : null),
    [activeTripId, statementMap]
  );

  const savedBuckets = useMemo(
    () => (activeTripId ? getTripSavedBuckets(lorry.id, activeTripId) : null),
    [lorry.id, activeTripId, tick]
  );

  // Hydrate draft inputs whenever active trip or lorry changes (or after save)
  const loadDraftFromBuckets = (buckets: TripSavedBuckets | null) => {
    if (!buckets) {
      setDraftAmounts({ repairs: '', service: '', driver: '', loading: '', other: '' });
      setDraftNotes({ repairs: '', service: '', driver: '', loading: '', other: '' });
      setIsDirty(false);
      return;
    }
    setDraftAmounts({
      repairs: buckets.amounts.repairs > 0 ? String(buckets.amounts.repairs) : '',
      service: buckets.amounts.service > 0 ? String(buckets.amounts.service) : '',
      driver: buckets.amounts.driver > 0 ? String(buckets.amounts.driver) : '',
      loading: buckets.amounts.loading > 0 ? String(buckets.amounts.loading) : '',
      other: buckets.amounts.other > 0 ? String(buckets.amounts.other) : '',
    });
    setDraftNotes({ ...buckets.notes });
    setIsDirty(false);
    setSaveError(null);
  };

  useEffect(() => {
    loadDraftFromBuckets(savedBuckets);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lorry.id, activeTripId]);

  const urgentReminderCount = useMemo(() => {
    const odo =
      typeof lorry.odometerReadingKm === 'number' && lorry.odometerReadingKm > 0
        ? lorry.odometerReadingKm
        : undefined;
    return MaintenanceService.getReminders(lorry.id).filter((r) => {
      const st = deriveReminderStatus(r, odo);
      return st === 'OVERDUE' || st === 'DUE_SOON';
    }).length;
  }, [lorry.id, lorry.odometerReadingKm, tick]);

  const parsedDraftAmounts = useMemo(
    () => ({
      repairs: Math.max(0, round2(Number(draftAmounts.repairs) || 0)),
      service: Math.max(0, round2(Number(draftAmounts.service) || 0)),
      driver: Math.max(0, round2(Number(draftAmounts.driver) || 0)),
      loading: Math.max(0, round2(Number(draftAmounts.loading) || 0)),
      other: Math.max(0, round2(Number(draftAmounts.other) || 0)),
    }),
    [draftAmounts]
  );

  const runningEnteredTotal = useMemo(
    () =>
      round2(
        parsedDraftAmounts.repairs +
          parsedDraftAmounts.service +
          parsedDraftAmounts.driver +
          parsedDraftAmounts.loading +
          parsedDraftAmounts.other
      ),
    [parsedDraftAmounts]
  );

  // Authoritative financial numbers for the active trip (using draft preview for manual expenses)
  const previewFinancials = useMemo(() => {
    if (!activeStatement) return null;
    const diesel = activeStatement.categoryTotals.diesel;
    const totalExpenses = round2(diesel + runningEnteredTotal);
    const hasRevenue = activeStatement.hasRevenue;
    const revenue = activeStatement.totalRevenue;
    const received = activeStatement.customerReceived;
    const pending = hasRevenue ? round2(Math.max(0, revenue - received)) : 0;
    const netProfit = hasRevenue ? round2(revenue - totalExpenses) : null;
    const cashBalance = hasRevenue ? round2(received - totalExpenses) : null;
    const pctPaid =
      hasRevenue && revenue > 0
        ? Math.min(100, Math.max(0, Math.round((received / revenue) * 100)))
        : 0;

    return {
      diesel,
      totalExpenses,
      hasRevenue,
      revenue,
      received,
      pending,
      netProfit,
      cashBalance,
      pctPaid,
    };
  }, [activeStatement, runningEnteredTotal]);

  const handleAmountChange = (key: CategoryKey, value: string) => {
    setDraftAmounts((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
    setSaveMessage(null);
    setSaveError(null);
  };

  const handleNoteChange = (key: CategoryKey, value: string) => {
    setDraftNotes((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
    setSaveMessage(null);
    setSaveError(null);
  };

  const handleQuickTag = (key: CategoryKey, tag: string) => {
    setDraftNotes((prev) => {
      const current = (prev[key] || '').trim();
      if (!current) return { ...prev, [key]: tag };
      if (current.toLowerCase().includes(tag.toLowerCase())) return prev;
      return { ...prev, [key]: `${current}, ${tag}` };
    });
    setIsDirty(true);
    setSaveMessage(null);
  };

  const handleCancelChanges = () => {
    loadDraftFromBuckets(savedBuckets);
    setSaveMessage(null);
    setSaveError(null);
  };

  /**
   * Persists edited trip expenses through existing MaintenanceService methods.
   * - Updates existing trip-linked records in-place (zero duplicates on repeated saves).
   * - Leaves unchanged categories completely untouched.
   * - Never touches Diesel (owned by FuelReceiptService) or Invoices (owned by InvoiceService).
   */
  const handleSaveTripExpenses = () => {
    if (!activeTrip || !savedBuckets) return;
    setSaveError(null);

    const tripId = activeTrip.id;
    const expenseDate = activeTrip.startDate || todayIso();
    const defaultLocation = activeTrip.destination || activeTrip.startLocation || 'On Route';

    try {
      // 1. Problems & Repairs
      const repairsAmt = parsedDraftAmounts.repairs;
      const repairsNote = draftNotes.repairs.trim();
      if (repairsAmt !== savedBuckets.amounts.repairs || repairsNote !== savedBuckets.notes.repairs) {
        const list = savedBuckets.problems;
        if (list.length === 0) {
          if (repairsAmt > 0) {
            MaintenanceService.addProblem({
              lorryId: lorry.id,
              tripId,
              problemType: inferProblemType(repairsNote),
              description: repairsNote || `Trip ${tripId} repair expense`,
              date: expenseDate,
              location: defaultLocation,
              repairCost: repairsAmt,
              status: 'Completed',
              paymentStatus: 'PAID',
            });
          }
        } else if (list.length === 1) {
          if (repairsAmt > 0) {
            MaintenanceService.updateProblem(list[0].id, {
              repairCost: repairsAmt,
              description: repairsNote || list[0].description,
              problemType: repairsNote ? inferProblemType(repairsNote) : list[0].problemType,
            });
          } else {
            MaintenanceService.deleteProblem(list[0].id);
          }
        } else {
          const restSum = round2(list.slice(1).reduce((s, r) => s + (r.repairCost ?? 0), 0));
          if (repairsAmt === 0) {
            list.forEach((r) => MaintenanceService.deleteProblem(r.id));
          } else if (repairsAmt > restSum) {
            MaintenanceService.updateProblem(list[0].id, {
              repairCost: round2(repairsAmt - restSum),
              description: repairsNote || list[0].description,
            });
          } else if (repairsAmt === restSum) {
            MaintenanceService.deleteProblem(list[0].id);
          } else {
            MaintenanceService.updateProblem(list[0].id, {
              repairCost: repairsAmt,
              description: repairsNote || list[0].description,
            });
            list.slice(1).forEach((r) => MaintenanceService.deleteProblem(r.id));
          }
        }
      }

      // 2. Service & Parts
      const serviceAmt = parsedDraftAmounts.service;
      const serviceNote = draftNotes.service.trim();
      if (serviceAmt !== savedBuckets.amounts.service || serviceNote !== savedBuckets.notes.service) {
        const list = savedBuckets.services;
        if (list.length === 0) {
          if (serviceAmt > 0) {
            MaintenanceService.addService({
              lorryId: lorry.id,
              tripId,
              date: expenseDate,
              odometerKm: lorry.odometerReadingKm || 0,
              serviceCentre: defaultLocation,
              serviceType: serviceNote || 'Trip Service & Parts',
              partsReplaced: [],
              labourCharges: 0,
              totalAmount: serviceAmt,
              paymentStatus: 'PAID',
              notes: serviceNote || undefined,
            });
          }
        } else if (list.length === 1) {
          if (serviceAmt > 0) {
            MaintenanceService.updateService(list[0].id, {
              totalAmount: serviceAmt,
              notes: serviceNote || undefined,
              serviceType: serviceNote || list[0].serviceType,
            });
          } else {
            MaintenanceService.deleteService(list[0].id);
          }
        } else {
          const restSum = round2(list.slice(1).reduce((s, r) => s + r.totalAmount, 0));
          if (serviceAmt === 0) {
            list.forEach((r) => MaintenanceService.deleteService(r.id));
          } else if (serviceAmt > restSum) {
            MaintenanceService.updateService(list[0].id, {
              totalAmount: round2(serviceAmt - restSum),
              notes: serviceNote || list[0].notes,
            });
          } else if (serviceAmt === restSum) {
            MaintenanceService.deleteService(list[0].id);
          } else {
            MaintenanceService.updateService(list[0].id, {
              totalAmount: serviceAmt,
              notes: serviceNote || list[0].notes,
            });
            list.slice(1).forEach((r) => MaintenanceService.deleteService(r.id));
          }
        }
      }

      // 3. Driver Payments
      const driverAmt = parsedDraftAmounts.driver;
      const driverNote = draftNotes.driver.trim();
      if (driverAmt !== savedBuckets.amounts.driver || driverNote !== savedBuckets.notes.driver) {
        const list = savedBuckets.drivers;
        const driverName = activeTrip.driverName || lorry.driverName || 'Assigned Driver';
        if (list.length === 0) {
          if (driverAmt > 0) {
            MaintenanceService.addDriverPayment({
              lorryId: lorry.id,
              tripId,
              driverName,
              date: expenseDate,
              monthlySalary: 0,
              tripAllowance: driverAmt,
              foodAllowance: 0,
              otherEarnings: 0,
              advanceGiven: 0,
              otherDeductions: 0,
              amountPaid: driverAmt,
              paymentMethod: 'Cash',
              notes: driverNote || `Trip ${tripId} driver bata`,
            });
          }
        } else if (list.length === 1) {
          if (driverAmt > 0) {
            MaintenanceService.updateDriverPayment(list[0].id, {
              monthlySalary: 0,
              tripAllowance: driverAmt,
              foodAllowance: 0,
              otherEarnings: 0,
              advanceGiven: 0,
              otherDeductions: 0,
              amountPaid: driverAmt,
              notes: driverNote || list[0].notes,
            });
          } else {
            MaintenanceService.deleteDriverPayment(list[0].id);
          }
        } else {
          const restSum = round2(
            list.slice(1).reduce((s, r) => s + r.amountPaid + r.remainingPayable, 0)
          );
          if (driverAmt === 0) {
            list.forEach((r) => MaintenanceService.deleteDriverPayment(r.id));
          } else if (driverAmt > restSum) {
            const delta = round2(driverAmt - restSum);
            MaintenanceService.updateDriverPayment(list[0].id, {
              monthlySalary: 0,
              tripAllowance: delta,
              foodAllowance: 0,
              otherEarnings: 0,
              advanceGiven: 0,
              otherDeductions: 0,
              amountPaid: delta,
              notes: driverNote || list[0].notes,
            });
          } else if (driverAmt === restSum) {
            MaintenanceService.deleteDriverPayment(list[0].id);
          } else {
            MaintenanceService.updateDriverPayment(list[0].id, {
              monthlySalary: 0,
              tripAllowance: driverAmt,
              foodAllowance: 0,
              otherEarnings: 0,
              advanceGiven: 0,
              otherDeductions: 0,
              amountPaid: driverAmt,
              notes: driverNote || list[0].notes,
            });
            list.slice(1).forEach((r) => MaintenanceService.deleteDriverPayment(r.id));
          }
        }
      }

      // 4. Load & Handling Expenses
      const loadingAmt = parsedDraftAmounts.loading;
      const loadingNote = draftNotes.loading.trim();
      if (loadingAmt !== savedBuckets.amounts.loading || loadingNote !== savedBuckets.notes.loading) {
        const list = savedBuckets.handlings;
        const chargeType = loadingNote.toLowerCase().includes('unload') ? 'Unloading' : 'Loading';
        if (list.length === 0) {
          if (loadingAmt > 0) {
            MaintenanceService.addHandlingCharge({
              lorryId: lorry.id,
              tripId,
              chargeType,
              date: expenseDate,
              location: loadingNote || defaultLocation,
              labourCharges: loadingAmt,
              amount: loadingAmt,
              paymentStatus: 'PAID',
            });
          }
        } else if (list.length === 1) {
          if (loadingAmt > 0) {
            MaintenanceService.updateHandlingCharge(list[0].id, {
              chargeType,
              amount: loadingAmt,
              labourCharges: loadingAmt,
              location: loadingNote || list[0].location,
            });
          } else {
            MaintenanceService.deleteHandlingCharge(list[0].id);
          }
        } else {
          const restSum = round2(list.slice(1).reduce((s, r) => s + r.amount, 0));
          if (loadingAmt === 0) {
            list.forEach((r) => MaintenanceService.deleteHandlingCharge(r.id));
          } else if (loadingAmt > restSum) {
            const delta = round2(loadingAmt - restSum);
            MaintenanceService.updateHandlingCharge(list[0].id, {
              amount: delta,
              labourCharges: delta,
              location: loadingNote || list[0].location,
            });
          } else if (loadingAmt === restSum) {
            MaintenanceService.deleteHandlingCharge(list[0].id);
          } else {
            MaintenanceService.updateHandlingCharge(list[0].id, {
              amount: loadingAmt,
              labourCharges: loadingAmt,
              location: loadingNote || list[0].location,
            });
            list.slice(1).forEach((r) => MaintenanceService.deleteHandlingCharge(r.id));
          }
        }
      }

      // 5. Other Lorry Expenses
      const otherAmt = parsedDraftAmounts.other;
      const otherNote = draftNotes.other.trim();
      if (otherAmt !== savedBuckets.amounts.other || otherNote !== savedBuckets.notes.other) {
        const list = savedBuckets.others;
        if (list.length === 0) {
          if (otherAmt > 0) {
            MaintenanceService.addOtherExpense({
              lorryId: lorry.id,
              tripId,
              expenseCategory: inferOtherCategory(otherNote),
              date: expenseDate,
              location: defaultLocation,
              amount: otherAmt,
              description: otherNote || `Trip ${tripId} other expense`,
              paymentStatus: 'PAID',
            });
          }
        } else if (list.length === 1) {
          if (otherAmt > 0) {
            MaintenanceService.updateOtherExpense(list[0].id, {
              amount: otherAmt,
              description: otherNote || list[0].description,
              expenseCategory: otherNote ? inferOtherCategory(otherNote) : list[0].expenseCategory,
            });
          } else {
            MaintenanceService.deleteOtherExpense(list[0].id);
          }
        } else {
          const restSum = round2(list.slice(1).reduce((s, r) => s + r.amount, 0));
          if (otherAmt === 0) {
            list.forEach((r) => MaintenanceService.deleteOtherExpense(r.id));
          } else if (otherAmt > restSum) {
            MaintenanceService.updateOtherExpense(list[0].id, {
              amount: round2(otherAmt - restSum),
              description: otherNote || list[0].description,
            });
          } else if (otherAmt === restSum) {
            MaintenanceService.deleteOtherExpense(list[0].id);
          } else {
            MaintenanceService.updateOtherExpense(list[0].id, {
              amount: otherAmt,
              description: otherNote || list[0].description,
            });
            list.slice(1).forEach((r) => MaintenanceService.deleteOtherExpense(r.id));
          }
        }
      }

      const storageErr = MaintenanceService.getLastStorageError();
      if (storageErr) {
        setSaveError(storageErr);
      } else {
        setIsDirty(false);
        setSaveMessage(`Saved trip expenses for ${tripId}. Profit & Loss updated.`);
        window.setTimeout(() => setSaveMessage(null), 4000);
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save trip expenses.');
    }
  };

  const handleSelectTrip = (tripId: string) => {
    setSelectedTripId(tripId);
    setSaveMessage(null);
    setSaveError(null);
  };

  return (
    <div className="fleetos-calc-body -mx-1 sm:mx-0 rounded-[16px] bg-[#0E0E11] text-[#E4E1E6] border border-[#353438] p-4 sm:p-6 space-y-6 overflow-x-clip">
      {/* Contextual Top Header */}
      <div className="flex flex-col gap-3 border-b border-[#353438] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#F5B800] text-[#1B1B1E]">
            <Wrench className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C8C5CA]">
              All Services / Maintenance &amp; Trip Expenses
            </p>
            <h1 className="fleetos-calc-headline text-lg sm:text-xl font-bold text-[#E4E1E6] truncate">
              Maintenance &amp; Trip Expenses
            </h1>
          </div>
        </div>

        {/* Selected Vehicle Pill + Trip Expense History CTA */}
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => onOpenSection('history')}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[10px] bg-[#1B1B1E] border border-[#353438] px-3 py-1.5 text-xs font-semibold text-[#E4E1E6] hover:border-[#F5B800] hover:text-[#F5B800] transition-colors"
          >
            <History className="h-4 w-4 text-[#F5B800]" />
            <span>Trip Expense History</span>
          </button>

          <div className="inline-flex items-center gap-2 rounded-full bg-[#1B1B1E] border border-[#353438] px-3.5 py-1.5">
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
      </div>

      {/* Feedback banners */}
      {saveMessage && (
        <div className="flex items-center gap-2 rounded-[12px] border border-[#14532D] bg-[#14532D]/40 px-4 py-3 text-xs font-medium text-[#86EFAC]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{saveMessage}</span>
        </div>
      )}
      {saveError && (
        <div className="flex items-center gap-2 rounded-[12px] border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs font-medium text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* 1. CHOOSE A TRIP */}
      <section
        aria-label="Trip Selection"
        className="rounded-[16px] bg-[#131316] border border-[#353438] p-4 flex flex-col gap-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5 min-w-0">
            <h2 className="fleetos-calc-headline text-base font-semibold text-[#E4E1E6]">
              1. Choose a Trip
            </h2>
            <p className="text-xs text-[#C8C5CA]">
              Select a trip for{' '}
              <span className="fleetos-calc-mono font-semibold text-[#E4E1E6]">
                {lorry.registrationNumber}
              </span>{' '}
              to enter expenses and check profit or loss.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
            <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-semibold text-[#C8C5CA]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#F5B800]" />
              This truck only
            </span>
            {activeTrip && (
              <span
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
                  isDirty
                    ? 'bg-[#78350F] text-[#FDE68A]'
                    : 'bg-[#14532D] text-[#86EFAC]'
                )}
              >
                {isDirty ? (
                  <>
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Unsaved changes</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Saved</span>
                  </>
                )}
              </span>
            )}
          </div>
        </div>

        {lorryTrips.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[#353438] bg-[#1B1B1E] p-6 text-center space-y-1.5">
            <p className="text-sm font-semibold text-[#E4E1E6]">
              No trips recorded for {lorry.registrationNumber}
            </p>
            <p className="text-xs text-[#C8C5CA]">
              Create a trip in Trip Management to log trip-wise maintenance expenses and view Trip
              Profit &amp; Loss.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {tripStatements.map((st) => {
              const isSelected = st.trip.id === activeTripId;
              const liveProfit =
                isSelected && previewFinancials
                  ? previewFinancials.netProfit
                  : st.hasRevenue
                    ? st.netProfit
                    : null;
              const livePending =
                isSelected && previewFinancials
                  ? previewFinancials.pending
                  : st.hasRevenue
                    ? st.customerPending
                    : null;

              return (
                <button
                  key={st.trip.id}
                  type="button"
                  onClick={() => handleSelectTrip(st.trip.id)}
                  className={clsx(
                    'text-left rounded-[12px] p-3 border transition-colors flex flex-col gap-1.5 min-w-0',
                    isSelected
                      ? 'bg-[#1B1B1E] border-[#F5B800]'
                      : 'bg-[#131316] border-[#353438] hover:border-[#F5B800]/60'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={clsx(
                        'fleetos-calc-mono text-[11px] truncate tabular-nums',
                        isSelected ? 'text-[#F5B800] font-bold' : 'text-[#C8C5CA]'
                      )}
                    >
                      {st.trip.id} · {formatIsoDisplay(st.trip.startDate)}
                    </span>
                    {liveProfit !== null ? (
                      <span
                        className={clsx(
                          'fleetos-calc-mono text-xs font-bold tabular-nums shrink-0',
                          liveProfit >= 0 ? 'text-[#86EFAC]' : 'text-[#FFB4AB]'
                        )}
                      >
                        {formatINR2(liveProfit)}
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-[#C8C5CA] shrink-0">
                        No invoice
                      </span>
                    )}
                  </div>

                  <span className="text-sm font-semibold text-[#E4E1E6] truncate">
                    {st.trip.startLocation} → {st.trip.destination}
                  </span>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-xs text-[#C8C5CA] truncate">
                      {st.trip.customerName || st.trip.status}
                    </span>
                    {livePending !== null ? (
                      livePending > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#78350F] text-[#FDE68A] text-[10px] font-semibold tabular-nums shrink-0">
                          Pending {formatINR2(livePending)}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[#14532D] text-[#86EFAC] text-[10px] font-semibold shrink-0">
                          Client Paid
                        </span>
                      )
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-[#2A2A2D] text-[#C8C5CA] text-[10px] font-semibold shrink-0">
                        {st.trip.status}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. MAIN WORKSPACE: SIDE-BY-SIDE EXPENSE ENTRY (Left) + PROFIT & LOSS (Right) */}
      {activeTrip && activeStatement && previewFinancials && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: EXPENSE CATEGORIES WITH SIDE-BY-SIDE AMOUNT INPUT */}
          <section
            aria-label="Trip Expense Entry"
            className="lg:col-span-7 rounded-[16px] bg-[#131316] border border-[#353438] overflow-hidden flex flex-col"
          >
            <div className="p-4 border-b border-[#353438] bg-[#1B1B1E] flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5 min-w-0">
                <h2 className="fleetos-calc-headline text-base sm:text-lg font-bold text-[#E4E1E6]">
                  2. Enter Trip Expenses
                </h2>
                <p className="text-xs text-[#C8C5CA]">
                  Enter amounts for categories that apply to this trip. Diesel is fetched
                  automatically from Fuel History.
                </p>
              </div>
              <span className="fleetos-calc-mono text-lg font-bold text-[#F5B800] tabular-nums shrink-0">
                {formatINR2(runningEnteredTotal)}
              </span>
            </div>

            <div className="divide-y divide-[#353438]">
              {EXPENSE_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                return (
                  <div key={cat.key} className="p-4 flex flex-col gap-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-[10px] bg-[#1B1B1E] border border-[#353438] flex items-center justify-center text-[#F5B800] shrink-0">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-sm font-semibold text-[#E4E1E6]">{cat.title}</span>
                          <span className="text-xs text-[#C8C5CA]">{cat.subtitle}</span>
                        </div>
                      </div>

                      <div className="relative flex items-center shrink-0 self-end sm:self-center">
                        <span className="absolute left-3 fleetos-calc-mono text-xs text-[#C8C5CA] pointer-events-none">
                          ₹
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="50"
                          aria-label={`${cat.title} amount in rupees`}
                          value={draftAmounts[cat.key]}
                          onChange={(e) => handleAmountChange(cat.key, e.target.value)}
                          placeholder="0"
                          className="w-36 text-right rounded-[10px] bg-[#1B1B1E] border border-[#353438] pl-7 pr-3 py-2 fleetos-calc-mono text-base font-bold text-[#F5B800] tabular-nums placeholder:text-[#9C8F78] focus:border-[#F5B800] focus:outline-none focus:ring-1 focus:ring-[#F5B800]"
                        />
                      </div>
                    </div>

                    {/* Quick Tags + Optional Note */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pl-0 sm:pl-12">
                      <div className="flex flex-wrap items-center gap-1">
                        {cat.quickTags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => handleQuickTag(cat.key, tag)}
                            className="px-2 py-0.5 rounded-[6px] bg-[#1B1B1E] border border-[#353438] text-[11px] font-semibold text-[#C8C5CA] hover:border-[#F5B800] hover:text-[#E4E1E6] transition-colors"
                          >
                            {tag}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={draftNotes[cat.key]}
                        onChange={(e) => handleNoteChange(cat.key, e.target.value)}
                        placeholder="Add note (optional)..."
                        aria-label={`${cat.title} note`}
                        className="flex-1 min-w-[140px] rounded-[8px] bg-[#1B1B1E] border border-[#353438] px-2.5 py-1.5 text-xs text-[#E4E1E6] placeholder:text-[#9C8F78] focus:border-[#F5B800] focus:outline-none focus:ring-1 focus:ring-[#F5B800]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Save / Cancel Action Bar */}
            <div className="p-4 border-t border-[#353438] bg-[#1B1B1E] flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={handleCancelChanges}
                disabled={!isDirty}
                className="min-h-[40px] px-4 py-2 rounded-[10px] bg-[#131316] border border-[#353438] text-xs font-semibold text-[#E4E1E6] hover:border-[#F5B800] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                Cancel Changes
              </button>
              <button
                type="button"
                onClick={handleSaveTripExpenses}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 px-5 py-2 rounded-[10px] bg-[#F5B800] text-xs font-bold text-[#1B1B1E] hover:bg-[#e0a800] transition-colors"
              >
                <Save className="h-4 w-4" />
                <span>Save Trip Expenses</span>
              </button>
            </div>
          </section>

          {/* RIGHT: AUTHORITATIVE TRIP PROFIT & LOSS SUMMARY */}
          <aside
            aria-label="Trip Financial Summary"
            className="lg:col-span-5 rounded-[16px] bg-[#131316] border border-[#353438] overflow-hidden lg:sticky lg:top-6"
          >
            <div className="p-4 border-b border-[#353438] bg-[#1B1B1E] flex items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F5B800]">
                  3. Trip Profit &amp; Loss
                </span>
                <h2 className="fleetos-calc-headline text-base font-bold text-[#E4E1E6] truncate">
                  {activeTrip.startLocation} → {activeTrip.destination}
                </h2>
              </div>
              <span className="fleetos-calc-mono text-xs text-[#C8C5CA] shrink-0 tabular-nums">
                {activeTrip.id} · {formatIsoDisplay(activeTrip.startDate)}
              </span>
            </div>

            <div className="p-4 flex flex-col gap-4">
              {/* Prominent Net Trip Profit / Loss */}
              {previewFinancials.hasRevenue && previewFinancials.netProfit !== null ? (
                <div
                  className={clsx(
                    'rounded-[12px] border border-[#353438] p-4 flex items-center justify-between gap-3',
                    previewFinancials.netProfit >= 0 ? 'bg-[#14532D]' : 'bg-[#93000A]'
                  )}
                >
                  <div className="flex flex-col gap-0.5">
                    <span
                      className={clsx(
                        'text-xs font-semibold',
                        previewFinancials.netProfit >= 0 ? 'text-[#86EFAC]' : 'text-[#FFDAD6]'
                      )}
                    >
                      {previewFinancials.netProfit >= 0 ? 'Net Trip Profit' : 'Net Trip Loss'}
                    </span>
                    <span className="text-xs text-[#E4E1E6]/80">
                      Trip revenue minus total expenses
                    </span>
                  </div>
                  <span
                    className={clsx(
                      'fleetos-calc-mono text-xl sm:text-[22px] font-bold tabular-nums shrink-0',
                      previewFinancials.netProfit >= 0 ? 'text-[#86EFAC]' : 'text-[#FFDAD6]'
                    )}
                  >
                    {formatINR2(previewFinancials.netProfit)}
                  </span>
                </div>
              ) : (
                <div className="rounded-[12px] border border-[#353438] bg-[#1B1B1E] p-4 flex items-center justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-semibold text-[#FDE68A]">
                      Net Profit Unavailable
                    </span>
                    <span className="text-xs text-[#C8C5CA]">
                      No freight invoice recorded for {activeTrip.id} yet.
                    </span>
                  </div>
                  <span className="fleetos-calc-mono text-base font-bold text-[#C8C5CA] shrink-0">
                    —
                  </span>
                </div>
              )}

              {/* Authoritative Client Revenue & Payment (Read-only from InvoiceService) */}
              <div className="rounded-[12px] bg-[#1B1B1E] border border-[#353438] p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-semibold text-[#E4E1E6]">
                      Client Revenue &amp; Payment
                    </span>
                    <span className="text-xs text-[#C8C5CA] truncate">
                      {activeStatement.invoices[0]?.client ||
                        activeTrip.customerName ||
                        'From Invoice records'}
                    </span>
                  </div>
                  {previewFinancials.hasRevenue ? (
                    previewFinancials.pending === 0 ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#14532D] text-[#86EFAC] text-[11px] font-semibold shrink-0">
                        Settled
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#78350F] text-[#FDE68A] text-[11px] font-semibold shrink-0">
                        Pending ({100 - previewFinancials.pctPaid}%)
                      </span>
                    )
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#2A2A2D] text-[#C8C5CA] text-[11px] font-semibold shrink-0">
                      No Invoice
                    </span>
                  )}
                </div>

                {previewFinancials.hasRevenue && (
                  <div className="w-full h-2 rounded-full bg-[#131316] border border-[#353438] overflow-hidden">
                    <div
                      className="h-full bg-[#86EFAC] rounded-full transition-all"
                      style={{ width: `${previewFinancials.pctPaid}%` }}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-[8px] bg-[#131316] border border-[#353438] px-3 py-2 flex flex-col gap-0.5">
                    <span className="text-[11px] font-semibold text-[#C8C5CA]">
                      Trip Revenue / Fare
                    </span>
                    <span className="fleetos-calc-mono text-sm font-bold text-[#E4E1E6] tabular-nums">
                      {previewFinancials.hasRevenue
                        ? formatINR2(previewFinancials.revenue)
                        : 'Unavailable'}
                    </span>
                  </div>
                  <div className="rounded-[8px] bg-[#131316] border border-[#353438] px-3 py-2 flex flex-col gap-0.5">
                    <span className="text-[11px] font-semibold text-[#C8C5CA]">
                      Client Payment Received
                    </span>
                    <span className="fleetos-calc-mono text-sm font-bold text-[#86EFAC] tabular-nums">
                      {previewFinancials.hasRevenue
                        ? formatINR2(previewFinancials.received)
                        : 'Unavailable'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#353438]">
                  <span className="text-xs font-semibold text-[#FDE68A]">
                    Pending Client Payment
                  </span>
                  <span
                    className={clsx(
                      'fleetos-calc-mono text-sm font-bold tabular-nums',
                      previewFinancials.hasRevenue
                        ? previewFinancials.pending === 0
                          ? 'text-[#86EFAC]'
                          : 'text-[#FDE68A]'
                        : 'text-[#C8C5CA]'
                    )}
                  >
                    {previewFinancials.hasRevenue
                      ? previewFinancials.pending === 0
                        ? '₹0.00 (Settled)'
                        : formatINR2(previewFinancials.pending)
                      : 'Unavailable'}
                  </span>
                </div>
              </div>

              {/* All Trip Expenses Breakdown (Zero Double Counting) */}
              <div className="flex flex-col gap-2 text-sm">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#C8C5CA]">
                  All Trip Expenses
                </span>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#C8C5CA]">Diesel (from Fuel History)</span>
                  <span className="fleetos-calc-mono text-xs text-[#E4E1E6] tabular-nums">
                    {formatINR2(previewFinancials.diesel)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#C8C5CA]">Problems &amp; Repairs</span>
                  <span className="fleetos-calc-mono text-xs text-[#E4E1E6] tabular-nums">
                    {formatINR2(parsedDraftAmounts.repairs)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#C8C5CA]">Service &amp; Parts</span>
                  <span className="fleetos-calc-mono text-xs text-[#E4E1E6] tabular-nums">
                    {formatINR2(parsedDraftAmounts.service)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#C8C5CA]">Driver Payments</span>
                  <span className="fleetos-calc-mono text-xs text-[#E4E1E6] tabular-nums">
                    {formatINR2(parsedDraftAmounts.driver)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#C8C5CA]">Load &amp; Handling Expenses</span>
                  <span className="fleetos-calc-mono text-xs text-[#E4E1E6] tabular-nums">
                    {formatINR2(parsedDraftAmounts.loading)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#C8C5CA]">Other Lorry Expenses</span>
                  <span className="fleetos-calc-mono text-xs text-[#E4E1E6] tabular-nums">
                    {formatINR2(parsedDraftAmounts.other)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#353438]">
                  <span className="text-xs font-semibold text-[#E4E1E6]">Total Trip Expenses</span>
                  <span className="fleetos-calc-mono text-base font-bold text-[#F5B800] tabular-nums">
                    {formatINR2(previewFinancials.totalExpenses)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-[#C8C5CA]">Cash Received − Expenses</span>
                  <span
                    className={clsx(
                      'fleetos-calc-mono text-xs font-bold tabular-nums',
                      previewFinancials.cashBalance === null
                        ? 'text-[#C8C5CA]'
                        : previewFinancials.cashBalance >= 0
                          ? 'text-[#86EFAC]'
                          : 'text-[#FFB4AB]'
                    )}
                  >
                    {previewFinancials.cashBalance !== null
                      ? formatINR2(previewFinancials.cashBalance)
                      : 'Unavailable'}
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Subtle Secondary Maintenance Tools Bar (preserves access to existing Reminders & Reports) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#353438] pt-4 text-xs">
        <span className="text-[#C8C5CA]">
          Additional tools for <span className="fleetos-calc-mono text-[#E4E1E6]">{lorry.registrationNumber}</span>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenSection('reminders')}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#353438] bg-[#131316] px-3 py-1.5 text-xs font-semibold text-[#E4E1E6] hover:border-[#F5B800] transition-colors"
          >
            <Bell className="h-3.5 w-3.5 text-[#F5B800]" />
            <span>Reminders</span>
            {urgentReminderCount > 0 && (
              <span className="rounded-full bg-[#78350F] px-1.5 py-0.5 text-[10px] font-bold text-[#FDE68A]">
                {urgentReminderCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onOpenSection('cost-reports')}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#353438] bg-[#131316] px-3 py-1.5 text-xs font-semibold text-[#E4E1E6] hover:border-[#F5B800] transition-colors"
          >
            <BarChart3 className="h-3.5 w-3.5 text-[#F5B800]" />
            <span>Cost Reports</span>
          </button>
        </div>
      </div>
    </div>
  );
};
