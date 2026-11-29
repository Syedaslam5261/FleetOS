import {
  DriverPaymentRecord,
  HandlingChargeRecord,
  LoadDetailRecord,
  MaintenanceReminderRecord,
  MaintenanceReminderStatus,
  OtherExpenseRecord,
  ProblemRecord,
  ServicePartRecord,
} from '../types/maintenance';
import {
  createVersionedStorage,
  DEMO_OWNER_ID,
  ensureOwnerId,
  stripLargeDataUrl,
} from '../utils/storageAdapter';

type Listener = () => void;

const round2 = (n: number) => Math.round(n * 100) / 100;

const DUE_SOON_DAYS = 14;
const DUE_SOON_KM = 1000;

/**
 * Derives live reminder status strictly from dueDate and provided currentOdometerKm.
 * Never invents or guesses odometer readings when unavailable.
 */
export function deriveReminderStatus(
  reminder: Pick<MaintenanceReminderRecord, 'status' | 'completedAt' | 'dueDate' | 'dueOdometerKm'>,
  currentOdometerKm?: number,
  referenceDateIso?: string
): MaintenanceReminderStatus {
  if (reminder.completedAt || reminder.status === 'COMPLETED') {
    return 'COMPLETED';
  }

  let dateLevel: 0 | 1 | 2 = 0; // 0 = UPCOMING, 1 = DUE_SOON, 2 = OVERDUE
  if (reminder.dueDate) {
    const todayStr = (referenceDateIso || new Date().toISOString()).slice(0, 10);
    const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
    const dueMs = Date.parse(`${reminder.dueDate}T00:00:00Z`);
    if (Number.isFinite(todayMs) && Number.isFinite(dueMs)) {
      const diffDays = Math.floor((dueMs - todayMs) / (1000 * 60 * 60 * 24));
      if (diffDays < 0) dateLevel = 2;
      else if (diffDays <= DUE_SOON_DAYS) dateLevel = 1;
    }
  }

  let odoLevel: 0 | 1 | 2 = 0;
  if (
    typeof reminder.dueOdometerKm === 'number' &&
    Number.isFinite(reminder.dueOdometerKm) &&
    reminder.dueOdometerKm > 0 &&
    typeof currentOdometerKm === 'number' &&
    Number.isFinite(currentOdometerKm) &&
    currentOdometerKm > 0
  ) {
    const remainingKm = reminder.dueOdometerKm - currentOdometerKm;
    if (remainingKm <= 0) odoLevel = 2;
    else if (remainingKm <= DUE_SOON_KM) odoLevel = 1;
  }

  const level = Math.max(dateLevel, odoLevel);
  if (level === 2) return 'OVERDUE';
  if (level === 1) return 'DUE_SOON';
  return 'UPCOMING';
}

/**
 * Exact Driver Payment calculation rules:
 * Total Earnings = Salary + Trip Allowance + Food Allowance + Other Earnings
 * Remaining Payable = Total Earnings - Advances - Deductions - Payments Already Made
 */
export function calculateDriverPaymentTotals(input: {
  monthlySalary: number;
  tripAllowance: number;
  foodAllowance: number;
  otherEarnings: number;
  advanceGiven: number;
  otherDeductions: number;
  amountPaid: number;
}) {
  const totalEarnings = round2(
    input.monthlySalary + input.tripAllowance + input.foodAllowance + input.otherEarnings
  );
  const netPayableBeforePayment = round2(
    totalEarnings - input.advanceGiven - input.otherDeductions
  );
  const remainingPayable = round2(Math.max(0, netPayableBeforePayment - input.amountPaid));
  return { totalEarnings, remainingPayable };
}

const nowIso = '2026-11-26T10:00:00.000Z';

