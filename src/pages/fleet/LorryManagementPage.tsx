import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Navigation,
  Plus,
  Search,
  SearchX,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { AddLorryModal } from '../../components/fleet/AddLorryModal';
import { DeleteLorryModal } from '../../components/fleet/DeleteLorryModal';
import { LorryVehicleCard } from '../../components/fleet/LorryVehicleCard';
import {
  AllServicesPopup,
  PopupServiceTile,
} from '../../components/fleet/AllServicesPopup';
import { Lorry } from '../../types/lorry';
import { LorryService } from '../../services/lorryService';
import { LorryRecordsService } from '../../services/lorryRecordsService';

type HomeStatusFilter = 'ALL' | 'AVAILABLE' | 'ON_TRIP' | 'MAINTENANCE';
type HomeSortBy = 'recent' | 'reg' | 'status';

const STATUS_FILTER_PILLS: Array<{ id: HomeStatusFilter; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'AVAILABLE', label: 'Available' },
  { id: 'ON_TRIP', label: 'On Trip' },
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

  // Search, Filter & Sort State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<HomeStatusFilter>('ALL');
  const [sortBy, setSortBy] = useState<HomeSortBy>('recent');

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
      onTrip: metrics.onTripLorries,
      maintenance: metrics.maintenanceLorries,
    };
  }, [metrics]);

  // Filter & Sort Lorries by registration number, vehicle model, manufacturer, driver, or location
  const filteredLorries = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    const compact = trimmed.replace(/\s+/g, '');

    const matched = lorries.filter((lorry) => {
      if (trimmed) {
        const regCompact = lorry.registrationNumber.toLowerCase().replace(/\s+/g, '');
        const driver = (lorry.driverName || '').toLowerCase();
        const model = lorry.model.toLowerCase();
        const manufacturer = lorry.manufacturer.toLowerCase();
        const locationReport = LorryRecordsService.getLocationReport(lorry.id);
        const location = (lorry.lastKnownLocation || locationReport?.place || '').toLowerCase();

        const isMatch =
          regCompact.includes(compact) ||
          driver.includes(trimmed) ||
          model.includes(trimmed) ||
          manufacturer.includes(trimmed) ||
          location.includes(trimmed);

        if (!isMatch) return false;
      }

      if (statusFilter === 'AVAILABLE') {
        return lorry.status === 'Available' || lorry.status === 'Active';
      }
      if (statusFilter === 'ON_TRIP') {
        return lorry.status === 'On Trip';
      }
      if (statusFilter === 'MAINTENANCE') {
        return lorry.status === 'Maintenance';
      }

      return true;
    });

    const sorted = [...matched];
    if (sortBy === 'reg') {
      sorted.sort((a, b) => a.registrationNumber.localeCompare(b.registrationNumber));
    } else if (sortBy === 'status') {
      sorted.sort((a, b) => a.status.localeCompare(b.status));
    } else {
      sorted.sort((a, b) => {
        const timeA = new Date(a.createdAt || a.updatedAt).getTime();
        const timeB = new Date(b.createdAt || b.updatedAt).getTime();
        return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA);
      });
    }

    return sorted;
  }, [lorries, searchQuery, statusFilter, sortBy]);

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
    <div className="min-h-screen w-full bg-[#060709] text-[#F4F4F5] fleetos-home-font flex flex-col">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full border border-[#86EFAC]/30 bg-[#17181C] px-4 py-2.5 text-[#F4F4F5] shadow-2xl">
          <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-[#86EFAC]" />
          <span className="text-xs font-semibold">{toastMessage}</span>
        </div>
      )}

      {/* Top Navigation Bar (No Sidebar) */}
      <header className="sticky top-0 z-30 border-b border-[#1F2228] bg-[#060709]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 md:gap-4 md:px-6">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => navigate('/fleet')}
            className="flex shrink-0 items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FACC15] text-[#0A0B0D]">
              <Truck className="h-[18px] w-[18px] stroke-[2.2]" />
            </div>
            <div className="flex flex-col">
              <span className="text-[17px] font-bold leading-none text-[#F4F4F5]">
                FleetOS
              </span>
              <span className="mt-0.5 hidden text-xs font-medium leading-none text-[#A1A1AA] sm:inline">
                Fleet Operations
              </span>
            </div>
          </button>

          {/* Reference-Style Pill Search Bar with Subtle Yellow Bottom Glow (Desktop) */}
          <div className="mx-4 hidden max-w-sm flex-1 md:flex">
            <label className="relative flex w-full items-center">
              <span className="sr-only">Global fleet search</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-4 h-4 w-4 text-[#A1A1AA]"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search lorry plate, driver, or location..."
                className="search-pill-glow w-full rounded-full border border-[#272A30] bg-[#121316] py-2 pl-11 pr-9 text-sm text-[#F4F4F5] placeholder:text-[#A1A1AA] transition-colors focus:border-[#FACC15] focus:outline-none focus:ring-1 focus:ring-[#FACC15]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 rounded-full p-1 text-[#A1A1AA] hover:text-[#F4F4F5]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>
          </div>

          {/* Right Controls: Notifications, Profile, Add Lorry */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-label={`Fleet notifications (${maintenanceVehicles.length} alerts)`}
                aria-expanded={showNotifications}
                onClick={() => setShowNotifications((prev) => !prev)}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#272A30] bg-[#17181C] text-[#A1A1AA] transition-colors hover:border-[#FACC15] hover:text-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
              >
                <Bell className="h-4 w-4" />
                {maintenanceVehicles.length > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#FACC15] px-1.5 text-[11px] font-semibold text-[#0A0B0D] tabular-nums">
                    {maintenanceVehicles.length}
                  </span>
                )}
              </button>

              {/* Notifications Popover */}
              {showNotifications && (
                <div className="absolute right-0 top-11 z-40 w-72 sm:w-80 rounded-[20px] border border-[#272A30] bg-[#17181C] p-4 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-[#272A30] pb-2.5">
                    <p className="text-[15px] font-semibold text-[#F4F4F5]">Fleet Alerts</p>
                    <button
                      type="button"
                      aria-label="Close alerts"
                      onClick={() => setShowNotifications(false)}
                      className="rounded-full p-1 text-[#A1A1AA] hover:bg-[#121316] hover:text-[#F4F4F5]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  {maintenanceVehicles.length === 0 ? (
                    <p className="py-4 text-[13px] text-[#A1A1AA]">
                      All registered vehicles are operational.
                    </p>
                  ) : (
                    <ul className="mt-2 divide-y divide-[#272A30]">
                      {maintenanceVehicles.slice(0, 5).map((v) => (
                        <li key={v.id} className="py-2.5 first:pt-1 last:pb-0">
                          <button
                            type="button"
                            onClick={() => {
                              setShowNotifications(false);
                              handleOpenServicesPopup(v);
                            }}
                            className="flex w-full items-center justify-between gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-[#121316]"
                          >
                            <div className="min-w-0">
                              <p className="font-mono text-xs font-bold text-[#FDE68A] truncate">
                                {v.registrationNumber}
                              </p>
                              <p className="text-xs text-[#A1A1AA] truncate">
                                {v.model} · In Maintenance
                              </p>
                            </div>
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#78350F] text-[#FDE68A]">
                              <Wrench className="h-3.5 w-3.5" />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Generic Fleet Owner Profile (No hardcoded personal names) */}
            <div
              title="Fleet Owner Account"
              className="hidden items-center gap-2.5 border-l border-[#272A30] pl-3 sm:flex"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#272A30] bg-[#16283D] text-xs font-bold tracking-wide text-[#FACC15]">
                FO
              </div>
              <div className="hidden flex-col lg:flex">
                <span className="text-sm font-semibold leading-tight text-[#F4F4F5]">
                  Fleet Owner
                </span>
                <span className="text-xs font-medium leading-tight text-[#A1A1AA]">
                  Fleet Operations
                </span>
              </div>
            </div>

            {/* Prominent Add Lorry Pill CTA */}
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#FACC15] px-3.5 py-2 text-sm font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] sm:px-4"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>Add Lorry</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-9 px-4 py-6 md:px-6 md:py-8">
        {/* Page Heading & Bento Summary Strip */}
        <section aria-labelledby="summary-heading" className="flex flex-col gap-6">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div className="flex flex-col gap-1">
              <h1
                id="summary-heading"
                className="text-[24px] font-bold leading-tight tracking-[-0.4px] text-[#F4F4F5] sm:text-[26px]"
              >
                Fleet Overview
              </h1>
              <p className="text-sm text-[#A1A1AA]">
                Monitor every registered lorry, assigned driver, and live operational status.
              </p>
            </div>
            <span className="text-[13px] text-[#A1A1AA] tabular-nums">
              Saved locally · {lorries.length} {lorries.length === 1 ? 'lorry' : 'lorries'} tracked
            </span>
          </div>

          {/* 4 Bento Gradient KPI Summary Cards */}
          <div className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4 lg:gap-6 items-stretch">
            <OverviewCard
              label="Total Lorries"
              value={overviewCounts.total}
              sublabel="Active fleet"
              sublabelClass="text-[#A1A1AA]"
              icon={<Truck className="h-4 w-4" />}
              iconBgClass="bg-[#060709]/60 text-[#FACC15]"
              active={statusFilter === 'ALL'}
              onClick={() => setStatusFilter('ALL')}
            />
            <OverviewCard
              label="Available"
              value={overviewCounts.available}
              sublabel="Ready"
              sublabelClass="text-[#86EFAC]"
              icon={<CheckCircle2 className="h-4 w-4" />}
              iconBgClass="bg-[#14532D] text-[#86EFAC]"
              active={statusFilter === 'AVAILABLE'}
              onClick={() => setStatusFilter('AVAILABLE')}
            />
            <OverviewCard
              label="On Trip"
              value={overviewCounts.onTrip}
              sublabel="En route"
              sublabelClass="text-[#93C5FD]"
              icon={<Navigation className="h-4 w-4" />}
              iconBgClass="bg-[#1E3A5F] text-[#93C5FD]"
              active={statusFilter === 'ON_TRIP'}
              onClick={() => setStatusFilter('ON_TRIP')}
            />
            <OverviewCard
              label="Maintenance"
              value={overviewCounts.maintenance}
              sublabel="In service bay"
              sublabelClass="text-[#FDE68A]"
              icon={<Wrench className="h-4 w-4" />}
              iconBgClass="bg-[#78350F] text-[#FDE68A]"
              active={statusFilter === 'MAINTENANCE'}
              onClick={() => setStatusFilter('MAINTENANCE')}
            />
          </div>
        </section>

        {/* Registered Lorries Section */}
        <section aria-labelledby="fleet-heading" className="flex flex-col gap-6">
          {/* Section Header + Filter / Search / Sort Toolbar */}
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h2
                  id="fleet-heading"
                  className="text-[20px] font-bold tracking-[-0.25px] text-[#F4F4F5]"
                >
                  Registered Lorries
                </h2>
                <span className="inline-flex items-center rounded-full border border-[#272A30] bg-[#17181C] px-3 py-0.5 text-xs font-semibold text-[#F4F4F5] tabular-nums">
                  {filteredLorries.length}{' '}
                  {filteredLorries.length === 1 ? 'vehicle' : 'vehicles'}
                </span>
              </div>

              {/* Sort Control */}
              <div className="flex items-center gap-2">
                <label
                  htmlFor="fleet-sort-select"
                  className="text-xs font-semibold text-[#A1A1AA]"
                >
                  Sort by
                </label>
                <select
                  id="fleet-sort-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as HomeSortBy)}
                  className="rounded-full border border-[#272A30] bg-[#121316] px-4 py-1.5 text-[13px] text-[#F4F4F5] focus:border-[#FACC15] focus:outline-none focus:ring-1 focus:ring-[#FACC15]"
                >
                  <option value="recent">Recently Added</option>
                  <option value="reg">Registration No. (A–Z)</option>
                  <option value="status">Status</option>
                </select>
              </div>
            </div>

            {/* Filter Bar: Status Pills + Inline Search */}
            <div className="flex flex-col justify-between gap-4 rounded-[20px] border border-[#272A30] bg-[#121316] p-4 lg:flex-row lg:items-center">
              {/* Status Filter Pills */}
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Filter lorries by status"
              >
                {STATUS_FILTER_PILLS.map((pill) => {
                  const isSelected = statusFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setStatusFilter(pill.id)}
                      className={clsx(
                        'rounded-full px-4 py-1.5 text-xs font-semibold transition-colors',
                        isSelected
                          ? 'bg-[#FACC15] text-[#0A0B0D]'
                          : 'border border-[#272A30] bg-[#17181C] text-[#A1A1AA] hover:text-[#F4F4F5]'
                      )}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              {/* Section Search Input */}
              <label className="relative flex w-full items-center lg:w-96">
                <span className="sr-only">Filter lorries</span>
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 h-4 w-4 text-[#A1A1AA]"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by plate, driver, or location..."
                  className="search-pill-glow w-full rounded-full border border-[#272A30] bg-[#060709] py-2 pl-11 pr-9 text-sm text-[#F4F4F5] placeholder:text-[#A1A1AA] transition-colors focus:border-[#FACC15] focus:outline-none focus:ring-1 focus:ring-[#FACC15]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear filter search"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 rounded-full p-1 text-[#A1A1AA] hover:text-[#F4F4F5]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </label>
            </div>
          </div>

          {/* Vehicle Cards Grid or Clean Empty State */}
          {filteredLorries.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-4 rounded-[20px] border border-[#272A30] bg-[#121316] p-8 text-center sm:p-10">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#17181C] text-[#A1A1AA]">
                {hasActiveFilters ? (
                  <SearchX className="h-5 w-5" />
                ) : (
                  <Truck className="h-5 w-5" />
                )}
              </span>
              <div className="flex max-w-md flex-col gap-1">
                <h3 className="text-[17px] font-bold text-[#F4F4F5]">
                  {hasActiveFilters
                    ? 'No matching lorries found'
                    : 'No lorries registered yet'}
                </h3>
                <p className="text-sm text-[#A1A1AA]">
                  {hasActiveFilters
                    ? 'Try clearing your search query or switching the status filter to view all registered vehicles.'
                    : 'Register your first lorry to start tracking trips, diesel, maintenance, and invoices.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('ALL');
                    }}
                    className="rounded-full border border-[#272A30] bg-[#17181C] px-4 py-2 text-sm font-semibold text-[#F4F4F5] transition-colors hover:border-[#FACC15]"
                  >
                    Reset Filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenAddModal}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#FACC15] px-4 py-2 text-sm font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047]"
                >
                  <Plus className="h-4 w-4 stroke-[2.5]" />
                  Add Lorry
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 items-stretch">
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
  sublabel: string;
  sublabelClass: string;
  icon: React.ReactNode;
  iconBgClass: string;
  active: boolean;
  onClick: () => void;
}

const OverviewCard: React.FC<OverviewCardProps> = ({
  label,
  value,
  sublabel,
  sublabelClass,
  icon,
  iconBgClass,
  active,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={clsx(
      'flex h-full flex-col justify-between gap-3 rounded-[20px] border bg-gradient-to-br from-[#16283D] to-[#17181C] p-4 text-left transition-all sm:p-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]',
      active
        ? 'border-[#FACC15] ring-1 ring-[#FACC15]/50'
        : 'border-[#272A30] hover:border-[#FACC15]/60'
    )}
  >
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-[#A1A1AA]">{label}</span>
      <span
        className={clsx(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
          iconBgClass
        )}
      >
        {icon}
      </span>
    </div>
    <div className="flex items-baseline justify-between gap-2">
      <p className="text-[26px] font-bold leading-8 tracking-[-0.5px] text-[#F4F4F5] tabular-nums md:text-[34px] md:leading-10 md:tracking-[-0.75px]">
        {value}
      </p>
      <span className={clsx('text-xs font-medium', sublabelClass)}>
        {sublabel}
      </span>
    </div>
  </button>
);
