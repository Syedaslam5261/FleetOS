import React, { useEffect, useRef } from 'react';
import {
  BarChart3,
  Bookmark,
  BookmarkCheck,
  Calculator,
  ChevronRight,
  FilePlus2,
  FileSpreadsheet,
  Fuel,
  History,
  Radio,
  Route,
  TrendingUp,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import { SECTION_ICON_SYSTEM } from '../common/FleetOSBrand';
import { getDisplayStatus } from './LorryVehicleCard';
import { NavigationStateStore } from '../../utils/navigationStateStore';

export interface PopupServiceTile {
  id: string;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  /** Relative path appended to `/fleet/${lorry.id}` */
  targetPath: string;
  iconColorClass: string;
}

export interface PopupServiceGroup {
  id: 'maps' | 'diesel' | 'invoices' | 'maintenance';
  title: string;
  headerIcon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  accentBadgeClass: string;
  items: PopupServiceTile[];
}

/**
 * Exact approved 4 groups and 12 service tiles for FleetOS Phase 3 All Services Popup.
 * Maintenance intentionally remains ONE tile; all maintenance sub-operations live inside
 * the existing MaintenanceDashboardSection screen.
 */
export const ALL_SERVICES_GROUPS: PopupServiceGroup[] = [
  {
    id: 'maps',
    title: 'Maps & Trip',
    headerIcon: SECTION_ICON_SYSTEM.maps.icon,
    accentBadgeClass: SECTION_ICON_SYSTEM.maps.badgeDark,
    items: [
      {
        id: 'maps-route-calculator',
        label: 'Maps & Route Calculator',
        subtitle: 'Plan road distance & stops',
        icon: Route,
        targetPath: '/maps/route-planner',
        iconColorClass: 'text-blue-400',
      },
      {
        id: 'live-tracking',
        label: 'Live Tracking',
        subtitle: 'Location, speed & ETA',
        icon: Radio,
        targetPath: '/maps/live',
        iconColorClass: 'text-sky-400',
      },
      {
        id: 'saved-routes',
        label: 'Saved Routes',
        subtitle: 'Reuse saved trip paths',
        icon: Bookmark,
        targetPath: '/maps/saved-routes',
        iconColorClass: 'text-blue-300',
      },
    ],
  },
  {
    id: 'diesel',
    title: 'Fuel / Diesel',
    headerIcon: SECTION_ICON_SYSTEM.diesel.icon,
    accentBadgeClass: SECTION_ICON_SYSTEM.diesel.badgeDark,
    items: [
      {
        id: 'diesel-calculator',
        label: 'Diesel Calculator',
        subtitle: 'Estimate fuel & trip cost',
        icon: Calculator,
        targetPath: '/diesel/calculator',
        iconColorClass: 'text-[#f5c431]',
      },
      {
        id: 'add-fuel',
        label: 'Add Fuel',
        subtitle: 'Scan or log diesel receipt',
        icon: Fuel,
        targetPath: '/diesel/scanner',
        iconColorClass: 'text-amber-400',
      },
      {
        id: 'fuel-history',
        label: 'Fuel History',
        subtitle: 'Past diesel purchases',
        icon: History,
        targetPath: '/diesel/receipts',
        iconColorClass: 'text-yellow-300',
      },
      {
        id: 'fuel-reports',
        label: 'Fuel Reports',
        subtitle: 'Litres, spend & averages',
        icon: BarChart3,
        targetPath: '/diesel/reports',
        iconColorClass: 'text-amber-300',
      },
      {
        id: 'saved-fuel',
        label: 'Saved Fuel',
        subtitle: 'Saved trip fuel estimates',
        icon: BookmarkCheck,
        targetPath: '/diesel/calculator',
        iconColorClass: 'text-[#f5c431]',
      },
    ],
  },
  {
    id: 'invoices',
    title: 'Invoices',
    headerIcon: SECTION_ICON_SYSTEM.invoices.icon,
    accentBadgeClass: SECTION_ICON_SYSTEM.invoices.badgeDark,
    items: [
      {
        id: 'create-invoice',
        label: 'Create Invoice',
        subtitle: 'Bill freight & trips',
        icon: FilePlus2,
        targetPath: '/invoices',
        iconColorClass: 'text-emerald-400',
      },
      {
        id: 'invoice-history',
        label: 'Invoice History',
        subtitle: 'View raised bills & status',
        icon: FileSpreadsheet,
        targetPath: '/invoices',
        iconColorClass: 'text-emerald-300',
      },
      {
        id: 'invoice-reports',
        label: 'Invoice Reports',
        subtitle: 'Revenue & P&L reports',
        icon: TrendingUp,
        targetPath: '/expenses/reports',
        iconColorClass: 'text-teal-300',
      },
    ],
  },
  {
    id: 'maintenance',
    title: 'Maintenance',
    headerIcon: SECTION_ICON_SYSTEM.maintenance.icon,
    accentBadgeClass: SECTION_ICON_SYSTEM.maintenance.badgeDark,
    items: [
      {
        id: 'maintenance',
        label: 'Maintenance',
        subtitle: 'Service, repairs, parts, reminders & cost history',
        icon: Wrench,
        targetPath: '/maintenance',
        iconColorClass: 'text-purple-300',
      },
    ],
  },
];

const DEFAULT_TRUCK_PATH = 'images/fleetos-truck-hero.jpg';

function resolvePopupImage(lorry: Lorry): { src: string; isDefaultDemo: boolean } {
  if (lorry.photoPreviewDataUrl) {
    return { src: lorry.photoPreviewDataUrl, isDefaultDemo: false };
  }
  const base = import.meta.env.BASE_URL || '/';
  const rel = (lorry.photoUrl || DEFAULT_TRUCK_PATH).replace(/^\/+/, '');
  if (rel.startsWith('http://') || rel.startsWith('https://')) {
    return { src: rel, isDefaultDemo: false };
  }
  return {
    src: `${base}${rel}`,
    isDefaultDemo: rel === DEFAULT_TRUCK_PATH,
  };
}

interface AllServicesPopupProps {
  lorry: Lorry | null;
  onClose: () => void;
  onSelectService: (lorry: Lorry, tile: PopupServiceTile) => void;
}

export const AllServicesPopup: React.FC<AllServicesPopupProps> = ({
  lorry,
  onClose,
  onSelectService,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!lorry) return;

    // Restore previous scroll position for this lorry's All Services popup
    if (scrollRef.current) {
      scrollRef.current.scrollTop = NavigationStateStore.getSheetScroll(
        lorry.id,
        'all-services'
      );
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [lorry, onClose]);

  if (!lorry) return null;

  const statusMeta = getDisplayStatus(lorry.status);
  const { src: imageSrc, isDefaultDemo } = resolvePopupImage(lorry);

  const handleTileClick = (tile: PopupServiceTile) => {
    if (scrollRef.current) {
      NavigationStateStore.setSheetScroll(
        lorry.id,
        'all-services',
        scrollRef.current.scrollTop
      );
    }
    onSelectService(lorry, tile);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`All Services for ${lorry.registrationNumber}`}
    >
      {/* Darkened Backdrop — Home Screen stays mounted behind */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
      />

      {/* Mobile Near-Full-Height Bottom Sheet / Desktop Centered Modal */}
      <div className="relative z-10 flex h-[92dvh] max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] border border-white/10 bg-[#0d111b] text-white shadow-[0_24px_80px_rgba(0,0,0,0.75)] sm:h-auto sm:max-h-[88vh] sm:max-w-3xl sm:rounded-[28px]">
        {/* Mobile Grab Handle */}
        <div className="flex flex-shrink-0 justify-center pt-2.5 pb-1 sm:hidden">
          <span className="h-1 w-10 rounded-full bg-white/15" />
        </div>

        {/* Sticky Selected Lorry Header */}
        <div className="flex-shrink-0 border-b border-white/10 bg-gradient-to-b from-[#141b2c] to-[#0e1320] px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              {/* Vehicle Photo Thumbnail */}
              <div className="relative h-14 w-20 flex-shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#060911] sm:h-16 sm:w-24">
                <img
                  src={imageSrc}
                  alt={`${lorry.registrationNumber} — ${lorry.model}`}
                  className={clsx(
                    'h-full w-full object-cover',
                    isDefaultDemo && 'mix-blend-lighten'
                  )}
                />
              </div>

              {/* Selected Lorry Metadata */}
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-mono text-base font-extrabold tracking-wide text-white sm:text-lg truncate">
                    {lorry.registrationNumber}
                  </h2>
                  <span
                    className={clsx(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                      statusMeta.pillClass
                    )}
                  >
                    <span className={clsx('h-1.5 w-1.5 rounded-full', statusMeta.dotClass)} />
                    {statusMeta.label}
                  </span>
                </div>

                <p className="truncate text-xs font-medium text-slate-300">
                  {lorry.model}
                  {lorry.vehicleType ? ` · ${lorry.vehicleType}` : ''}
                </p>

                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <User className="h-3.5 w-3.5 flex-shrink-0 text-[#f5c431]" />
                  <span className="truncate">
                    {lorry.driverName || 'Unassigned Driver'}
                  </span>
                </div>
              </div>
            </div>

            {/* Accessible Close Button */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close All Services"
              className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-[#f5c431]/60"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Service Groups */}
        <div
          ref={scrollRef}
          onScroll={(e) =>
            NavigationStateStore.setSheetScroll(
              lorry.id,
              'all-services',
              e.currentTarget.scrollTop
            )
          }
          className="flex-1 overflow-y-auto px-4 py-5 space-y-6 sm:px-6"
        >
          {ALL_SERVICES_GROUPS.map((group) => {
            const GroupIcon = group.headerIcon;
            const isSingleTile = group.items.length === 1;

            return (
              <section key={group.id} aria-label={group.title} className="space-y-3">
                {/* Group Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={clsx(
                        'flex h-7 w-7 items-center justify-center rounded-lg',
                        group.accentBadgeClass
                      )}
                    >
                      <GroupIcon className="h-4 w-4" strokeWidth={2} />
                    </span>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                      {group.title}
                    </h3>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500">
                    {group.items.length} {group.items.length === 1 ? 'service' : 'services'}
                  </span>
                </div>

                {/* Service Tiles Grid */}
                <div
                  className={clsx(
                    'grid gap-2.5 sm:gap-3',
                    isSingleTile
                      ? 'grid-cols-1'
                      : 'grid-cols-2 sm:grid-cols-3'
                  )}
                >
                  {group.items.map((tile) => {
                    const TileIcon = tile.icon;
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        onClick={() => handleTileClick(tile)}
                        className={clsx(
                          'group flex rounded-2xl border border-white/10 bg-gradient-to-b from-[#161d2e] to-[#111624] text-left transition-all hover:border-[#f5c431]/40 hover:from-[#1b2338] hover:to-[#141a2b] active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-blue-500/60',
                          isSingleTile
                            ? 'min-h-[76px] flex-row items-center justify-between gap-3 px-4 py-3.5'
                            : 'min-h-[108px] flex-col justify-between gap-2.5 p-3.5'
                        )}
                      >
                        <div
                          className={clsx(
                            'flex items-center gap-3',
                            isSingleTile ? 'min-w-0' : 'w-full justify-between'
                          )}
                        >
                          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0b101b]">
                            <TileIcon
                              className={clsx('h-5 w-5', tile.iconColorClass)}
                              strokeWidth={1.9}
                            />
                          </span>
                          {isSingleTile ? (
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-white truncate">
                                {tile.label}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-400 truncate">
                                {tile.subtitle}
                              </p>
                            </div>
                          ) : (
                            <ChevronRight className="h-4 w-4 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-[#f5c431]" />
                          )}
                        </div>

                        {isSingleTile ? (
                          <ChevronRight className="h-5 w-5 flex-shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#f5c431]" />
                        ) : (
                          <div className="min-w-0">
                            <p className="text-xs font-bold leading-snug text-white">
                              {tile.label}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-slate-400 line-clamp-2">
                              {tile.subtitle}
                            </p>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};