const SEED_PROBLEMS: ProblemRecord[] = [
  {
    id: 'PRB-2026-001',
    lorryId: 'LR-001',
    category: 'REPAIR',
    problemType: 'Brake problem',
    description: 'Air brake pressure dropping near Kolhapur ghat section; rear brake liner worn out.',
    date: '2026-11-24',
    location: 'Kolhapur Bypass, NH-48, MH',
    workshopName: 'Shree Ganesh Heavy Truck Works',
    repairCost: 6800,
    status: 'Completed',
    paymentStatus: 'PAID',
    tripId: 'TRP-2026-101',
    createdAt: '2026-11-24T12:30:00.000Z',
    updatedAt: '2026-11-24T17:00:00.000Z',
  },
  {
    id: 'PRB-2026-002',
    lorryId: 'LR-001',
    category: 'REPAIR',
    problemType: 'Tyre problem',
    description: 'Rear left outer tyre side-wall bulge noticed during check at Tumakuru.',
    date: '2026-11-25',
    location: 'Tumakuru, NH-48, Karnataka',
    workshopName: 'Highway MRF Tyre Care',
    repairCost: null, // Unknown cost while pending!
    status: 'Pending',
    paymentStatus: 'UNPAID',
    tripId: 'TRP-2026-101',
    createdAt: '2026-11-25T15:00:00.000Z',
    updatedAt: '2026-11-25T15:00:00.000Z',
  },
  {
    id: 'PRB-2026-003',
    lorryId: 'LR-001',
    category: 'REPAIR',
    problemType: 'Electrical problem',
    description: 'Alternator belt loose causing battery warning light on Pune–Hyderabad run.',
    date: '2026-11-17',
    location: 'Solapur Highway, MH',
    workshopName: 'National Auto Electricals',
    repairCost: 2450,
    status: 'Completed',
    paymentStatus: 'PAID',
    tripId: 'TRP-2026-098',
    createdAt: '2026-11-17T10:00:00.000Z',
    updatedAt: '2026-11-17T13:00:00.000Z',
  },
  {
    id: 'PRB-2026-004',
    lorryId: 'LR-002',
    category: 'REPAIR',
    problemType: 'Clutch problem',
    description: 'Clutch pedal slipping under full load near Vapi.',
    date: '2026-11-24',
    location: 'Vapi Industrial Area, Gujarat',
    workshopName: 'Gujarat Leyland Workshop',
    repairCost: 11500,
    status: 'In Progress',
    paymentStatus: 'UNPAID',
    tripId: 'TRP-2026-204',
    createdAt: '2026-11-24T11:00:00.000Z',
    updatedAt: '2026-11-25T09:00:00.000Z',
  },
  {
    id: 'PRB-2026-005',
    lorryId: 'LR-003',
    category: 'REPAIR',
    problemType: 'Engine problem',
    description: 'Coolant hose leak and overheating warning near Hosur.',
    date: '2026-11-23',
    location: 'Hosur NH-44, TN',
    workshopName: 'BharatBenz Authorised Workshop, Peenya',
    repairCost: 14200,
    status: 'In Progress',
    paymentStatus: 'UNPAID',
    tripId: 'TRP-2026-305',
    createdAt: nowIso,
    updatedAt: nowIso,
  },
  // Illustrative Demo Maintenance Record for LR-010 (AP 28 TX 9012)
  {
    id: 'PRB-DEMO-010',
    lorryId: 'LR-010',
    category: 'REPAIR',
    problemType: 'Brake problem',
    description: 'Demo: Scheduled air brake chamber inspection and lining replacement at Vijayawada service yard.',
    date: '2026-11-28',
    location: 'Autonagar Service Yard, Vijayawada',
    workshopName: 'BharatBenz Authorised Service, Vijayawada',
    repairCost: 8500,
    status: 'In Progress',
    paymentStatus: 'UNPAID',
    createdAt: '2026-11-28T08:30:00.000Z',
    updatedAt: '2026-11-28T08:30:00.000Z',
  },
];

const SEED_REMINDERS: MaintenanceReminderRecord[] = [
  {
    id: 'REM-DEMO-010A',
    lorryId: 'LR-010',
    category: 'REMINDER',
    title: '70,000 km Periodic Engine Oil & Filter Service',
    reminderType: 'Oil Change',
    dueDate: '2026-12-08',
    dueOdometerKm: 70000,
    status: 'DUE_SOON',
    notes: 'Demo reminder — schedule oil change once brake work completes.',
    isDemoSeed: true,
    createdAt: '2026-11-28T08:30:00.000Z',
    updatedAt: '2026-11-28T08:30:00.000Z',
  },
  {
    id: 'REM-DEMO-010B',
    lorryId: 'LR-010',
    category: 'REMINDER',
    title: 'Front Axle Tyre Rotation & Wheel Alignment',
    reminderType: 'Tyres',
    dueDate: '2026-11-20',
    dueOdometerKm: 68500,
    status: 'OVERDUE',
    notes: 'Demo reminder — overdue by date and odometer reading.',
    isDemoSeed: true,
    createdAt: '2026-11-10T09:00:00.000Z',
    updatedAt: '2026-11-10T09:00:00.000Z',
  },
  {
    id: 'REM-DEMO-001A',
    lorryId: 'LR-001',
    category: 'REMINDER',
    title: 'Periodic 150,000 km Preventive Service',
    reminderType: 'Service',
    dueDate: '2027-02-08',
    dueOdometerKm: 150500,
    status: 'UPCOMING',
    notes: 'Demo reminder linked to next scheduled service interval.',
    isDemoSeed: true,
    createdAt: '2026-11-08T14:00:00.000Z',
    updatedAt: '2026-11-08T14:00:00.000Z',
  },
];

const SEED_SERVICES: ServicePartRecord[] = [
  {
    id: 'SRV-2026-001',
    lorryId: 'LR-001',
    category: 'SERVICE',
    date: '2026-11-08',
    odometerKm: 140500,
    serviceCentre: 'Tata Authorised Commercial Service, Pune',
    serviceType: 'Periodic 140,000 km Service',
    partsReplaced: ['Engine oil', 'Oil filter', 'Air filter', 'Brake pads'],
    labourCharges: 3200,
    totalAmount: 16400,
    nextServiceDate: '2027-02-08',
    nextServiceKm: 150500,
    paymentStatus: 'PAID',
    createdAt: '2026-11-08T14:00:00.000Z',
    updatedAt: '2026-11-08T14:00:00.000Z',
  },
  {
    id: 'SRV-2026-002',
    lorryId: 'LR-002',
    category: 'SERVICE',
    date: '2026-11-10',
    odometerKm: 97200,
    serviceCentre: 'Ashok Leyland Service, Surat',
    serviceType: 'Regular Engine & Filter Service',
    partsReplaced: ['Engine oil', 'Oil filter', 'Air filter'],
    labourCharges: 2400,
    totalAmount: 11800,
    nextServiceDate: '2027-02-10',
    nextServiceKm: 107200,
    paymentStatus: 'PAID',
    createdAt: '2026-11-10T11:00:00.000Z',
    updatedAt: '2026-11-10T11:00:00.000Z',
  },
];

