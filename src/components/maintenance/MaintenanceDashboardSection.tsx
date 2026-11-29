import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Calendar,
  ChevronRight,
  Package,
  Receipt,
  Settings,
  UserRound,
  Wrench,
} from 'lucide-react';
import { Lorry } from '../../types/lorry';
import {
  deriveReminderStatus,
  MaintenanceService,
} from '../../services/maintenanceService';
import { getMonthlyMaintenanceSummary } from '../../utils/maintenanceAnalytics';
import { formatINR } from '../../utils/formatters';

export type MaintenanceSubKey =
  | 'problems'
  | 'service'
  | 'reminders'
  | 'driver-payments'
  | 'load-handling'
  | 'other-expenses'
  | 'cost-reports';

interface MaintenanceDashboardSectionProps {
  lorry: Lorry;
  onOpenSection: (sub: MaintenanceSubKey) => void;
}

const SECTION_CARDS: {
  key: MaintenanceSubKey;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    key: 'problems',
    label: 'Problems & Repairs',
    description: 'Report breakdowns, workshop repairs & bills',
    icon: AlertTriangle,
  },
  {
    key: 'service',
    label: 'Service & Parts',
    description: 'Oil changes, spare parts & next service intervals',
    icon: Settings,
  },
  {
    key: 'reminders',
    label: 'Maintenance Reminders',
    description: 'Scheduled service, tyres, brakes, insurance & PUC alerts',
    icon: Bell,
  },
  {
    key: 'driver-payments',
    label: 'Driver Payments',
    description: 'Salary, trip bata, food allowance & balance',
    icon: UserRound,
  },
  {
    key: 'load-handling',
    label: 'Load & Handling Expenses',
    description: 'Cargo details, loading & unloading charges',
    icon: Package,
  },
  {
    key: 'other-expenses',
    label: 'Other Lorry Expenses',
    description: 'Tolls, parking, washing, permits & roadside',
    icon: Receipt,
  },
  {
    key: 'cost-reports',
    label: 'Cost Reports',
    description: 'Trip-wise, weekly, monthly & yearly totals',
    icon: BarChart3,
  },
];

const MONTHS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

