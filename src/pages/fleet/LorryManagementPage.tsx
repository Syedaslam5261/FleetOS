import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Navigation,
  Plus,
  Search,
  Truck,
  Wrench,
  X,
  ShieldCheck,
  Info,
} from 'lucide-react';
import { clsx } from 'clsx';
import { AddLorryModal } from '../../components/fleet/AddLorryModal';
import { DeleteLorryModal } from '../../components/fleet/DeleteLorryModal';
import { LorryVehicleCard } from '../../components/fleet/LorryVehicleCard';
import {
  AllServicesPopup,
  PopupServiceTile,
} from '../../components/fleet/AllServicesPopup';
import { FleetOSLogo } from '../../components/common/FleetOSBrand';
import { Lorry } from '../../types/lorry';
import { LorryService } from '../../services/lorryService';

type HomeStatusFilter = 'ALL' | 'AVAILABLE' | 'ON_JOURNEY' | 'MAINTENANCE';

const STATUS_FILTER_PILLS: Array<{ id: HomeStatusFilter; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'AVAILABLE', label: 'Available' },
  { id: 'ON_JOURNEY', label: 'On Journey' },
  { id: 'MAINTENANCE', label: 'Maintenance' },
];

export const LorryManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [lorries, setLorries] = useState<Lorry[]>(() => LorryService.getAllLorries());
  const [metrics, setMetrics] = useState(() => LorryService.getSummaryMetrics());

  // Deep-linkable All Services popup state (?services=<lorryId>)
  const selectedPopupLorryId = searchParams.get('services');
  const selectedPopupLorry = useMemo(() => {
    if (!selectedPopupLorryId) return null;
    return lorries.find((l) => l.id === selectedPopupLorryId) ?? null;
  }, [lorries, selectedPopupLorryId]);

  const handleOpenServicesPopup = useCallback(
    (lorry: Lorry) => {
      navigate(`/fleet?services=${encodeURIComponent(lorry.id)}`);
    },
    [navigate]
  );

  const handleCloseServicesPopup = useCallback(() => {
    navigate('/fleet');
  }, [navigate]);

  const handleSelectPopupService = useCallback(
    (lorry: Lorry, tile: PopupServiceTile) => {
      navigate(`/fleet/${lorry.id}${tile.targetPath}`, {
        state: {
          fromHomeServicesPopup: true,
          returnLorryId: lorry.id,
          fromServiceId: tile.id,
        },
      });
    },
    [navigate]
  );

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<HomeStatusFilter>('ALL');

  // Header Notification Popover
  const [showNotifications, setShowNotifications] = useState(false);

  // Modal Controls
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [lorryToEdit, setLorryToEdit] = useState<Lorry | null>(null);
  const [lorryToDelete, setLorryToDelete] = useState<Lorry | null>(null);

  // Toast Notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = LorryService.subscribe(() => {
      setLorries(LorryService.getAllLorries());
      setMetrics(LorryService.getSummaryMetrics());
    });
    return unsubscribe;
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // Compute accurate Fleet Overview KPIs from live LorryService state
  // Available combines 'Available' and 'Active' ready-to-dispatch vehicles
  const overviewCounts = useMemo(() => {
    const availableCount = metrics.availableLorries + metrics.activeLorries;
    return {
      total: metrics.totalLorries,
      available: availableCount,
      onJourney: metrics.onTripLorries,
      maintenance: metrics.maintenanceLorries,
    };
  }, [metrics]);

  // Filter Lorries by registration number, vehicle model, manufacturer, or driver name
  const filteredLorries = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    const compact = trimmed.replace(/\s+/g, '');

    return lorries.filter((lorry) => {
      if (trimmed) {
        const regCompact = lorry.registrationNumber.toLowerCase().replace(/\s+/g, '');
        const driver = (lorry.driverName || '').toLowerCase();
        const model = lorry.model.toLowerCase();
        const manufacturer = lorry.manufacturer.toLowerCase();

        const matches =
          regCompact.includes(compact) ||
          driver.includes(trimmed) ||
          model.includes(trimmed) ||
          manufacturer.includes(trimmed);

        if (!matches) return false;
      }

      if (statusFilter === 'AVAILABLE') {
        return lorry.status === 'Available' || lorry.status === 'Active';
      }
      if (statusFilter === 'ON_JOURNEY') {
        return lorry.status === 'On Trip';
      }
      if (statusFilter === 'MAINTENANCE') {
        return lorry.status === 'Maintenance';
      }

      return true;
    });
  }, [lorries, searchQuery, statusFilter]);

  const maintenanceVehicles = useMemo(
    () => lorries.filter((l) => l.status === 'Maintenance'),
    [lorries]
  );

  const handleOpenAddModal = () => {
    setLorryToEdit(null);
    setIsAddModalOpen(true);
  };

  const handleOpenEditModal = (lorry: Lorry) => {
    setLorryToEdit(lorry);
    setIsAddModalOpen(true);
  };

  const handleLorrySaved = (savedLorry: Lorry) => {
    if (lorryToEdit) {
      showToast(`Lorry ${savedLorry.registrationNumber} updated successfully.`);
    } else {
      showToast(`Lorry ${savedLorry.registrationNumber} registered to your fleet.`);
    }
  };

  const handleDeleteLorry = (lorryId: string) => {
    const target = lorries.find((l) => l.id === lorryId);
    const success = LorryService.deleteLorry(lorryId);
    if (success) {
      showToast(`Lorry ${target?.registrationNumber || lorryId} archived safely.`);
    }
  };

  const hasActiveFilters = searchQuery.trim().length > 0 || statusFilter !== 'ALL';

  return (
    <div className="min-h-screen w-full bg-[#05070b] text-white">
      {/* Subtle Top Ambient Blue Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.18),transparent_70%)]"
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-[#111622] px-4 py-3 text-white shadow-2xl">
          <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-400" />
          <span className="text-xs font-semibold">{toastMessage}</span>
        </div>
      )}

      {/* Top Sticky App Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#05070b]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <FleetOSLogo variant="dark" subtitle="Fleet Home" />

          <div className="relative flex items-center gap-2.5">
            {/* Notification Bell */}
            <button
              type="button"
              aria-label="Fleet notifications"
              onClick={() => setShowNotifications((prev) => !prev)}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#111622] text-slate-300 transition-colors hover:border-blue-400/40 hover:text-white"
            >
              <Bell className="h-4 w-4" />
              {maintenanceVehicles.length > 0 && (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#f5c431] ring-2 ring-[#111622]" />
              )}
            </button>

            {/* Owner Profile Avatar (Generic — no hardcoded real owner name) */}
            <div
              title="Fleet Owner Account (Demo)"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#f5c431]/30 bg-gradient-to-br from-[#1b2438] to-[#0f1524] text-xs font-extrabold tracking-wide text-[#f5c431]"
            >
              FO
            </div>

            {/* Notification Popover */}
            {showNotifications && (
              <div className="absolute right-0 top-12 z-40 w-72 rounded-2xl border border-white/10 bg-[#111622] p-3.5 shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <p className="text-xs font-bold text-white">Fleet Alerts</p>
                  <button
                    type="button"
                    onClick={() => setShowNotifications(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-white/5 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {maintenanceVehicles.length === 0 ? (
                  <p className="py-3 text-xs text-slate-400">
                    All registered vehicles are operational.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {maintenanceVehicles.slice(0, 4).map((v) => (
                      <li
                        key={v.id}
                        onClick={() => {
                          setShowNotifications(false);
                          handleOpenServicesPopup(v);
                        }}
                        className="flex cursor-pointer items-center justify-between rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-xs hover:bg-amber-400/15"
                      >
                        <div className="min-w-0">
                          <p className="font-mono font-bold text-amber-200 truncate">
                            {v.registrationNumber}
                          </p>
                          <p className="text-[11px] text-amber-100/75 truncate">
                            In Maintenance
                          </p>
                        </div>
                        <Wrench className="h-3.5 w-3.5 flex-shrink-0 text-amber-300" />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Mobile-First Content Container */}
      <main className="relative mx-auto max-w-6xl space-y-6 px-4 pb-16 pt-5 sm:px-6">
        {/* Welcome Banner + Prominent Register New Lorry CTA */}
        <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
              Fleet Operations
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Welcome back, Fleet Owner
            </h1>
            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
              Select a registered lorry to manage trips, diesel, maintenance, and invoices.
            </p>
          </div>

          <button
            type="button"
            onClick={handleOpenAddModal}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#f5c431] px-5 py-3 text-sm font-extrabold text-[#0b101d] shadow-[0_8px_24px_rgba(245,196,49,0.28)] transition-all hover:bg-[#ffd24d] active:scale-[0.99] sm:w-auto"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            Register New Lorry
          </button>
        </section>

        {/* Fleet Overview: 4 Live Metric Cards */}
        <section aria-label="Fleet Overview" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <OverviewCard
            label="Total Lorries"
            value={overviewCounts.total}
            icon={<Truck className="h-4 w-4 text-blue-400" />}
            accentClass="border-blue-500/25 bg-gradient-to-br from-[#131c31] to-[#0d1322]"
            active={statusFilter === 'ALL'}
            onClick={() => setStatusFilter('ALL')}
          />
          <OverviewCard
            label="Available"
            value={overviewCounts.available}
            icon={<ShieldCheck className="h-4 w-4 text-emerald-400" />}
            accentClass="border-emerald-500/20 bg-gradient-to-br from-[#101e1f] to-[#0c1318]"
            active={statusFilter === 'AVAILABLE'}
            onClick={() => setStatusFilter('AVAILABLE')}
          />
          <OverviewCard
            label="On Journey"
            value={overviewCounts.onJourney}
            icon={<Navigation className="h-4 w-4 text-sky-400" />}
            accentClass="border-sky-500/20 bg-gradient-to-br from-[#101c2d] to-[#0c121e]"
            active={statusFilter === 'ON_JOURNEY'}
            onClick={() => setStatusFilter('ON_JOURNEY')}
          />
          <OverviewCard
            label="Maintenance"
            value={overviewCounts.maintenance}
            icon={<Wrench className="h-4 w-4 text-[#f5c431]" />}
            accentClass="border-amber-400/20 bg-gradient-to-br from-[#1e1b13] to-[#12110e]"
            active={statusFilter === 'MAINTENANCE'}
            onClick={() => setStatusFilter('MAINTENANCE')}
          />
        </section>

        {/* Search & Filter Controls */}
        <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0e1320]/90 p-3.5 sm:p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by registration number, model, or driver..."
              aria-label="Search registered lorries"
              className="h-11 w-full rounded-xl border border-white/10 bg-[#070a12] pl-10 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {STATUS_FILTER_PILLS.map((pill) => {
              const isSelected = statusFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={clsx(
                    'flex-shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all',
                    isSelected
                      ? 'border-[#f5c431]/60 bg-[#f5c431] text-[#0b101d] shadow-sm'
                      : 'border-white/10 bg-[#131927] text-slate-300 hover:border-white/25 hover:text-white'
                  )}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Registered Lorries Section Header */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold tracking-tight text-white sm:text-lg">
                Registered Lorries
                <span className="ml-2 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-300">
                  {filteredLorries.length}
                </span>
              </h2>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/20 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-200">
              <Info className="h-3 w-3 text-blue-400" />
              Demo fleet data · Saved locally
            </div>
          </div>

          {/* Vehicle Cards Grid or Clean Empty State */}
          {filteredLorries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#0e1320]/70 px-6 py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[#151c2d] text-slate-400">
                <Truck className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-bold text-white">
                {hasActiveFilters ? 'No matching lorries found' : 'No lorries registered yet'}
              </h3>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                {hasActiveFilters
                  ? 'Try adjusting your search query or status filter to see your registered fleet.'
                  : 'Register your first lorry to start tracking journeys, diesel, maintenance, and invoices.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('ALL');
                    }}
                    className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                  >
                    Reset Filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenAddModal}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#f5c431] px-4 py-2.5 text-xs font-extrabold text-[#0b101d] hover:bg-[#ffd24d]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Register New Lorry
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredLorries.map((lorry) => (
                <LorryVehicleCard
                  key={lorry.id}
                  lorry={lorry}
                  onSelect={handleOpenServicesPopup}
                  onEdit={handleOpenEditModal}
                  onDelete={(target) => setLorryToDelete(target)}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {/* All Services Popup (Phase 3) — opens directly over Home Screen */}
      <AllServicesPopup
        lorry={selectedPopupLorry}
        onClose={handleCloseServicesPopup}
        onSelectService={handleSelectPopupService}
      />

      {/* Register / Edit Lorry Modal */}
      <AddLorryModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setLorryToEdit(null);
        }}
        onSave={handleLorrySaved}
        lorryToEdit={lorryToEdit}
      />

      {/* Safe Archive Confirmation Modal */}
      <DeleteLorryModal
        isOpen={!!lorryToDelete}
        lorry={lorryToDelete}
        onClose={() => setLorryToDelete(null)}
        onConfirmDelete={handleDeleteLorry}
      />
    </div>
  );
};

interface OverviewCardProps {
  label: string;
  value: number;
  icon: React.ReactNode;
  accentClass: string;
  active: boolean;
  onClick: () => void;
}

const OverviewCard: React.FC<OverviewCardProps> = ({
  label,
  value,
  icon,
  accentClass,
  active,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={clsx(
      'flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-all',
      accentClass,
      active
        ? 'ring-2 ring-[#f5c431]/70 border-[#f5c431]/50'
        : 'hover:border-white/25'
    )}
  >
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-semibold text-slate-400">{label}</span>
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-black/30 border border-white/5">
        {icon}
      </span>
    </div>
    <p className="mt-2.5 font-mono text-2xl font-extrabold tracking-tight text-white">
      {value}
    </p>
  </button>
);
