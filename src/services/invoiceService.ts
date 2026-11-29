import {
  CreateInvoiceInput,
  InvoiceLineItem,
  InvoicePaymentRecord,
  InvoicePaymentStatus,
  InvoiceRecord,
  RecordInvoicePaymentInput,
} from '../types/invoice';
import { MOCK_INVOICES } from './mockLorryRecords';
import {
  createVersionedStorage,
  DEMO_OWNER_ID,
  ensureOwnerId,
} from '../utils/storageAdapter';

type Listener = () => void;

const round2 = (n: number) => Math.round(n * 100) / 100;
const normalizeInvNo = (s: string) => s.trim().toUpperCase();

function derivePaymentStatus(
  totalAmount: number,
  amountPaid: number,
  dueDate: string
): InvoicePaymentStatus {
  const outstanding = round2(Math.max(0, totalAmount - amountPaid));
  if (outstanding <= 0) return 'PAID';
  if (amountPaid > 0) return 'PARTIALLY_PAID';
  const today = new Date().toISOString().slice(0, 10);
  if (dueDate && dueDate < today) return 'OVERDUE';
  return 'UNPAID';
}

function buildSeedInvoices(): InvoiceRecord[] {
  return MOCK_INVOICES.map((m) => {
    const freight = round2(m.amount);
    const extra = round2(m.additionalCharges ?? 0);
    const totalAmount = round2(freight + extra);
    const lineItems: InvoiceLineItem[] = [
      {
        id: `${m.id}-LI-1`,
        description: `Freight charges (${m.tripRef})`,
        quantity: 1,
        unitRate: freight,
        amount: freight,
      },
      ...(extra > 0
        ? [
            {
              id: `${m.id}-LI-2`,
              description: 'Additional charges (detention / halting)',
              quantity: 1,
              unitRate: extra,
              amount: extra,
            },
          ]
        : []),
    ];

    const seedPaid =
      m.status === 'Paid'
        ? totalAmount
        : typeof m.amountReceived === 'number' && m.amountReceived > 0
          ? round2(Math.min(totalAmount, m.amountReceived))
          : 0;

    const paymentHistory: InvoicePaymentRecord[] =
      seedPaid > 0
        ? [
            {
              id: `PAY-${m.id}-1`,
              amount: seedPaid,
              paymentDate: m.date.slice(0, 10),
              paymentMethod: 'Bank Transfer',
              referenceNumber: `UTR-${m.id}`,
              notes: 'Demo seed payment',
              recordedAt: m.date,
            },
          ]
        : [];

    const outstandingAmount = round2(Math.max(0, totalAmount - seedPaid));
    const paymentStatus: InvoicePaymentStatus =
      outstandingAmount <= 0
        ? 'PAID'
        : seedPaid > 0
          ? 'PARTIALLY_PAID'
          : m.status === 'Overdue'
            ? 'OVERDUE'
            : 'UNPAID';

    return {
      invoiceId: m.id,
      ownerId: DEMO_OWNER_ID,
      lorryId: m.lorryId,
      tripId: m.tripRef,
      invoiceNumber: m.invoiceNo,
      customer: { name: m.client },
      invoiceDate: m.date.slice(0, 10),
      dueDate: m.dueDate.slice(0, 10),
      lineItems,
      subtotal: totalAmount,
      tax: 0,
      totalAmount,
      amountPaid: seedPaid,
      outstandingAmount,
      paymentStatus,
      paymentHistory,
      isDemoSeed: true,
      createdAt: m.date,
      updatedAt: m.date,
    };
  });
}

const invoiceStorage = createVersionedStorage<InvoiceRecord[]>({
  key: 'fleetos_invoices_v1',
  version: 1,
  validate: (data): data is InvoiceRecord[] =>
    Array.isArray(data) &&
    data.every(
      (inv) =>
        inv &&
        typeof inv === 'object' &&
        typeof (inv as InvoiceRecord).invoiceId === 'string' &&
        typeof (inv as InvoiceRecord).lorryId === 'string' &&
        typeof (inv as InvoiceRecord).totalAmount === 'number' &&
        Array.isArray((inv as InvoiceRecord).paymentHistory)
    ),
  migrate: (oldData) => {
    if (!Array.isArray(oldData)) return null;
    return ensureOwnerId(oldData as InvoiceRecord[], DEMO_OWNER_ID);
  },
});