const SEED_DRIVER_PAYMENTS: DriverPaymentRecord[] = [
  {
    id: 'DPY-2026-001',
    lorryId: 'LR-001',
    category: 'DRIVER_PAYMENT',
    driverName: 'Sukhwinder Singh',
    date: '2026-11-25',
    monthlySalary: 22000,
    tripAllowance: 4500,
    foodAllowance: 2500,
    otherEarnings: 0,
    advanceGiven: 5000,
    otherDeductions: 0,
    amountPaid: 18000,
    totalEarnings: 29000,
    remainingPayable: 6000,
    paymentMethod: 'Bank Transfer',
    paymentStatus: 'UNPAID',
    tripId: 'TRP-2026-101',
    notes: 'November salary + Mumbai-Bengaluru trip bata (₹6,000 balance pending on delivery)',
    createdAt: '2026-11-25T10:00:00.000Z',
    updatedAt: '2026-11-25T10:00:00.000Z',
  },
  {
    id: 'DPY-2026-002',
    lorryId: 'LR-001',
    category: 'DRIVER_PAYMENT',
    driverName: 'Sukhwinder Singh',
    date: '2026-10-30',
    monthlySalary: 22000,
    tripAllowance: 4000,
    foodAllowance: 2000,
    otherEarnings: 0,
    advanceGiven: 3000,
    otherDeductions: 0,
    amountPaid: 25000,
    totalEarnings: 28000,
    remainingPayable: 0,
    paymentMethod: 'Bank Transfer',
    paymentStatus: 'PAID',
    createdAt: '2026-10-30T16:00:00.000Z',
    updatedAt: '2026-10-30T16:00:00.000Z',
  },
  {
    id: 'DPY-2026-003',
    lorryId: 'LR-002',
    category: 'DRIVER_PAYMENT',
    driverName: 'Rajesh Sharma',
    date: '2026-11-24',
    monthlySalary: 20000,
    tripAllowance: 3000,
    foodAllowance: 2000,
    otherEarnings: 0,
    advanceGiven: 2000,
    otherDeductions: 0,
    amountPaid: 23000,
    totalEarnings: 25000,
    remainingPayable: 0,
    paymentMethod: 'UPI',
    paymentStatus: 'PAID',
    tripId: 'TRP-2026-204',
    createdAt: '2026-11-24T18:00:00.000Z',
    updatedAt: '2026-11-24T18:00:00.000Z',
  },
];

const SEED_LOAD_DETAILS: LoadDetailRecord[] = [
  {
    id: 'LOD-2026-001',
    lorryId: 'LR-001',
    category: 'LOAD_DETAIL',
    tripId: 'TRP-2026-101',
    goodsType: 'FMCG Packaged Cartons',
    quantity: '480 Cartons',
    weightTonnes: 24.5,
    pickupLocation: 'Bhiwandi Logistics Park, Mumbai',
    destination: 'Nelamangala Hub, Bengaluru',
    customerName: 'Reliance Retail Supply Chain',
    date: '2026-11-23',
    createdAt: '2026-11-23T07:00:00.000Z',
    updatedAt: '2026-11-23T07:00:00.000Z',
  },
  {
    id: 'LOD-2026-002',
    lorryId: 'LR-002',
    category: 'LOAD_DETAIL',
    tripId: 'TRP-2026-204',
    goodsType: 'Textile Rolls',
    quantity: '320 Bales',
    weightTonnes: 16.0,
    pickupLocation: 'Pandesara GIDC, Surat',
    destination: 'Kalamboli Warehouse, Navi Mumbai',
    customerName: 'Arvind Textiles Ltd',
    date: '2026-11-24',
    createdAt: '2026-11-24T08:00:00.000Z',
    updatedAt: '2026-11-24T08:00:00.000Z',
  },
];

