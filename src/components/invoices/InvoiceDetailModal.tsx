import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Printer,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import {
  InvoicePaymentMethod,
  InvoicePaymentStatus,
  InvoiceRecord,
} from '../../types/invoice';
import { InvoiceService } from '../../services/invoiceService';
import { formatDateOnly, formatINR } from '../../utils/formatters';

interface InvoiceDetailModalProps {
  invoice: InvoiceRecord | null;
  lorry: Lorry;
  onClose: () => void;
}

const PAYMENT_METHODS: InvoicePaymentMethod[] = [
  'Bank Transfer',
  'UPI',
  'Cash',
  'Cheque',
  'Card',
  'Other',
];

export const STATUS_BADGE_MAP: Record<
  InvoicePaymentStatus,
  { label: string; badgeClass: string }
> = {
  PAID: {
    label: 'Paid',
    badgeClass: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
  },
  PARTIALLY_PAID: {
    label: 'Partially Paid',
    badgeClass: 'border-blue-400/30 bg-blue-500/15 text-blue-300',
  },
  UNPAID: {
    label: 'Unpaid',
    badgeClass: 'border-amber-400/30 bg-amber-500/15 text-amber-300',
  },
  OVERDUE: {
    label: 'Overdue',
    badgeClass: 'border-rose-400/30 bg-rose-500/15 text-rose-300',
  },
};

