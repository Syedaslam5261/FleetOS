import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Gauge,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import {
  MaintenanceReminderRecord,
  MaintenanceReminderStatus,
  MaintenanceReminderType,
} from '../../types/maintenance';
import {
  deriveReminderStatus,
  MaintenanceService,
} from '../../services/maintenanceService';

interface MaintenanceRemindersSectionProps {
  lorry: Lorry;
}

const REMINDER_TYPES: MaintenanceReminderType[] = [
  'Service',
  'Oil Change',
  'Tyres',
  'Brakes',
  'Insurance',
  'RC / Fitness',
  'PUC',
  'Other',
];

const STATUS_META: Record<
  MaintenanceReminderStatus,
  { label: string; badgeClass: string }
> = {
  OVERDUE: {
    label: 'Overdue',
    badgeClass: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
  },
  DUE_SOON: {
    label: 'Due Soon',
    badgeClass: 'border-[#f5c431]/40 bg-[#f5c431]/15 text-[#f5c431]',
  },
  UPCOMING: {
    label: 'Upcoming',
    badgeClass: 'border-blue-400/30 bg-blue-500/15 text-blue-300',
  },
  COMPLETED: {
    label: 'Completed',
    badgeClass: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
  },
};

export const MaintenanceRemindersSection: React.FC<MaintenanceRemindersSectionProps> = ({
  lorry,
}) => {
  const [tick, setTick] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'ALL' | MaintenanceReminderStatus>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [reminderType, setReminderType] = useState<MaintenanceReminderType>('Service');
  const [dueDate, setDueDate] = useState('');
  const [dueOdometerKm, setDueOdometerKm] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return MaintenanceService.subscribe(() => setTick((t) => t + 1));
  }, []);

  const currentOdo =
    typeof lorry.odometerReadingKm === 'number' && lorry.odometerReadingKm > 0
      ? lorry.odometerReadingKm
      : undefined;

  const reminders = useMemo(() => {
    return MaintenanceService.getReminders(lorry.id).map((r) => ({
      ...r,
      computedStatus: deriveReminderStatus(r, currentOdo),
    }));
  }, [lorry.id, currentOdo, tick]);

  // Surface nextServiceDate / nextServiceKm alerts from existing Service & Parts records
  const serviceAlerts = useMemo(() => {
    return MaintenanceService.getServices(lorry.id)
      .filter((s) => s.nextServiceDate || (s.nextServiceKm && s.nextServiceKm > 0))
      .map((s) => {
        const status = deriveReminderStatus(
          {
            status: 'UPCOMING',
            dueDate: s.nextServiceDate,
            dueOdometerKm: s.nextServiceKm,
          },
          currentOdo
        );
        return {
          id: s.id,
          serviceType: s.serviceType,
          serviceCentre: s.serviceCentre,
          dueDate: s.nextServiceDate,
          dueKm: s.nextServiceKm,
          status,
        };
      });
  }, [lorry.id, currentOdo, tick]);

  const counts = useMemo(() => {
    let overdue = 0;
    let dueSoon = 0;
    let upcoming = 0;
    let completed = 0;
    for (const r of reminders) {
      if (r.computedStatus === 'OVERDUE') overdue++;
      else if (r.computedStatus === 'DUE_SOON') dueSoon++;
      else if (r.computedStatus === 'COMPLETED') completed++;
      else upcoming++;
    }
    return { overdue, dueSoon, upcoming, completed };
  }, [reminders]);

  const filtered = useMemo(() => {
    if (statusFilter === 'ALL') return reminders;
    return reminders.filter((r) => r.computedStatus === statusFilter);
  }, [reminders, statusFilter]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setReminderType('Service');
    setDueDate('');
    setDueOdometerKm('');
    setNotes('');
    setError(null);
    setShowForm(false);
  };

  const openEdit = (r: MaintenanceReminderRecord) => {
    setEditingId(r.id);
    setTitle(r.title);
    setReminderType(r.reminderType);
    setDueDate(r.dueDate || '');
    setDueOdometerKm(r.dueOdometerKm ? String(r.dueOdometerKm) : '');
    setNotes(r.notes || '');
    setError(null);
    setShowForm(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const dueKmNum = dueOdometerKm.trim() ? Number(dueOdometerKm) : undefined;
    if (dueKmNum !== undefined && (!Number.isFinite(dueKmNum) || dueKmNum <= 0)) {
      setError('Due odometer reading must be a positive number.');
      return;
    }

    try {
      if (editingId) {
        MaintenanceService.updateReminder(editingId, {
          title,
          reminderType,
          dueDate: dueDate || undefined,
          dueOdometerKm: dueKmNum,
          notes,
          currentOdometerKm: currentOdo,
        });
      } else {
        MaintenanceService.addReminder({
          lorryId: lorry.id,
          title,
          reminderType,
          dueDate: dueDate || undefined,
          dueOdometerKm: dueKmNum,
          notes,
          currentOdometerKm: currentOdo,
        });
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save reminder.');
    }
  };

  const inputCls =
    'min-h-[44px] w-full rounded-xl border border-white/10 bg-[#080c15] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#f5c431] focus:outline-none';

  return (
    <div className="space-y-5 rounded-3xl bg-[#070a12] p-4 text-white sm:p-6">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-purple-300">
            Non-Financial Alerts · Saved Locally
          </p>
          <h2 className="mt-0.5 text-xl font-extrabold text-white">
            Maintenance Reminders —{' '}
            <span className="font-mono text-[#f5c431]">{lorry.registrationNumber}</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Current odometer:{' '}
            <span className="font-mono text-slate-200">
              {currentOdo ? `${currentOdo.toLocaleString('en-IN')} km` : 'Not recorded'}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (showForm) resetForm();
            else setShowForm(true);
          }}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#f5c431] px-4 py-2 text-xs font-extrabold text-[#0b101d] hover:bg-[#ffd24d]"
        >
          {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showForm ? 'Close Form' : 'Add Reminder'}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 p-3.5">
          <p className="text-[11px] font-semibold text-rose-300">Overdue</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-rose-200">{counts.overdue}</p>
        </div>
        <div className="rounded-2xl border border-[#f5c431]/25 bg-[#f5c431]/10 p-3.5">
          <p className="text-[11px] font-semibold text-[#f5c431]">Due Soon</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#f5c431]">{counts.dueSoon}</p>
        </div>
        <div className="rounded-2xl border border-blue-400/20 bg-blue-500/10 p-3.5">
          <p className="text-[11px] font-semibold text-blue-300">Upcoming</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-white">{counts.upcoming}</p>
        </div>
        <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-3.5">
          <p className="text-[11px] font-semibold text-emerald-300">Completed</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-300">{counts.completed}</p>
        </div>
      </div>

      {/* Add / Edit Reminder Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-[#f5c431]/30 bg-[#111624] p-4 sm:p-5"
        >
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#f5c431]">
            {editingId ? 'Edit Maintenance Reminder' : 'New Maintenance Reminder'}
          </h3>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Reminder Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Engine Oil & Filter Change"
                className={inputCls}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Reminder Type *
              </label>
              <select
                value={reminderType}
                onChange={(e) => setReminderType(e.target.value as MaintenanceReminderType)}
                className={inputCls}
              >
                {REMINDER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Due Odometer (km)
              </label>
              <input
                type="number"
                min="1"
                step="100"
                value={dueOdometerKm}
                onChange={(e) => setDueOdometerKm(e.target.value)}
                placeholder="e.g. 75000"
                className={`${inputCls} font-mono`}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Notes (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Workshop or parts note"
                className={inputCls}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[42px] rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#f5c431] px-5 py-2 text-xs font-extrabold text-[#0b101d] hover:bg-[#ffd24d]"
            >
              {editingId ? 'Save Changes' : 'Save Reminder'}
            </button>
          </div>
        </form>
      )}

      {/* Auto-Surfaced Next Service Intervals from Service & Parts Records */}
      {serviceAlerts.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#111624] p-4">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-blue-400" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
              Next Service Alerts (From Service &amp; Parts Records)
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {serviceAlerts.map((a) => {
              const meta = STATUS_META[a.status];
              return (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-[#0a0e18] p-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{a.serviceType}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400 truncate">
                      {a.dueDate ? `Due ${a.dueDate}` : ''}
                      {a.dueDate && a.dueKm ? ' · ' : ''}
                      {a.dueKm ? `Due @ ${a.dueKm.toLocaleString('en-IN')} km` : ''}
                    </p>
                  </div>
                  <span className={clsx('flex-shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold', meta.badgeClass)}>
                    {meta.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Status Filters */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: 'ALL', label: 'All' },
            { id: 'OVERDUE', label: 'Overdue' },
            { id: 'DUE_SOON', label: 'Due Soon' },
            { id: 'UPCOMING', label: 'Upcoming' },
            { id: 'COMPLETED', label: 'Completed' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setStatusFilter(f.id)}
            className={clsx(
              'flex-shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors',
              statusFilter === f.id
                ? 'border-[#f5c431]/60 bg-[#f5c431] text-[#0b101d]'
                : 'border-white/10 bg-[#111624] text-slate-300 hover:text-white'
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Reminders List */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#111624] px-6 py-12 text-center">
          <Bell className="h-8 w-8 text-slate-500" />
          <h3 className="mt-3 text-sm font-bold text-white">No reminders in this view</h3>
          <p className="mt-1 max-w-sm text-xs text-slate-400">
            Add service, tyre, brake, insurance, or PUC reminders for {lorry.registrationNumber}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filtered.map((r) => {
            const meta = STATUS_META[r.computedStatus];
            return (
              <div
                key={r.id}
                className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#111624] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-300">
                      {r.reminderType}
                    </span>
                    <span
                      className={clsx(
                        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold',
                        meta.badgeClass
                      )}
                    >
                      {r.computedStatus === 'OVERDUE' && <AlertTriangle className="h-3 w-3" />}
                      {r.computedStatus === 'DUE_SOON' && <Clock className="h-3 w-3" />}
                      {meta.label}
                    </span>
                    {r.isDemoSeed && (
                      <span className="rounded-full border border-blue-400/25 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-300">
                        Demo
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-bold text-white">{r.title}</p>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                    {r.dueDate && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-[#f5c431]" />
                        Due {r.dueDate}
                      </span>
                    )}
                    {r.dueOdometerKm && (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Gauge className="h-3.5 w-3.5 text-blue-400" />
                        {r.dueOdometerKm.toLocaleString('en-IN')} km
                      </span>
                    )}
                  </div>

                  {r.notes && <p className="text-xs text-slate-400">{r.notes}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                  {r.computedStatus !== 'COMPLETED' && (
                    <button
                      type="button"
                      onClick={() => MaintenanceService.completeReminder(r.id)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Complete
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(r)}
                    aria-label={`Edit ${r.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:text-white"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => MaintenanceService.deleteReminder(r.id)}
                    aria-label={`Delete ${r.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