const SEED_HANDLING: HandlingChargeRecord[] = [
  {
    id: 'HND-2026-001',
    lorryId: 'LR-001',
    category: 'HANDLING',
    chargeType: 'Loading',
    date: '2026-11-23',
    location: 'Bhiwandi Logistics Park, Mumbai',
    labourCharges: 1800,
    amount: 2400,
    paymentStatus: 'PAID',
    tripId: 'TRP-2026-101',
    createdAt: '2026-11-23T08:00:00.000Z',
    updatedAt: '2026-11-23T08:00:00.000Z',
  },
  {
    id: 'HND-2026-002',
    lorryId: 'LR-001',
    category: 'HANDLING',
    chargeType: 'Unloading',
    date: '2026-11-26',
    location: 'Nelamangala Hub, Bengaluru',
    labourCharges: 1600,
    amount: 2100,
    paymentStatus: 'UNPAID',
    tripId: 'TRP-2026-101',
    createdAt: '2026-11-26T09:00:00.000Z',
    updatedAt: '2026-11-26T09:00:00.000Z',
  },
  {
    id: 'HND-2026-003',
    lorryId: 'LR-002',
    category: 'HANDLING',
    chargeType: 'Loading',
    date: '2026-11-24',
    location: 'Pandesara GIDC, Surat',
    labourCharges: 1200,
    amount: 1600,
    paymentStatus: 'PAID',
    tripId: 'TRP-2026-204',
    createdAt: '2026-11-24T09:00:00.000Z',
    updatedAt: '2026-11-24T09:00:00.000Z',
  },
];

const SEED_OTHER_EXPENSES: OtherExpenseRecord[] = [
  {
    id: 'OEX-2026-001',
    lorryId: 'LR-001',
    category: 'OTHER_EXPENSE',
    expenseCategory: 'Toll charges',
    date: '2026-11-24',
    location: 'NH-48 Mumbai–Bengaluru Corridor',
    amount: 4650,
    description: 'FASTag highway tolls across Maharashtra & Karnataka plazas',
    paymentStatus: 'PAID',
    tripId: 'TRP-2026-101',
    createdAt: '2026-11-24T20:00:00.000Z',
    updatedAt: '2026-11-24T20:00:00.000Z',
  },
  {
    id: 'OEX-2026-002',
    lorryId: 'LR-001',
    category: 'OTHER_EXPENSE',
    expenseCategory: 'Parking',
    date: '2026-11-25',
    location: 'Tumakuru Transport Yard',
    amount: 450,
    description: 'Overnight secure truck yard parking',
    paymentStatus: 'PAID',
    tripId: 'TRP-2026-101',
    createdAt: '2026-11-25T21:00:00.000Z',
    updatedAt: '2026-11-25T21:00:00.000Z',
  },
  {
    id: 'OEX-2026-003',
    lorryId: 'LR-001',
    category: 'OTHER_EXPENSE',
    expenseCategory: 'Truck washing',
    date: '2026-11-19',
    location: 'Nigdi Yard, Pune',
    amount: 800,
    description: 'Full body and chassis wash after Hyderabad trip',
    paymentStatus: 'PAID',
    tripId: 'TRP-2026-098',
    createdAt: '2026-11-19T18:00:00.000Z',
    updatedAt: '2026-11-19T18:00:00.000Z',
  },
  {
    id: 'OEX-2026-004',
    lorryId: 'LR-002',
    category: 'OTHER_EXPENSE',
    expenseCategory: 'Permits',
    date: '2026-11-24',
    location: 'Gujarat–Maharashtra Border Checkpost',
    amount: 1200,
    description: 'State entry permit renewal fee',
    paymentStatus: 'PAID',
    tripId: 'TRP-2026-204',
    createdAt: '2026-11-24T12:00:00.000Z',
    updatedAt: '2026-11-24T12:00:00.000Z',
  },
];

interface MaintenanceStoreSnapshot {
  problems: ProblemRecord[];
  services: ServicePartRecord[];
  driverPayments: DriverPaymentRecord[];
  loadDetails: LoadDetailRecord[];
  handlingCharges: HandlingChargeRecord[];
  otherExpenses: OtherExpenseRecord[];
  reminders?: MaintenanceReminderRecord[];
  seq: number;
}

const maintenanceStorage = createVersionedStorage<MaintenanceStoreSnapshot>({
  key: 'fleetos_maintenance_v1',
  version: 1,
  validate: (data): data is MaintenanceStoreSnapshot =>
    !!data &&
    typeof data === 'object' &&
    Array.isArray((data as MaintenanceStoreSnapshot).problems) &&
    Array.isArray((data as MaintenanceStoreSnapshot).services) &&
    Array.isArray((data as MaintenanceStoreSnapshot).driverPayments) &&
    Array.isArray((data as MaintenanceStoreSnapshot).loadDetails) &&
    Array.isArray((data as MaintenanceStoreSnapshot).handlingCharges) &&
    Array.isArray((data as MaintenanceStoreSnapshot).otherExpenses),
  migrate: (oldData) => {
    if (!oldData || typeof oldData !== 'object') return null;
    const s = oldData as Partial<MaintenanceStoreSnapshot>;
    if (!Array.isArray(s.problems)) return null;
    return {
      problems: ensureOwnerId(s.problems, DEMO_OWNER_ID),
      services: ensureOwnerId(Array.isArray(s.services) ? s.services : [], DEMO_OWNER_ID),
      driverPayments: ensureOwnerId(Array.isArray(s.driverPayments) ? s.driverPayments : [], DEMO_OWNER_ID),
      loadDetails: ensureOwnerId(Array.isArray(s.loadDetails) ? s.loadDetails : [], DEMO_OWNER_ID),
      handlingCharges: ensureOwnerId(Array.isArray(s.handlingCharges) ? s.handlingCharges : [], DEMO_OWNER_ID),
      otherExpenses: ensureOwnerId(Array.isArray(s.otherExpenses) ? s.otherExpenses : [], DEMO_OWNER_ID),
      reminders: ensureOwnerId(Array.isArray(s.reminders) ? s.reminders : [], DEMO_OWNER_ID),
      seq: typeof s.seq === 'number' && s.seq >= 100 ? s.seq : 200,
    };
  },
  sanitizeBeforeSave: (snap) => ({
    ...snap,
    problems: snap.problems.map((p) => ({
      ...p,
      attachmentDataUrl: stripLargeDataUrl(p.attachmentDataUrl),
    })),
    handlingCharges: snap.handlingCharges.map((h) => ({
      ...h,
      attachmentDataUrl: stripLargeDataUrl(h.attachmentDataUrl),
    })),
    otherExpenses: snap.otherExpenses.map((o) => ({
      ...o,
      attachmentDataUrl: stripLargeDataUrl(o.attachmentDataUrl),
    })),
  }),
});