/**
 * Authoritative reactive InvoiceService with versioned localStorage persistence.
 * Supports partial & full payments with strict balance validation and payment history.
 */
class InvoiceServiceClass {
  private invoices: InvoiceRecord[] = [];
  private listeners: Set<Listener> = new Set();
  private seq = 100;
  private paySeq = 100;
  private lastStorageError: string | null = null;

  constructor() {
    this.hydrate();
  }

  private hydrate(): void {
    const loaded = invoiceStorage.load();
    if (loaded.status === 'ok' && loaded.data.length > 0) {
      this.invoices = ensureOwnerId(loaded.data, DEMO_OWNER_ID);
      this.lastStorageError = null;
    } else if (loaded.status === 'corrupted') {
      this.invoices = buildSeedInvoices();
      this.lastStorageError = loaded.error;
    } else {
      this.invoices = buildSeedInvoices();
      this.lastStorageError = null;
      this.persist();
    }
    this.syncCounters();
  }

  private syncCounters(): void {
    const maxInv = this.invoices.reduce((m, inv) => {
      const match = inv.invoiceId.match(/(\d+)$/);
      return match ? Math.max(m, Number(match[1])) : m;
    }, 99);
    const maxPay = this.invoices.reduce((m, inv) => {
      const pMax = inv.paymentHistory.reduce((pm, p) => {
        const match = p.id.match(/(\d+)$/);
        return match ? Math.max(pm, Number(match[1])) : pm;
      }, 99);
      return Math.max(m, pMax);
    }, 99);
    this.seq = maxInv + 1;
    this.paySeq = maxPay + 1;
  }

  private persist(): void {
    const res = invoiceStorage.save(this.invoices);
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

  getInvoices(ownerId?: string): InvoiceRecord[] {
    return this.invoices
      .filter((inv) => !ownerId || inv.ownerId === ownerId)
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  }

  getInvoicesByLorryId(lorryId: string, ownerId?: string): InvoiceRecord[] {
    return this.invoices
      .filter((inv) => {
        if (inv.lorryId !== lorryId) return false;
        if (ownerId && inv.ownerId !== ownerId) return false;
        return true;
      })
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  }

  getInvoiceById(invoiceId: string): InvoiceRecord | undefined {
    return this.invoices.find((inv) => inv.invoiceId === invoiceId);
  }

  addInvoice(input: CreateInvoiceInput): InvoiceRecord {
    const cleanNo = normalizeInvNo(input.invoiceNumber);
    if (!input.lorryId.trim()) throw new Error('Lorry ID is required.');
    if (!cleanNo) throw new Error('Invoice number is required.');
    if (!input.customer?.name?.trim()) throw new Error('Customer name is required.');
    if (!input.invoiceDate || !input.dueDate) {
      throw new Error('Invoice date and due date are required.');
    }
    if (!input.lineItems || input.lineItems.length === 0) {
      throw new Error('At least one invoice line item is required.');
    }

    const dup = this.invoices.some(
      (i) => i.lorryId === input.lorryId && normalizeInvNo(i.invoiceNumber) === cleanNo
    );
    if (dup) {
      throw new Error(`Duplicate invoice number "${cleanNo}" for lorry ${input.lorryId}.`);
    }

    const invoiceId = `INV-2026-${String(this.seq++).padStart(4, '0')}`;
    const lineItems: InvoiceLineItem[] = input.lineItems.map((li, idx) => {
      const qty = Number(li.quantity);
      const rate = Number(li.unitRate);
      if (!li.description.trim()) throw new Error(`Line item ${idx + 1} description is required.`);
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate) || rate < 0) {
        throw new Error(`Line item ${idx + 1} has invalid quantity or rate.`);
      }
      const amt = li.amount !== undefined ? round2(li.amount) : round2(qty * rate);
      return {
        id: li.id || `${invoiceId}-LI-${idx + 1}`,
        description: li.description.trim(),
        quantity: qty,
        unitRate: round2(rate),
        amount: amt,
      };
    });

    const subtotal = round2(lineItems.reduce((s, li) => s + li.amount, 0));
    const tax = round2(Math.max(0, input.tax ?? 0));
    const totalAmount = round2(subtotal + tax);
    if (totalAmount <= 0) {
      throw new Error('Invoice total amount must be greater than zero.');
    }

