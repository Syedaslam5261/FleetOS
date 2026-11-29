import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  IndianRupee,
  TrendingUp,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import { InvoiceRecord } from '../../types/invoice';
import { formatINR } from '../../utils/formatters';
import { STATUS_BADGE_MAP } from './InvoiceDetailModal';

interface InvoiceReportsSectionProps {
  lorry: Lorry;
  invoices: InvoiceRecord[];
  onSelectInvoice: (inv: InvoiceRecord) => void;
}

type ReportPeriod = 'all' | 'weekly' | 'monthly' | 'yearly';

function filterByPeriod(invoices: InvoiceRecord[], period: ReportPeriod): InvoiceRecord[] {
  if (period === 'all') return invoices;
  const now = new Date();
  const cutoff = new Date(now);
  if (period === 'weekly') cutoff.setDate(now.getDate() - 7);
  else if (period === 'monthly') cutoff.setMonth(now.getMonth() - 1);
  else cutoff.setFullYear(now.getFullYear() - 1);
  const cutoffIso = cutoff.toISOString().slice(0, 10);
  return invoices.filter((inv) => inv.invoiceDate >= cutoffIso);
}

export const InvoiceReportsSection: React.FC<InvoiceReportsSectionProps> = ({
  lorry,
  invoices,
  onSelectInvoice,
}) => {
  const [period, setPeriod] = useState<ReportPeriod>('all');

  const scoped = useMemo(() => filterByPeriod(invoices, period), [invoices, period]);

  const metrics = useMemo(() => {
    let totalInvoiced = 0;
    let totalCollected = 0;
    let totalOutstanding = 0;
    let paidCount = 0;
    let partialCount = 0;
    let unpaidCount = 0;
    let overdueCount = 0;

    for (const inv of scoped) {
      totalInvoiced += inv.totalAmount;
      totalCollected += inv.amountPaid;
      totalOutstanding += inv.outstandingAmount;
      if (inv.paymentStatus === 'PAID') paidCount++;
      else if (inv.paymentStatus === 'PARTIALLY_PAID') partialCount++;
      else if (inv.paymentStatus === 'OVERDUE') overdueCount++;
      else unpaidCount++;
    }

    return {
      totalInvoiced,
      totalCollected,
      totalOutstanding,
      count: scoped.length,
      paidCount,
      partialCount,
      unpaidCount,
      overdueCount,
    };
  }, [scoped]);

  return (
    <div className="space-y-5">
      {/* Scope & Period Filter */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#111624] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
            Lorry-Scoped Revenue Report · {lorry.registrationNumber}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            Powered directly by InvoiceService (zero duplicate revenue counting).
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'All Time' },
              { id: 'weekly', label: 'Weekly' },
              { id: 'monthly', label: 'Monthly' },
              { id: 'yearly', label: 'Yearly' },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={clsx(
                'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                period === p.id
                  ? 'border-[#f5c431]/60 bg-[#f5c431] text-[#0b101d]'
                  : 'border-white/10 bg-[#0a0e18] text-slate-300 hover:text-white'
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Primary Financial KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-blue-500/20 bg-gradient-to-br from-[#131c31] to-[#0d1322] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Invoiced</span>
            <TrendingUp className="h-4 w-4 text-blue-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-white">
            {formatINR(metrics.totalInvoiced)}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">{metrics.count} invoices</p>
        </div>

        <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-[#10201f] to-[#0c1418] p-4">
          <div className="flex items-center justify-between text-xs text-emerald-300">
            <span>Total Collected</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-emerald-300">
            {formatINR(metrics.totalCollected)}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">{metrics.paidCount} fully paid</p>
        </div>

        <div className="rounded-2xl border border-[#f5c431]/25 bg-gradient-to-br from-[#1f1c12] to-[#12110e] p-4">
          <div className="flex items-center justify-between text-xs text-[#f5c431]">
            <span>Total Outstanding</span>
            <IndianRupee className="h-4 w-4 text-[#f5c431]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-[#f5c431]">
            {formatINR(metrics.totalOutstanding)}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {metrics.overdueCount} overdue · {metrics.partialCount} partial
          </p>
        </div>
      </div>

      {/* Status Breakdown Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Paid', value: metrics.paidCount, icon: CheckCircle2, color: 'text-emerald-400' },
          { label: 'Partially Paid', value: metrics.partialCount, icon: Clock, color: 'text-blue-400' },
          { label: 'Unpaid', value: metrics.unpaidCount, icon: FileSpreadsheet, color: 'text-amber-300' },
          { label: 'Overdue', value: metrics.overdueCount, icon: AlertTriangle, color: 'text-rose-400' },
        ].map(({ label, value, icon: Icon, color }) => (
          <div
            key={label}
            className="flex items-center justify-between rounded-xl border border-white/10 bg-[#111624] p-3.5"
          >
            <div>
              <p className="text-[11px] font-semibold text-slate-400">{label}</p>
              <p className="mt-1 font-mono text-xl font-extrabold text-white">{value}</p>
            </div>
            <Icon className={clsx('h-5 w-5', color)} />
          </div>
        ))}
      </div>

      {/* Scoped Invoices Table */}
      <div className="rounded-2xl border border-white/10 bg-[#111624] overflow-hidden">
        <div className="border-b border-white/10 px-4 py-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
            Invoices in Selected Period ({scoped.length})
          </h3>
        </div>
        {scoped.length === 0 ? (
          <p className="px-4 py-10 text-center text-xs text-slate-400">
            No invoices found in this period for {lorry.registrationNumber}.
          </p>
        ) : (
          <div className="divide-y divide-white/5">
            {scoped.map((inv) => {
              const badge = STATUS_BADGE_MAP[inv.paymentStatus];
              return (
                <button
                  key={inv.invoiceId}
                  type="button"
                  onClick={() => onSelectInvoice(inv)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left text-xs transition-colors hover:bg-white/5"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-white">{inv.invoiceNumber}</p>
                    <p className="text-slate-400 truncate">
                      {inv.customer.name} · {inv.invoiceDate}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="font-mono font-bold text-white">{formatINR(inv.totalAmount)}</p>
                      <p className="font-mono text-[11px] text-[#f5c431]">
                        Due {formatINR(inv.outstandingAmount)}
                      </p>
                    </div>
                    <span className={clsx('rounded-full border px-2 py-0.5 text-[10px] font-bold', badge.badgeClass)}>
                      {badge.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
