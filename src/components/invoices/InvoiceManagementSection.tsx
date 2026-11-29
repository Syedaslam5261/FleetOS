import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FilePlus2,
  FileSpreadsheet,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import { InvoicePaymentStatus, InvoiceRecord } from '../../types/invoice';
import { InvoiceService } from '../../services/invoiceService';
import { formatINR } from '../../utils/formatters';
import { CreateInvoiceSection } from './CreateInvoiceSection';
import { InvoiceDetailModal, STATUS_BADGE_MAP } from './InvoiceDetailModal';
import { InvoiceReportsSection } from './InvoiceReportsSection';

export type InvoiceViewTab = 'create' | 'history' | 'reports';

interface InvoiceManagementSectionProps {
  lorry: Lorry;
  initialTab?: InvoiceViewTab;
}

const STATUS_FILTERS: Array<{ id: 'ALL' | InvoicePaymentStatus; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'PAID', label: 'Paid' },
  { id: 'PARTIALLY_PAID', label: 'Partially Paid' },
  { id: 'UNPAID', label: 'Unpaid' },
  { id: 'OVERDUE', label: 'Overdue' },
];

export const InvoiceManagementSection: React.FC<InvoiceManagementSectionProps> = ({
  lorry,
  initialTab = 'history',
}) => {
  const [activeTab, setActiveTab] = useState<InvoiceViewTab>(initialTab);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>(() =>
    InvoiceService.getInvoicesByLorryId(lorry.id)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | InvoicePaymentStatus>('ALL');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setInvoices(InvoiceService.getInvoicesByLorryId(lorry.id));
    const unsub = InvoiceService.subscribe(() => {
      setInvoices(InvoiceService.getInvoicesByLorryId(lorry.id));
    });
    return unsub;
  }, [lorry.id]);

  const selectedInvoice = useMemo(
    () => (selectedInvoiceId ? invoices.find((i) => i.invoiceId === selectedInvoiceId) ?? null : null),
    [invoices, selectedInvoiceId]
  );

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'ALL' && inv.paymentStatus !== statusFilter) return false;
      if (q) {
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.customer.name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [invoices, searchQuery, statusFilter]);

  const handleCreated = (created: InvoiceRecord) => {
    setActiveTab('history');
    setSelectedInvoiceId(created.invoiceId);
    setToast(`Invoice ${created.invoiceNumber} created successfully.`);
    window.setTimeout(() => setToast(null), 4000);
  };

  return (
    <div className="space-y-5 rounded-3xl bg-[#070a12] p-4 text-white sm:p-6">
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-200">
          <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header & Navigation Tabs */}
      <div className="flex flex-col gap-4 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
            Invoice Management
          </p>
          <h2 className="mt-0.5 text-xl font-extrabold text-white">
            <span className="font-mono text-[#f5c431]">{lorry.registrationNumber}</span> · {lorry.model}
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'create', label: 'Create Invoice', icon: FilePlus2 },
              { id: 'history', label: 'Invoice History', icon: FileSpreadsheet },
              { id: 'reports', label: 'Invoice Reports', icon: TrendingUp },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={clsx(
                'inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-all',
                activeTab === id
                  ? 'border-[#f5c431]/60 bg-[#f5c431] text-[#0b101d]'
                  : 'border-white/10 bg-[#111624] text-slate-300 hover:border-white/25 hover:text-white'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: Create Invoice */}
      {activeTab === 'create' && (
        <CreateInvoiceSection lorry={lorry} onCreated={handleCreated} />
      )}

      {/* Tab 2: Invoice History */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          {/* Search & Status Filters */}
          <div className="space-y-3 rounded-2xl border border-white/10 bg-[#111624] p-3.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by invoice number or customer name..."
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

            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={clsx(
                    'flex-shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                    statusFilter === f.id
                      ? 'border-[#f5c431]/60 bg-[#f5c431] text-[#0b101d]'
                      : 'border-white/10 bg-[#0a0e18] text-slate-300 hover:text-white'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Empty State or List */}
          {filteredInvoices.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#111624] px-6 py-14 text-center">
              <FileSpreadsheet className="h-8 w-8 text-slate-500" />
              <h3 className="mt-3 text-base font-bold text-white">No invoices found</h3>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                {searchQuery || statusFilter !== 'ALL'
                  ? 'Try clearing your search or status filter.'
                  : `Create the first invoice for ${lorry.registrationNumber} to track billing and payments.`}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('create')}
                className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#f5c431] px-4 py-2 text-xs font-extrabold text-[#0b101d] hover:bg-[#ffd24d]"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                Create Invoice
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredInvoices.map((inv) => {
                const badge = STATUS_BADGE_MAP[inv.paymentStatus];
                return (
                  <button
                    key={inv.invoiceId}
                    type="button"
                    onClick={() => setSelectedInvoiceId(inv.invoiceId)}
                    className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#111624] p-4 text-left transition-colors hover:border-[#f5c431]/40 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-white">
                          {inv.invoiceNumber}
                        </span>
                        <span
                          className={clsx(
                            'rounded-full border px-2 py-0.5 text-[10px] font-bold',
                            badge.badgeClass
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-200 truncate">
                        {inv.customer.name}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Issued {inv.invoiceDate} · Due {inv.dueDate}
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-3 border-t border-white/5 pt-2.5 text-xs sm:border-0 sm:pt-0 sm:text-right">
                      <div>
                        <p className="text-[10px] text-slate-400">Total</p>
                        <p className="font-mono font-bold text-white">{formatINR(inv.totalAmount)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-emerald-300">Paid</p>
                        <p className="font-mono font-bold text-emerald-300">{formatINR(inv.amountPaid)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#f5c431]">Due</p>
                        <p className="font-mono font-bold text-[#f5c431]">
                          {formatINR(inv.outstandingAmount)}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Invoice Reports */}
      {activeTab === 'reports' && (
        <InvoiceReportsSection
          lorry={lorry}
          invoices={invoices}
          onSelectInvoice={(inv) => setSelectedInvoiceId(inv.invoiceId)}
        />
      )}

      {/* Detail, Record Payment & Print Preview Modal */}
      <InvoiceDetailModal
        invoice={selectedInvoice}
        lorry={lorry}
        onClose={() => setSelectedInvoiceId(null)}
      />
    </div>
  );
};