/**
 * Reactive persistent store for Maintenance & Lorry Cost Management.
 * Every record is strictly scoped by `ownerId` + `lorryId` with unique monotonic IDs.
 */
class MaintenanceServiceClass {
  private problems: ProblemRecord[] = [];
  private services: ServicePartRecord[] = [];
  private driverPayments: DriverPaymentRecord[] = [];
  private loadDetails: LoadDetailRecord[] = [];
  private handlingCharges: HandlingChargeRecord[] = [];
  private otherExpenses: OtherExpenseRecord[] = [];
  private reminders: MaintenanceReminderRecord[] = [];
  private listeners: Set<Listener> = new Set();
  private seq = 100;
  private lastStorageError: string | null = null;

  constructor() {
    this.hydrate();
  }

  private hydrate(): void {
    const loaded = maintenanceStorage.load();
    if (loaded.status === 'ok') {
      this.problems = ensureOwnerId(loaded.data.problems, DEMO_OWNER_ID);
      this.services = ensureOwnerId(loaded.data.services, DEMO_OWNER_ID);
      this.driverPayments = ensureOwnerId(loaded.data.driverPayments, DEMO_OWNER_ID);
      this.loadDetails = ensureOwnerId(loaded.data.loadDetails, DEMO_OWNER_ID);
      this.handlingCharges = ensureOwnerId(loaded.data.handlingCharges, DEMO_OWNER_ID);
      this.otherExpenses = ensureOwnerId(loaded.data.otherExpenses, DEMO_OWNER_ID);
      const hasRemindersField = Array.isArray(loaded.data.reminders);
      this.reminders = ensureOwnerId(
        hasRemindersField ? loaded.data.reminders! : [...SEED_REMINDERS],
        DEMO_OWNER_ID
      );
      // Gently seed illustrative LR-010 demo problem only if upgrading from pre-4C storage and LR-010 has none
      let upgraded = !hasRemindersField;
      if (!this.problems.some((p) => p.lorryId === 'LR-010')) {
        const lr010Seed = SEED_PROBLEMS.filter((p) => p.lorryId === 'LR-010');
        if (lr010Seed.length > 0) {
          this.problems = [...ensureOwnerId(lr010Seed, DEMO_OWNER_ID), ...this.problems];
          upgraded = true;
        }
      }
      this.seq = typeof loaded.data.seq === 'number' ? loaded.data.seq : 200;
      this.lastStorageError = null;
      if (upgraded) {
        this.persist();
      }
    } else if (loaded.status === 'corrupted') {
      this.loadDemoSeed();
      this.lastStorageError = loaded.error;
    } else {
      this.loadDemoSeed();
      this.lastStorageError = null;
      this.persist();
    }
  }

  private loadDemoSeed(): void {
    this.problems = ensureOwnerId([...SEED_PROBLEMS], DEMO_OWNER_ID);
    this.services = ensureOwnerId([...SEED_SERVICES], DEMO_OWNER_ID);
    this.driverPayments = ensureOwnerId([...SEED_DRIVER_PAYMENTS], DEMO_OWNER_ID);
    this.loadDetails = ensureOwnerId([...SEED_LOAD_DETAILS], DEMO_OWNER_ID);
    this.handlingCharges = ensureOwnerId([...SEED_HANDLING], DEMO_OWNER_ID);
    this.otherExpenses = ensureOwnerId([...SEED_OTHER_EXPENSES], DEMO_OWNER_ID);
    this.reminders = ensureOwnerId([...SEED_REMINDERS], DEMO_OWNER_ID);
    this.seq = 100;
  }

  private persist(): void {
    const res = maintenanceStorage.save({
      problems: this.problems,
      services: this.services,
      driverPayments: this.driverPayments,
      loadDetails: this.loadDetails,
      handlingCharges: this.handlingCharges,
      otherExpenses: this.otherExpenses,
      reminders: this.reminders,
      seq: this.seq,
    });
    this.lastStorageError = res.ok ? null : (res.error ?? 'Storage error');
  }