export const InvoiceDetailModal: React.FC<InvoiceDetailModalProps> = ({
  invoice,
  lorry,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'details' | 'print'>('details');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState<InvoicePaymentMethod>('Bank Transfer');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!invoice) return null;

  const statusMeta = STATUS_BADGE_MAP[invoice.paymentStatus];

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const updated = InvoiceService.recordPayment(invoice.invoiceId, {
        amount: Number(payAmount),
        paymentDate: payDate,
        paymentMethod: payMethod,
        referenceNumber: payRef.trim() || undefined,
        notes: payNotes.trim() || undefined,
      });
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      setNotice(
        updated.outstandingAmount <= 0
          ? 'Full payment recorded — invoice is now PAID.'
          : `Payment recorded. Remaining balance: ${formatINR(updated.outstandingAmount)}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record payment.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Invoice ${invoice.invoiceNumber}`}
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-sm print:hidden"
      />

      <div className="relative z-10 flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#0e1320] text-white shadow-2xl sm:rounded-3xl print:max-h-none print:rounded-none print:border-0 print:bg-white print:text-slate-900 print:shadow-none">
        {/* Top Modal Header (Hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#141b2c] px-5 py-4 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="font-mono text-base font-extrabold text-white truncate">
              {invoice.invoiceNumber}
            </h2>
            <span
              className={clsx(
                'rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
                statusMeta.badgeClass
              )}
            >
              {statusMeta.label}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode(viewMode === 'details' ? 'print' : 'details')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              <Printer className="h-3.5 w-3.5 text-[#f5c431]" />
              {viewMode === 'print' ? 'Back to Details' : 'Print Preview'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice details"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {viewMode === 'print' ? (
            /* Print-Friendly Invoice Document Sheet */
            <div className="space-y-5">
              <div className="flex items-center justify-between print:hidden">
                <p className="text-xs text-slate-400">
                  Browser print layout — use your browser&apos;s Print dialog to print or save as PDF.
                </p>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#f5c431] px-4 py-2 text-xs font-extrabold text-[#0b101d] hover:bg-[#ffd24d]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Invoice
                </button>
              </div>

              <div className="print-invoice-sheet rounded-2xl bg-white p-6 text-slate-900 shadow-lg print:p-0 print:shadow-none">
                {/* Document Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <p className="font-mono text-xl font-extrabold tracking-tight text-slate-900">
                      Fleet<span className="text-blue-600">OS</span>
                    </p>
                    <p className="text-xs text-slate-500">Fleet Owner Transport &amp; Freight Services</p>
                    <p className="mt-1 font-mono text-xs font-semibold text-slate-700">
                      Vehicle: {lorry.registrationNumber} ({lorry.model})
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Freight Invoice
                    </p>
                    <p className="font-mono text-lg font-extrabold text-slate-900">
                      {invoice.invoiceNumber}
                    </p>
                    <p className="text-xs text-slate-600">
                      Date: {formatDateOnly(`${invoice.invoiceDate}T00:00:00Z`)}
                    </p>
                    <p className="text-xs text-slate-600">
                      Due: {formatDateOnly(`${invoice.dueDate}T00:00:00Z`)}
                    </p>
                  </div>
                </div>

                {/* Bill To */}
                <div className="mt-4 flex flex-wrap justify-between gap-4 text-xs">
                  <div>
                    <p className="font-bold uppercase tracking-wider text-slate-500">Bill To</p>
                    <p className="mt-1 text-sm font-bold text-slate-900">{invoice.customer.name}</p>
                    {invoice.customer.phone && <p className="text-slate-600">{invoice.customer.phone}</p>}
                    {invoice.customer.address && <p className="text-slate-600">{invoice.customer.address}</p>}
                  </div>
                  <div className="text-right">
                    <p className="font-bold uppercase tracking-wider text-slate-500">Payment Status</p>
                    <p className="mt-1 font-bold text-slate-900">{statusMeta.label}</p>
                    {invoice.tripId && (
                      <p className="font-mono text-slate-600">Trip: {invoice.tripId}</p>
                    )}
                  </div>
                </div>

                {/* Line Items */}
                <table className="mt-5 w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-y border-slate-200 bg-slate-50 text-left text-[11px] uppercase text-slate-500">
                      <th className="py-2 px-2">Description</th>
                      <th className="py-2 px-2 text-right">Qty</th>
                      <th className="py-2 px-2 text-right">Rate</th>
                      <th className="py-2 px-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoice.lineItems.map((li) => (
                      <tr key={li.id}>
                        <td className="py-2.5 px-2 font-medium text-slate-900">{li.description}</td>
                        <td className="py-2.5 px-2 text-right font-mono">{li.quantity}</td>
                        <td className="py-2.5 px-2 text-right font-mono">{formatINR(li.unitRate)}</td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold">{formatINR(li.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Totals */}
                <div className="mt-4 flex justify-end">
                  <div className="w-full max-w-xs space-y-1.5 border-t border-slate-200 pt-3 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span className="font-mono">{formatINR(invoice.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Tax</span>
                      <span className="font-mono">{formatINR(invoice.tax)}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-extrabold text-slate-900">
                      <span>Total Amount</span>
                      <span className="font-mono">{formatINR(invoice.totalAmount)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700">
                      <span>Payments Received</span>
                      <span className="font-mono font-bold">{formatINR(invoice.amountPaid)}</span>
                    </div>
                    <div className="flex justify-between text-rose-700 font-bold">
                      <span>Outstanding Balance</span>
                      <span className="font-mono">{formatINR(invoice.outstandingAmount)}</span>
                    </div>
                  </div>
                </div>

                {invoice.notes && (
                  <div className="mt-5 border-t border-slate-200 pt-3 text-xs text-slate-600">
                    <p className="font-bold text-slate-700">Notes</p>
                    <p className="mt-0.5">{invoice.notes}</p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Interactive Details & Payment Management View */
            <>
              {/* Financial Summary Strip (Directly from InvoiceService) */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-white/10 bg-[#141b2c] p-3">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">Total</p>
                  <p className="mt-1 font-mono text-base font-extrabold text-white">
                    {formatINR(invoice.totalAmount)}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3">
                  <p className="text-[10px] font-semibold uppercase text-emerald-300">Paid</p>
                  <p className="mt-1 font-mono text-base font-extrabold text-emerald-300">
                    {formatINR(invoice.amountPaid)}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3">
                  <p className="text-[10px] font-semibold uppercase text-[#f5c431]">Outstanding</p>
                  <p className="mt-1 font-mono text-base font-extrabold text-[#f5c431]">
                    {formatINR(invoice.outstandingAmount)}
                  </p>
                </div>
              </div>

              {/* Customer & Dates */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/5 bg-[#111624] p-4 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-slate-400">Customer</p>
                  <p className="mt-0.5 text-sm font-bold text-white">{invoice.customer.name}</p>
                  {invoice.customer.phone && <p className="text-slate-400">{invoice.customer.phone}</p>}
                  {invoice.customer.address && <p className="text-slate-400">{invoice.customer.address}</p>}
                </div>
                <div className="space-y-1 sm:text-right">
                  <p className="text-slate-400">
                    Lorry: <strong className="font-mono text-white">{lorry.registrationNumber}</strong>
                  </p>
                  <p className="text-slate-400">
                    Invoice Date: <strong className="text-white">{invoice.invoiceDate}</strong>
                  </p>
                  <p className="text-slate-400">
                    Due Date: <strong className="text-white">{invoice.dueDate}</strong>
                  </p>
                </div>
              </div>

              {/* Line Items */}
              <div className="rounded-xl border border-white/10 bg-[#111624] overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0a0e18] text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="px-3.5 py-2.5">Description</th>
                      <th className="px-3.5 py-2.5 text-right">Qty</th>
                      <th className="px-3.5 py-2.5 text-right">Rate</th>
                      <th className="px-3.5 py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {invoice.lineItems.map((li) => (
                      <tr key={li.id}>
                        <td className="px-3.5 py-2.5 text-white">{li.description}</td>
                        <td className="px-3.5 py-2.5 text-right font-mono text-slate-300">{li.quantity}</td>
                        <td className="px-3.5 py-2.5 text-right font-mono text-slate-300">
                          {formatINR(li.unitRate)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-bold text-white">
                          {formatINR(li.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Payment History */}
              <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#111624] p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                  Payment History ({invoice.paymentHistory.length})
                </h3>
                {invoice.paymentHistory.length === 0 ? (
                  <p className="text-xs text-slate-400">No payments recorded for this invoice yet.</p>
                ) : (
                  <div className="divide-y divide-white/5 text-xs">
                    {invoice.paymentHistory.map((p) => (
                      <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div>
                          <p className="font-semibold text-white">
                            {p.paymentMethod}
                            {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ''}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {p.paymentDate}
                            {p.notes ? ` · ${p.notes}` : ''}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-emerald-400">
                          + {formatINR(p.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Record Payment Form (Only when balance > 0) */}
              {invoice.outstandingAmount > 0 && (
                <form
                  onSubmit={handleRecordPayment}
                  className="space-y-3 rounded-xl border border-[#f5c431]/30 bg-[#141b2c] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-[#f5c431]" />
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                        Record Payment
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(invoice.outstandingAmount))}
                      className="rounded-lg border border-[#f5c431]/30 bg-[#f5c431]/10 px-2.5 py-1 text-[11px] font-bold text-[#f5c431] hover:bg-[#f5c431]/20"
                    >
                      Fill Full Balance ({formatINR(invoice.outstandingAmount)})
                    </button>
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-400" />
                      <span>{error}</span>
                    </div>
                  )}
                  {notice && (
                    <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-200">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-400" />
                      <span>{notice}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                        Payment Amount (₹) *
                      </label>
                      <input
                        type="number"
                        required
                        min="0.01"
                        step="0.01"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        placeholder={`Max ${invoice.outstandingAmount}`}
                        className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#080c15] px-3 font-mono text-sm text-white focus:border-[#f5c431] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                        Payment Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#080c15] px-3 text-sm text-white focus:border-[#f5c431] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                        Payment Method *
                      </label>
                      <select
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value as InvoicePaymentMethod)}
                        className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#080c15] px-3 text-sm text-white focus:border-[#f5c431] focus:outline-none"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                        Transaction Reference
                      </label>
                      <input
                        type="text"
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder="UTR / UPI / Cheque No."
                        className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#080c15] px-3 font-mono text-sm text-white focus:border-[#f5c431] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                        Notes (Optional)
                      </label>
                      <input
                        type="text"
                        value={payNotes}
                        onChange={(e) => setPayNotes(e.target.value)}
                        placeholder="Partial advance / final settlement"
                        className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#080c15] px-3 text-sm text-white focus:border-[#f5c431] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#f5c431] px-4 py-2 text-xs font-extrabold text-[#0b101d] hover:bg-[#ffd24d]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Save Payment
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
