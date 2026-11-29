import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FilePlus2,
  Plus,
  Trash2,
} from 'lucide-react';
import { Lorry } from '../../types/lorry';
import { InvoiceRecord } from '../../types/invoice';
import { InvoiceService } from '../../services/invoiceService';
import { TripService } from '../../services/tripService';
import { formatINR } from '../../utils/formatters';

interface CreateInvoiceSectionProps {
  lorry: Lorry;
  onCreated: (invoice: InvoiceRecord) => void;
}

interface DraftLineItem {
  id: string;
  description: string;
  quantity: string;
  unitRate: string;
}

const todayIso = () => new Date().toISOString().slice(0, 10);
const addDaysIso = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const suggestInvoiceNumber = () => {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `INV-2026-${rand}`;
};

export const CreateInvoiceSection: React.FC<CreateInvoiceSectionProps> = ({
  lorry,
  onCreated,
}) => {
  const lorryTrips = useMemo(() => TripService.getByLorryId(lorry.id), [lorry.id]);

  const [invoiceNumber, setInvoiceNumber] = useState(suggestInvoiceNumber);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(() => addDaysIso(15));
  const [tripId, setTripId] = useState('');
  const [taxPercent, setTaxPercent] = useState('0');
  const [notes, setNotes] = useState('');
  const [lineItems, setLineItems] = useState<DraftLineItem[]>([
    { id: 'row-1', description: 'Freight transportation charges', quantity: '1', unitRate: '' },
  ]);

  const [isReviewing, setIsReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totals = useMemo(() => {
    const subtotal = lineItems.reduce((sum, li) => {
      const q = Number(li.quantity);
      const r = Number(li.unitRate);
      if (Number.isFinite(q) && q > 0 && Number.isFinite(r) && r >= 0) {
        return sum + q * r;
      }
      return sum;
    }, 0);
    const roundedSubtotal = Math.round(subtotal * 100) / 100;
    const pct = Number(taxPercent);
    const validPct = Number.isFinite(pct) && pct >= 0 ? pct : 0;
    const taxAmount = Math.round(roundedSubtotal * (validPct / 100) * 100) / 100;
    const grandTotal = Math.round((roundedSubtotal + taxAmount) * 100) / 100;
    return { subtotal: roundedSubtotal, taxPercent: validPct, taxAmount, grandTotal };
  }, [lineItems, taxPercent]);

  const addLineItem = () => {
    setLineItems((prev) => [
      ...prev,
      { id: `row-${Date.now()}`, description: '', quantity: '1', unitRate: '' },
    ]);
  };

  const removeLineItem = (id: string) => {
    setLineItems((prev) => (prev.length > 1 ? prev.filter((li) => li.id !== id) : prev));
  };

  const updateLineItem = (id: string, field: keyof DraftLineItem, value: string) => {
    setLineItems((prev) =>
      prev.map((li) => (li.id === id ? { ...li, [field]: value } : li))
    );
  };

  const validateBeforeReview = (): boolean => {
    setError(null);
    if (!invoiceNumber.trim()) {
      setError('Invoice number is required.');
      return false;
    }
    if (!customerName.trim()) {
      setError('Customer name is required.');
      return false;
    }
    if (!invoiceDate || !dueDate) {
      setError('Invoice date and due date are required.');
      return false;
    }
    if (dueDate < invoiceDate) {
      setError('Due date cannot be earlier than invoice date.');
      return false;
    }
    const pct = Number(taxPercent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      setError('Tax percentage must be between 0 and 100.');
      return false;
    }
    for (let i = 0; i < lineItems.length; i++) {
      const li = lineItems[i];
      const q = Number(li.quantity);
      const r = Number(li.unitRate);
      if (!li.description.trim()) {
        setError(`Line item ${i + 1}: description is required.`);
        return false;
      }
      if (!Number.isFinite(q) || q <= 0) {
        setError(`Line item ${i + 1}: quantity must be greater than zero.`);
        return false;
      }
      if (!Number.isFinite(r) || r < 0) {
        setError(`Line item ${i + 1}: unit price cannot be negative.`);
        return false;
      }
    }
    if (totals.grandTotal <= 0) {
      setError('Grand total must be greater than zero.');
      return false;
    }
    return true;
  };

  const handleReviewClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (validateBeforeReview()) {
      setIsReviewing(true);
    }
  };

  const handleConfirmSave = () => {
    setError(null);
    try {
      const created = InvoiceService.addInvoice({
        lorryId: lorry.id,
        tripId: tripId || undefined,
        invoiceNumber: invoiceNumber.trim().toUpperCase(),
        customer: {
          name: customerName.trim(),
          phone: customerPhone.trim() || undefined,
          address: customerAddress.trim() || undefined,
        },
        invoiceDate,
        dueDate,
        lineItems: lineItems.map((li) => {
          const q = Number(li.quantity);
          const r = Number(li.unitRate);
          return {
            description: li.description.trim(),
            quantity: q,
            unitRate: r,
            amount: Math.round(q * r * 100) / 100,
          };
        }),
        tax: totals.taxAmount,
        notes: notes.trim() || undefined,
      });
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save invoice.');
      setIsReviewing(false);
    }
  };

  const inputCls =
    'min-h-[44px] w-full rounded-xl border border-white/10 bg-[#080c15] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#f5c431] focus:outline-none focus:ring-1 focus:ring-[#f5c431]';

  if (isReviewing) {
    return (
      <div className="space-y-5 rounded-2xl border border-[#f5c431]/30 bg-[#111624] p-5 text-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#f5c431]">
              Step 2 of 2 · Review Before Saving
            </p>
            <h3 className="mt-0.5 text-lg font-extrabold text-white">
              Invoice {invoiceNumber.trim().toUpperCase()}
            </h3>
          </div>
          <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-1 font-mono text-xs text-slate-200">
            {lorry.registrationNumber}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/5 bg-[#0a0e18] p-4 text-xs sm:grid-cols-2">
          <div>
            <p className="text-slate-400">Customer</p>
            <p className="mt-0.5 text-sm font-bold text-white">{customerName}</p>
            {customerPhone && <p className="text-slate-400">{customerPhone}</p>}
            {customerAddress && <p className="text-slate-400">{customerAddress}</p>}
          </div>
          <div className="space-y-1 sm:text-right">
            <p className="text-slate-400">
              Invoice Date: <strong className="text-white">{invoiceDate}</strong>
            </p>
            <p className="text-slate-400">
              Due Date: <strong className="text-white">{dueDate}</strong>
            </p>
            {tripId && (
              <p className="text-slate-400">
                Trip Ref: <strong className="font-mono text-blue-300">{tripId}</strong>
              </p>
            )}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0a0e18] text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-3.5 py-2.5">Description</th>
                <th className="px-3.5 py-2.5 text-right">Qty</th>
                <th className="px-3.5 py-2.5 text-right">Unit Price</th>
                <th className="px-3.5 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {lineItems.map((li) => (
                <tr key={li.id}>
                  <td className="px-3.5 py-2.5 font-medium text-white">{li.description}</td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-slate-300">{li.quantity}</td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-slate-300">
                    {formatINR(Number(li.unitRate) || 0)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono font-bold text-white">
                    {formatINR((Number(li.quantity) || 0) * (Number(li.unitRate) || 0))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col items-end space-y-1.5 rounded-xl border border-white/5 bg-[#0a0e18] p-4 text-xs">
          <div className="flex w-full max-w-xs justify-between text-slate-300">
            <span>Subtotal</span>
            <span className="font-mono">{formatINR(totals.subtotal)}</span>
          </div>
          <div className="flex w-full max-w-xs justify-between text-slate-300">
            <span>Tax ({totals.taxPercent}%)</span>
            <span className="font-mono">{formatINR(totals.taxAmount)}</span>
          </div>
          <div className="flex w-full max-w-xs justify-between border-t border-white/10 pt-2 text-sm font-extrabold text-[#f5c431]">
            <span>Grand Total</span>
            <span className="font-mono">{formatINR(totals.grandTotal)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => setIsReviewing(false)}
            className="min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            Back to Edit
          </button>
          <button
            type="button"
            onClick={handleConfirmSave}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#f5c431] px-5 py-2 text-xs font-extrabold text-[#0b101d] hover:bg-[#ffd24d]"
          >
            <CheckCircle2 className="h-4 w-4" />
            Confirm &amp; Save Invoice
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleReviewClick} className="space-y-5">
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Invoice & Customer Details */}
      <div className="rounded-2xl border border-white/10 bg-[#111624] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
          <FilePlus2 className="h-4 w-4 text-[#f5c431]" />
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
            Invoice &amp; Customer Details
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Invoice Number *
            </label>
            <input
              type="text"
              required
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="e.g. INV-2026-1001"
              className={`${inputCls} font-mono font-bold uppercase`}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Selected Lorry
            </label>
            <input
              type="text"
              readOnly
              value={`${lorry.registrationNumber} (${lorry.model})`}
              className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#0d121e] px-3.5 py-2 font-mono text-xs font-semibold text-slate-300"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Trip Reference (Optional)
            </label>
            <select
              value={tripId}
              onChange={(e) => setTripId(e.target.value)}
              className={inputCls}
            >
              <option value="">No linked trip</option>
              {lorryTrips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.id} — {t.startLocation} → {t.destination}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Customer Name *
            </label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Deccan Logistics Pvt Ltd"
              className={inputCls}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Customer Phone
            </label>
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="e.g. 9848011223"
              className={`${inputCls} font-mono`}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Customer Address
            </label>
            <input
              type="text"
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              placeholder="e.g. Autonagar, Hyderabad"
              className={inputCls}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Invoice Date *
            </label>
            <input
              type="date"
              required
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className={inputCls}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Due Date *
            </label>
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className={inputCls}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Tax Percentage (%)
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              value={taxPercent}
              onChange={(e) => setTaxPercent(e.target.value)}
              className={`${inputCls} font-mono`}
            />
          </div>
        </div>
      </div>

      {/* Line Items */}
      <div className="rounded-2xl border border-white/10 bg-[#111624] p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
            Line Items
          </h3>
          <button
            type="button"
            onClick={addLineItem}
            className="inline-flex items-center gap-1 rounded-lg border border-[#f5c431]/30 bg-[#f5c431]/10 px-3 py-1.5 text-xs font-bold text-[#f5c431] hover:bg-[#f5c431]/20"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Item
          </button>
        </div>

        <div className="space-y-3">
          {lineItems.map((li, idx) => {
            const rowAmt = (Number(li.quantity) || 0) * (Number(li.unitRate) || 0);
            return (
              <div
                key={li.id}
                className="grid grid-cols-1 gap-2.5 rounded-xl border border-white/5 bg-[#0a0e18] p-3 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-5">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Description #{idx + 1} *
                  </label>
                  <input
                    type="text"
                    required
                    value={li.description}
                    onChange={(e) => updateLineItem(li.id, 'description', e.target.value)}
                    placeholder="Freight / loading / halting"
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Qty *
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={li.quantity}
                    onChange={(e) => updateLineItem(li.id, 'quantity', e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Unit Price (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={li.unitRate}
                    onChange={(e) => updateLineItem(li.id, 'unitRate', e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div className="flex items-center justify-between sm:col-span-2 sm:flex-col sm:items-end gap-1">
                  <span className="font-mono text-xs font-bold text-[#f5c431]">
                    {formatINR(rowAmt)}
                  </span>
                  {lineItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeLineItem(li.id)}
                      aria-label={`Remove line item ${idx + 1}`}
                      className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Notes */}
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-300">
            Notes (Optional)
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Payment terms, bank instructions, or delivery notes..."
            className="w-full rounded-xl border border-white/10 bg-[#080c15] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#f5c431] focus:outline-none"
          />
        </div>
      </div>

      {/* Live Totals + Review CTA */}
      <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#111624] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="grid grid-cols-3 gap-4 text-xs">
          <div>
            <p className="text-slate-400">Subtotal</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-white">
              {formatINR(totals.subtotal)}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Tax ({totals.taxPercent}%)</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-white">
              {formatINR(totals.taxAmount)}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Grand Total</p>
            <p className="mt-0.5 font-mono text-base font-extrabold text-[#f5c431]">
              {formatINR(totals.grandTotal)}
            </p>
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#f5c431] px-5 py-3 text-xs font-extrabold text-[#0b101d] shadow-md hover:bg-[#ffd24d] sm:w-auto"
        >
          <Eye className="h-4 w-4" />
          Review Invoice
        </button>
      </div>
    </form>
  );
};