  reloadFromStorage(): void {
    this.hydrate();
    this.listeners.forEach((l) => l());
  }

  getLastStorageError(): string | null {
    return this.lastStorageError;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.persist();
    this.listeners.forEach((l) => l());
  }

  private nextId(prefix: string) {
    return `${prefix}-2026-${String(this.seq++).padStart(3, '0')}`;
  }

  // --- Problems & Repairs ---
  getProblems(lorryId: string, ownerId?: string): ProblemRecord[] {
    return this.problems
      .filter((r) => r.lorryId === lorryId && (!ownerId || (r.ownerId ?? DEMO_OWNER_ID) === ownerId))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }

  addProblem(
    data: Omit<ProblemRecord, 'id' | 'category' | 'createdAt' | 'updatedAt'>
  ): ProblemRecord {
    const ts = new Date().toISOString();
    const record: ProblemRecord = {
      ...data,
      id: this.nextId('PRB'),
      ownerId: data.ownerId || DEMO_OWNER_ID,
      category: 'REPAIR',
      repairCost: data.repairCost !== null && Number.isFinite(data.repairCost) ? round2(data.repairCost) : null,
      createdAt: ts,
      updatedAt: ts,
    };
    this.problems.unshift(record);
    this.notify();
    return record;
  }

  updateProblem(
    id: string,
    updates: Partial<Omit<ProblemRecord, 'id' | 'lorryId' | 'category' | 'createdAt'>>
  ): ProblemRecord {
    const idx = this.problems.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Problem record not found.');
    const updated: ProblemRecord = {
      ...this.problems[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.problems[idx] = updated;
    this.notify();
    return updated;
  }

  deleteProblem(id: string): void {
    this.problems = this.problems.filter((p) => p.id !== id);
    this.notify();
  }

  // --- Service & Parts ---
  getServices(lorryId: string, ownerId?: string): ServicePartRecord[] {
    return this.services
      .filter((r) => r.lorryId === lorryId && (!ownerId || (r.ownerId ?? DEMO_OWNER_ID) === ownerId))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  addService(
    data: Omit<ServicePartRecord, 'id' | 'category' | 'createdAt' | 'updatedAt'>
  ): ServicePartRecord {
    const ts = new Date().toISOString();
    const record: ServicePartRecord = {
      ...data,
      id: this.nextId('SRV'),
      ownerId: data.ownerId || DEMO_OWNER_ID,
      category: 'SERVICE',
      labourCharges: round2(data.labourCharges),
      totalAmount: round2(data.totalAmount),
      createdAt: ts,
      updatedAt: ts,
    };
    this.services.unshift(record);
    this.notify();
    return record;
  }

  updateService(
    id: string,
    updates: Partial<Omit<ServicePartRecord, 'id' | 'lorryId' | 'category' | 'createdAt'>>
  ): ServicePartRecord {
    const idx = this.services.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error('Service record not found.');
    const curr = this.services[idx];
    const updated: ServicePartRecord = {
      ...curr,
      ...updates,
      labourCharges:
        updates.labourCharges !== undefined ? round2(updates.labourCharges) : curr.labourCharges,
      totalAmount:
        updates.totalAmount !== undefined ? round2(updates.totalAmount) : curr.totalAmount,
      updatedAt: new Date().toISOString(),
    };
    this.services[idx] = updated;
    this.notify();
    return updated;
  }

  markServicePaid(id: string): ServicePartRecord {
    return this.updateService(id, { paymentStatus: 'PAID' });
  }

  deleteService(id: string): void {
    this.services = this.services.filter((s) => s.id !== id);
    this.notify();
  }

  // --- Driver Payments ---
  getDriverPayments(lorryId: string, ownerId?: string): DriverPaymentRecord[] {
    return this.driverPayments
      .filter((r) => r.lorryId === lorryId && (!ownerId || (r.ownerId ?? DEMO_OWNER_ID) === ownerId))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  addDriverPayment(
    data: Omit<
      DriverPaymentRecord,
      'id' | 'category' | 'totalEarnings' | 'remainingPayable' | 'paymentStatus' | 'createdAt' | 'updatedAt'
    >
  ): DriverPaymentRecord {
    const ts = new Date().toISOString();
    const { totalEarnings, remainingPayable } = calculateDriverPaymentTotals(data);
    const record: DriverPaymentRecord = {
      ...data,
      id: this.nextId('DPY'),
      ownerId: data.ownerId || DEMO_OWNER_ID,
      category: 'DRIVER_PAYMENT',
      totalEarnings,
      remainingPayable,
      paymentStatus: remainingPayable <= 0 ? 'PAID' : 'UNPAID',
      createdAt: ts,
      updatedAt: ts,
    };
    this.driverPayments.unshift(record);
    this.notify();
    return record;
  }

  updateDriverPayment(
    id: string,
    updates: Partial<
      Omit<
        DriverPaymentRecord,
        'id' | 'lorryId' | 'category' | 'totalEarnings' | 'remainingPayable' | 'paymentStatus' | 'createdAt'
      >
    >
  ): DriverPaymentRecord {
    const idx = this.driverPayments.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Driver payment record not found.');
    const curr = this.driverPayments[idx];
    const merged = {
      ...curr,
      ...updates,
    };
    const { totalEarnings, remainingPayable } = calculateDriverPaymentTotals(merged);
    const updated: DriverPaymentRecord = {
      ...merged,
      totalEarnings,
      remainingPayable,
      paymentStatus: remainingPayable <= 0 ? 'PAID' : 'UNPAID',
      updatedAt: new Date().toISOString(),
    };
    this.driverPayments[idx] = updated;
    this.notify();
    return updated;
  }

  settleDriverPayment(id: string): DriverPaymentRecord {
    const idx = this.driverPayments.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Driver payment record not found.');
    const curr = this.driverPayments[idx];
    const updated: DriverPaymentRecord = {
      ...curr,
      amountPaid: round2(curr.amountPaid + curr.remainingPayable),
      remainingPayable: 0,
      paymentStatus: 'PAID',
      updatedAt: new Date().toISOString(),
    };
    this.driverPayments[idx] = updated;
    this.notify();
    return updated;
  }

  deleteDriverPayment(id: string): void {
    this.driverPayments = this.driverPayments.filter((p) => p.id !== id);
    this.notify();
  }

  // --- Load & Handling Expenses ---
  getLoadDetails(lorryId: string, ownerId?: string): LoadDetailRecord[] {
    return this.loadDetails
      .filter((r) => r.lorryId === lorryId && (!ownerId || (r.ownerId ?? DEMO_OWNER_ID) === ownerId))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  addLoadDetail(
    data: Omit<LoadDetailRecord, 'id' | 'category' | 'createdAt' | 'updatedAt'>
  ): LoadDetailRecord {
    const ts = new Date().toISOString();
    const record: LoadDetailRecord = {
      ...data,
      id: this.nextId('LOD'),
      ownerId: data.ownerId || DEMO_OWNER_ID,
      category: 'LOAD_DETAIL',
      createdAt: ts,
      updatedAt: ts,
    };
    this.loadDetails.unshift(record);
    this.notify();
    return record;
  }

  updateLoadDetail(
    id: string,
    updates: Partial<Omit<LoadDetailRecord, 'id' | 'lorryId' | 'category' | 'createdAt'>>
  ): LoadDetailRecord {
    const idx = this.loadDetails.findIndex((l) => l.id === id);
    if (idx === -1) throw new Error('Load detail record not found.');
    const updated: LoadDetailRecord = {
      ...this.loadDetails[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.loadDetails[idx] = updated;
    this.notify();
    return updated;
  }

  deleteLoadDetail(id: string): void {
    this.loadDetails = this.loadDetails.filter((l) => l.id !== id);
    this.notify();
  }

  getHandlingCharges(lorryId: string, ownerId?: string): HandlingChargeRecord[] {
    return this.handlingCharges
      .filter((r) => r.lorryId === lorryId && (!ownerId || (r.ownerId ?? DEMO_OWNER_ID) === ownerId))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  addHandlingCharge(
    data: Omit<HandlingChargeRecord, 'id' | 'category' | 'createdAt' | 'updatedAt'>
  ): HandlingChargeRecord {
    const ts = new Date().toISOString();
    const record: HandlingChargeRecord = {
      ...data,
      id: this.nextId('HND'),
      ownerId: data.ownerId || DEMO_OWNER_ID,
      category: 'HANDLING',
      labourCharges: round2(data.labourCharges),
      amount: round2(data.amount),
      createdAt: ts,
      updatedAt: ts,
    };
    this.handlingCharges.unshift(record);
    this.notify();
    return record;
  }

  updateHandlingCharge(
    id: string,
    updates: Partial<Omit<HandlingChargeRecord, 'id' | 'lorryId' | 'category' | 'createdAt'>>
  ): HandlingChargeRecord {
    const idx = this.handlingCharges.findIndex((h) => h.id === id);
    if (idx === -1) throw new Error('Handling charge record not found.');
    const curr = this.handlingCharges[idx];
    const updated: HandlingChargeRecord = {
      ...curr,
      ...updates,
      labourCharges:
        updates.labourCharges !== undefined ? round2(updates.labourCharges) : curr.labourCharges,
      amount: updates.amount !== undefined ? round2(updates.amount) : curr.amount,
      updatedAt: new Date().toISOString(),
    };
    this.handlingCharges[idx] = updated;
    this.notify();
    return updated;
  }

  markHandlingPaid(id: string): void {
    const idx = this.handlingCharges.findIndex((h) => h.id === id);
    if (idx >= 0) {
      this.handlingCharges[idx] = {
        ...this.handlingCharges[idx],
        paymentStatus: 'PAID',
        updatedAt: new Date().toISOString(),
      };
      this.notify();
    }
  }

  deleteHandlingCharge(id: string): void {
    this.handlingCharges = this.handlingCharges.filter((h) => h.id !== id);
    this.notify();
  }

  // --- Other Lorry Expenses ---
  getOtherExpenses(lorryId: string, ownerId?: string): OtherExpenseRecord[] {
    return this.otherExpenses
      .filter((r) => r.lorryId === lorryId && (!ownerId || (r.ownerId ?? DEMO_OWNER_ID) === ownerId))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  addOtherExpense(
    data: Omit<OtherExpenseRecord, 'id' | 'category' | 'createdAt' | 'updatedAt'>
  ): OtherExpenseRecord {
    const ts = new Date().toISOString();
    const record: OtherExpenseRecord = {
      ...data,
      id: this.nextId('OEX'),
      ownerId: data.ownerId || DEMO_OWNER_ID,
      category: 'OTHER_EXPENSE',
      amount: round2(data.amount),
      createdAt: ts,
      updatedAt: ts,
    };
    this.otherExpenses.unshift(record);
    this.notify();
    return record;
  }

  updateOtherExpense(
    id: string,
    updates: Partial<Omit<OtherExpenseRecord, 'id' | 'lorryId' | 'category' | 'createdAt'>>
  ): OtherExpenseRecord {
    const idx = this.otherExpenses.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('Other expense record not found.');
    const curr = this.otherExpenses[idx];
    const updated: OtherExpenseRecord = {
      ...curr,
      ...updates,
      amount: updates.amount !== undefined ? round2(updates.amount) : curr.amount,
      updatedAt: new Date().toISOString(),
    };
    this.otherExpenses[idx] = updated;
    this.notify();
    return updated;
  }

  markOtherExpensePaid(id: string): void {
    const idx = this.otherExpenses.findIndex((e) => e.id === id);
    if (idx >= 0) {
      this.otherExpenses[idx] = {
        ...this.otherExpenses[idx],
        paymentStatus: 'PAID',
        updatedAt: new Date().toISOString(),
      };
      this.notify();
    }
  }

  deleteOtherExpense(id: string): void {
    this.otherExpenses = this.otherExpenses.filter((e) => e.id !== id);
    this.notify();
  }

  // --- Maintenance Reminders (Non-Financial) ---
  getReminders(lorryId: string, ownerId?: string): MaintenanceReminderRecord[] {
    return this.reminders
      .filter((r) => r.lorryId === lorryId && (!ownerId || (r.ownerId ?? DEMO_OWNER_ID) === ownerId))
      .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
  }

  addReminder(
    data: Omit<MaintenanceReminderRecord, 'id' | 'category' | 'status' | 'createdAt' | 'updatedAt'> & {
      currentOdometerKm?: number;
    }
  ): MaintenanceReminderRecord {
    if (!data.title.trim()) throw new Error('Reminder title is required.');
    if (!data.dueDate && (data.dueOdometerKm === undefined || data.dueOdometerKm <= 0)) {
      throw new Error('Provide at least a due date or a due odometer reading (km).');
    }
    const { currentOdometerKm, ...rest } = data;
    const ts = new Date().toISOString();
    const draft = {
      ...rest,
      title: rest.title.trim(),
      notes: rest.notes?.trim() || undefined,
      dueOdometerKm:
        rest.dueOdometerKm !== undefined && Number.isFinite(rest.dueOdometerKm) && rest.dueOdometerKm > 0
          ? Math.round(rest.dueOdometerKm)
          : undefined,
      status: 'UPCOMING' as MaintenanceReminderStatus,
    };
    const status = deriveReminderStatus(draft, currentOdometerKm);
    const record: MaintenanceReminderRecord = {
      ...draft,
      id: this.nextId('REM'),
      ownerId: rest.ownerId || DEMO_OWNER_ID,
      category: 'REMINDER',
      status,
      isDemoSeed: false,
      createdAt: ts,
      updatedAt: ts,
    };
    this.reminders.unshift(record);
    this.notify();
    return record;
  }

  updateReminder(
    id: string,
    updates: Partial<
      Omit<MaintenanceReminderRecord, 'id' | 'lorryId' | 'category' | 'createdAt'>
    > & { currentOdometerKm?: number }
  ): MaintenanceReminderRecord {
    const idx = this.reminders.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('Reminder not found.');
    const curr = this.reminders[idx];
    const { currentOdometerKm, ...rest } = updates;
    const merged: MaintenanceReminderRecord = {
      ...curr,
      ...rest,
      title: rest.title !== undefined ? rest.title.trim() : curr.title,
      notes: rest.notes !== undefined ? rest.notes.trim() || undefined : curr.notes,
      updatedAt: new Date().toISOString(),
    };
    merged.status = deriveReminderStatus(merged, currentOdometerKm);
    this.reminders[idx] = merged;
    this.notify();
    return merged;
  }

  completeReminder(id: string): MaintenanceReminderRecord {
    const idx = this.reminders.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('Reminder not found.');
    const ts = new Date().toISOString();
    const updated: MaintenanceReminderRecord = {
      ...this.reminders[idx],
      status: 'COMPLETED',
      completedAt: ts,
      updatedAt: ts,
    };
    this.reminders[idx] = updated;
    this.notify();
    return updated;
  }

  deleteReminder(id: string): void {
    this.reminders = this.reminders.filter((r) => r.id !== id);
    this.notify();
  }
}

export const MaintenanceService = new MaintenanceServiceClass();