export const MaintenanceDashboardSection: React.FC<MaintenanceDashboardSectionProps> = ({
  lorry,
  onOpenSection,
}) => {
  const [selectedYear, setSelectedYear] = useState('2026');
  const [selectedMonth, setSelectedMonth] = useState('11');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    return MaintenanceService.subscribe(() => setTick((t) => t + 1));
  }, []);

  const monthStr = `${selectedYear}-${selectedMonth}`;
  const monthLabel = `${MONTHS.find((m) => m.value === selectedMonth)?.label ?? selectedMonth} ${selectedYear}`;

  const summary = useMemo(
    () => getMonthlyMaintenanceSummary(lorry.id, monthStr),
    [lorry.id, monthStr, tick]
  );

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

  const breakdownItems = useMemo(() => {
    const items = [
      { label: 'Repairs', amount: summary.totalRepairCost, color: 'bg-rose-500', dot: 'bg-rose-500' },
      { label: 'Service & Parts', amount: summary.serviceCost, color: 'bg-blue-500', dot: 'bg-blue-500' },
      { label: 'Driver Paid', amount: summary.driverPaymentsPaid, color: 'bg-emerald-500', dot: 'bg-emerald-500' },
      { label: 'Load & Handling', amount: summary.loadingUnloadingCost, color: 'bg-[#f5c431]', dot: 'bg-[#f5c431]' },
      { label: 'Other Expenses', amount: summary.otherExpensesCost, color: 'bg-purple-400', dot: 'bg-purple-400' },
    ];
    const total = items.reduce((s, i) => s + i.amount, 0);
    return { items, total };
  }, [summary]);

  return (
    <div className="space-y-6 rounded-3xl bg-[#070a12] p-4 text-white sm:p-6">
      {/* Header Row with Reporting Month Selector */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#111624] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Wrench className="h-5 w-5 text-purple-300" />
            <h1 className="text-lg font-extrabold text-white sm:text-xl">
              Maintenance &amp; Lorry Cost Management
            </h1>
            <span className="rounded-full border border-blue-400/25 bg-blue-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-200">
              Demo fleet data · Saved locally
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Lorry <span className="font-mono font-bold text-[#f5c431]">{lorry.registrationNumber}</span> · Reporting Month:{' '}
            <span className="font-semibold text-white">{monthLabel}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#080c15] px-3 py-1.5">
            <Calendar className="h-4 w-4 flex-shrink-0 text-[#f5c431]" />
            <select
              aria-label="Reporting month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="min-h-[36px] bg-transparent text-xs font-semibold text-white focus:outline-none"
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value} className="bg-[#111624] text-white">
                  {m.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Reporting year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="min-h-[36px] bg-transparent text-xs font-semibold text-white focus:outline-none"
            >
              {['2025', '2026', '2027'].map((y) => (
                <option key={y} value={y} className="bg-[#111624] text-white">
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-white/10 bg-[#111624] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Total Repair Costs
          </p>
          <p className="mt-1.5 font-mono text-lg font-extrabold text-white sm:text-xl">
            {formatINR(summary.totalRepairCost)}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Service: {formatINR(summary.serviceCost)}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#111624] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Reported Problems
          </p>
          <p className="mt-1.5 font-mono text-lg font-extrabold text-white sm:text-xl">
            {summary.reportedProblemsCount}
          </p>
          <p className="mt-1 text-[11px] font-medium text-[#f5c431]">
            {summary.pendingProblemsCount > 0
              ? `${summary.pendingProblemsCount} pending / in progress`
              : 'All resolved'}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#111624] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Driver Payments
          </p>
          <p className="mt-1.5 font-mono text-lg font-extrabold text-emerald-300 sm:text-xl">
            {formatINR(summary.driverPaymentsPaid)}
          </p>
          <p className="mt-1 text-[11px] font-medium text-rose-300">
            Pending: {formatINR(summary.driverPaymentsPending)}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#111624] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Load &amp; Unloading
          </p>
          <p className="mt-1.5 font-mono text-lg font-extrabold text-white sm:text-xl">
            {formatINR(summary.loadingUnloadingCost)}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">Handling &amp; labour</p>
        </div>

        <div className="col-span-2 rounded-2xl border border-white/10 bg-[#111624] p-4 sm:col-span-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Other Expenses
          </p>
          <p className="mt-1.5 font-mono text-lg font-extrabold text-white sm:text-xl">
            {formatINR(summary.otherExpensesCost)}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">Tolls, parking &amp; misc</p>
        </div>
      </div>

      {/* Monthly Expense Breakdown */}
      <div className="rounded-2xl border border-white/10 bg-[#111624] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">
              Monthly Expense Breakdown ({monthLabel})
            </h2>
            <p className="text-xs text-slate-400">
              Maintenance, driver paid, handling &amp; other lorry costs (excludes diesel — see Cost Reports for consolidated total)
            </p>
          </div>
          <span className="font-mono text-base font-extrabold text-[#f5c431]">
            {formatINR(breakdownItems.total)}
          </span>
        </div>

        {breakdownItems.total > 0 ? (
          <div className="mt-4 space-y-3">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/10">
              {breakdownItems.items
                .filter((i) => i.amount > 0)
                .map((item) => (
                  <div
                    key={item.label}
                    style={{ width: `${(item.amount / breakdownItems.total) * 100}%` }}
                    className={`${item.color} transition-all`}
                    title={`${item.label}: ${formatINR(item.amount)}`}
                  />
                ))}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {breakdownItems.items.map((item) => {
                const pct =
                  breakdownItems.total > 0
                    ? Math.round((item.amount / breakdownItems.total) * 100)
                    : 0;
                return (
                  <div
                    key={item.label}
                    className="flex items-center gap-2 rounded-xl border border-white/5 bg-[#0a0e18] px-2.5 py-2"
                  >
                    <span className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${item.dot}`} />
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-medium text-slate-400">{item.label}</p>
                      <p className="font-mono text-xs font-bold text-white">
                        {formatINR(item.amount)}{' '}
                        <span className="font-normal text-slate-500">({pct}%)</span>
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="mt-3 rounded-xl border border-white/5 bg-[#0a0e18] px-3 py-4 text-center text-xs text-slate-400">
            No maintenance or operating costs recorded for {lorry.registrationNumber} in {monthLabel}.
          </p>
        )}
      </div>

      {/* 7 Section Navigation Cards */}
      <div className="space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
          Manage Maintenance &amp; Costs
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SECTION_CARDS.map(({ key, label, description, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => onOpenSection(key)}
              className="group flex min-h-[84px] w-full items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#111624] p-4 text-left transition-all hover:border-[#f5c431]/40 hover:bg-[#161d2e] focus:outline-none focus:ring-2 focus:ring-[#f5c431]/50"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0a0e18] text-purple-300 transition-colors group-hover:border-[#f5c431]/40 group-hover:text-[#f5c431]">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-bold text-white sm:text-base">
                      {label}
                    </span>
                    {key === 'problems' && summary.pendingProblemsCount > 0 && (
                      <span className="rounded-full border border-[#f5c431]/40 bg-[#f5c431]/15 px-2 py-0.5 text-[10px] font-bold text-[#f5c431]">
                        {summary.pendingProblemsCount} Open
                      </span>
                    )}
                    {key === 'reminders' && urgentReminderCount > 0 && (
                      <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                        {urgentReminderCount} Due
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-slate-400">{description}</p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 flex-shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-[#f5c431]" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