    const ts = new Date().toISOString();
    const record: InvoiceRecord = {
      invoiceId,
      ownerId: input.ownerId || DEMO_OWNER_ID,
      lorryId: input.lorryId,
      tripId: input.tripId || undefined,
      invoiceNumber: cleanNo,
      customer: {
        ...input.customer,
        name: input.customer.name.trim(),
      },
      invoiceDate: input.invoiceDate,
      dueDate: input.dueDate,
      lineItems,
      subtotal,
      tax,
      totalAmount,
      amountPaid: 0,
      outstandingAmount: totalAmount,
      paymentStatus: derivePaymentStatus(totalAmount, 0, input.dueDate),
      paymentHistory: [],
      notes: input.notes?.trim() || undefined,
      isDemoSeed: false,
      createdAt: ts,
      updatedAt: ts,
    };

    this.invoices.unshift(record);
    this.persist();
    this.notify();
    return record;
  }

  updateInvoice(
    invoiceId: string,
    updates: Partial<
      Pick<
        InvoiceRecord,
        'customer' | 'invoiceDate' | 'dueDate' | 'lineItems' | 'tax' | 'tripId' | 'notes'
      >
    >
  ): InvoiceRecord {
    const idx = this.invoices.findIndex((i) => i.invoiceId === invoiceId);
    if (idx === -1) throw new Error(`Invoice "${invoiceId}" not found.`);

    const curr = this.invoices[idx];
    const lineItems = updates.lineItems ?? curr.lineItems;
    if (lineItems.length === 0) throw new Error('Invoice must contain at least one line item.');

    const subtotal = round2(lineItems.reduce((s, li) => s + li.amount, 0));
    const tax = round2(Math.max(0, updates.tax ?? curr.tax));
    const totalAmount = round2(subtotal + tax);

    if (totalAmount < curr.amountPaid) {
      throw new Error(
        `Updated total (₹${totalAmount}) cannot be less than already recorded payments (₹${curr.amountPaid}).`
      );
    }

    const dueDate = updates.dueDate ?? curr.dueDate;
    const outstandingAmount = round2(Math.max(0, totalAmount - curr.amountPaid));
    const updated: InvoiceRecord = {
      ...curr,
      ...updates,
      lineItems,
      subtotal,
      tax,
      totalAmount,
      outstandingAmount,
      paymentStatus: derivePaymentStatus(totalAmount, curr.amountPaid, dueDate),
      updatedAt: new Date().toISOString(),
    };

    this.invoices[idx] = updated;
    this.persist();
    this.notify();
    return updated;
  }

  recordPayment(invoiceId: string, payment: RecordInvoicePaymentInput): InvoiceRecord {
    const idx = this.invoices.findIndex((i) => i.invoiceId === invoiceId);
    if (idx === -1) throw new Error(`Invoice "${invoiceId}" not found.`);

    const curr = this.invoices[idx];
    const amt = round2(Number(payment.amount));
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }
    if (amt > curr.outstandingAmount) {
      throw new Error(
        `Payment amount (₹${amt}) exceeds outstanding invoice balance (₹${curr.outstandingAmount}).`
      );
    }
    if (!payment.paymentDate) {
      throw new Error('Payment date is required.');
    }

    const ts = new Date().toISOString();
    const paymentEntry: InvoicePaymentRecord = {
      id: `PAY-2026-${String(this.paySeq++).padStart(4, '0')}`,
      amount: amt,
      paymentDate: payment.paymentDate,
      paymentMethod: payment.paymentMethod,
      referenceNumber: payment.referenceNumber?.trim() || undefined,
      notes: payment.notes?.trim() || undefined,
      recordedAt: ts,
    };

    const paymentHistory = [...curr.paymentHistory, paymentEntry];
    const amountPaid = round2(paymentHistory.reduce((s, p) => s + p.amount, 0));
    const outstandingAmount = round2(Math.max(0, curr.totalAmount - amountPaid));
    const paymentStatus = derivePaymentStatus(curr.totalAmount, amountPaid, curr.dueDate);

    const updated: InvoiceRecord = {
      ...curr,
      paymentHistory,
      amountPaid,
      outstandingAmount,
      paymentStatus,
      updatedAt: ts,
    };

    this.invoices[idx] = updated;
    this.persist();
    this.notify();
    return updated;
  }
}

export const InvoiceService = new InvoiceServiceClass();
