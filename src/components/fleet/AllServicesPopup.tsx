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
  Users,
  Wrench,
  X,
  Zap,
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
  id: 'maps' | 'diesel' | 'invoices' | 'maintenance' | 'drivers';
  title: string;
  headerIcon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  accentBadgeClass: string;
  items: PopupServiceTile[];
}

/**
 * Exact approved 4 groups and 12 service tiles for FleetOS All Services Popup.
 * Maintenance intentionally remains ONE tile; all maintenance sub-operations live inside
 * the existing MaintenanceDashboardSection screen.
 */
export const ALL_SERVICES_GROUPS: PopupServiceGroup[] = [
  {
    id: 'maps',
    title: 'Maps & Trip',
    headerIcon: SECTION_ICON_SYSTEM.maps.icon,
    accentBadgeClass: 'bg-[#1E3A5F] text-[#93C5FD]',
    items: [
      {
        id: 'maps-route-calculator',
        label: 'Maps & Route Calculator',
        subtitle: 'Plan road distance & stops',
        icon: Route,
        targetPath: '/maps/route-planner',
        iconColorClass: 'text-[#FACC15]',
      },
      {
        id: 'live-tracking',
        label: 'Live Tracking',
        subtitle: 'Location, speed & ETA',
        icon: Radio,
        targetPath: '/maps/live',
        iconColorClass: 'text-[#FACC15]',
      },
      {
        id: 'saved-routes',
        label: 'Saved Routes',
        subtitle: 'Reuse saved trip paths',
        icon: Bookmark,
        targetPath: '/maps/saved-routes',
        iconColorClass: 'text-[#FACC15]',
      },
    ],
  },
  {
    id: 'diesel',
    title: 'Fuel / Diesel',
    headerIcon: SECTION_ICON_SYSTEM.diesel.icon,
    accentBadgeClass: 'bg-[#FACC15]/15 text-[#FACC15]',
    items: [
      {
        id: 'diesel-calculator',
        label: 'Diesel Calculator',
        subtitle: 'Estimate fuel & trip cost',
        icon: Calculator,
        targetPath: '/diesel/calculator',
        iconColorClass: 'text-[#FACC15]',
      },
      {
        id: 'add-fuel',
        label: 'Add Fuel',
        subtitle: 'Scan or log diesel receipt',
        icon: Fuel,
        targetPath: '/diesel/scanner',
        iconColorClass: 'text-[#FACC15]',
      },
      {
        id: 'fuel-history',
        label: 'Fuel History',
        subtitle: 'Past diesel purchases',
        icon: History,
        targetPath: '/diesel/receipts',
        iconColorClass: 'text-[#FACC15]',
      },
      {
        id: 'fuel-reports',
        label: 'Fuel Reports',
        subtitle: 'Litres, spend & averages',
        icon: BarChart3,
        targetPath: '/diesel/reports',
        iconColorClass: 'text-[#FACC15]',
      },
      {
        id: 'saved-fuel',
        label: 'Saved Fuel',
        subtitle: 'Saved trip fuel estimates',
        icon: BookmarkCheck,
        targetPath: '/diesel/calculator',
        iconColorClass: 'text-[#FACC15]',
      },
    ],
  },
  {
    id: 'invoices',
    title: 'Invoices',
    headerIcon: SECTION_ICON_SYSTEM.invoices.icon,
    accentBadgeClass: 'bg-[#14532D] text-[#86EFAC]',
    items: [
      {
        id: 'create-invoice',
        label: 'Create Invoice',
        subtitle: 'Bill freight & trips',
        icon: FilePlus2,
        targetPath: '/invoices',
        iconColorClass: 'text-[#FACC15]',
      },
      {
        id: 'invoice-history',
        label: 'Invoice History',
        subtitle: 'View raised bills & status',
        icon: FileSpreadsheet,
        targetPath: '/invoices',
        iconColorClass: 'text-[#FACC15]',
      },
      {
        id: 'invoice-reports',
        label: 'Invoice Reports',
        subtitle: 'Revenue & P&L reports',
        icon: TrendingUp,
        targetPath: '/expenses/reports',
        iconColorClass: 'text-[#FACC15]',
      },
    ],
  },
  {
    id: 'maintenance',
    title: 'Maintenance',
    headerIcon: SECTION_ICON_SYSTEM.maintenance.icon,
    accentBadgeClass: 'bg-[#78350F] text-[#FDE68A]',
    items: [
      {
        id: 'maintenance',
        label: 'Maintenance',
        subtitle: 'Service, repairs, parts, reminders & cost history',
        icon: Wrench,
        targetPath: '/maintenance',
        iconColorClass: 'text-[#FACC15]',
      },
    ],
  },
  {
    id: 'drivers',
    title: 'Drivers',
    headerIcon: Users,
    accentBadgeClass: 'bg-[#FACC15]/15 text-[#FACC15]',
    items: [
      {
        id: 'drivers',
        label: 'Drivers',
        subtitle: 'Manage assigned drivers, availability & assigned work',
        icon: Users,
        targetPath: '/driver',
        iconColorClass: 'text-[#FACC15]',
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
      className="fixed inset-0 z-50 flex items-end justify-center p-0 md:items-center md:p-6 fleetos-home-font"
      role="dialog"
      aria-modal="true"
      aria-labelledby="all-services-popup-title"
    >
      {/* Dimmed Backdrop — Home Page stays mounted behind */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#060709]/85 backdrop-blur-sm transition-opacity"
      />

      {/* Responsive Popup Container: Mobile Bottom Sheet / Desktop Centered Overlay */}
      <section className="relative z-10 flex h-[92dvh] max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[24px] border-t border-[#272A30] bg-[#060709] text-[#F4F4F5] shadow-[0_24px_80px_rgba(0,0,0,0.85)] md:h-auto md:max-h-[90vh] md:max-w-5xl md:rounded-[20px] md:border">
        {/* Mobile Sheet Grab Handle */}
        <div className="flex flex-shrink-0 justify-center bg-[#121316] pt-2.5 pb-1 md:hidden">
          <span className="h-1 w-10 rounded-full bg-[#272A30]" aria-hidden="true" />
        </div>

        {/* Popup Header with Selected Lorry Context */}
        <header className="flex flex-shrink-0 items-start justify-between gap-4 border-b border-[#272A30] bg-[#121316] px-4 py-4 md:px-7 md:py-5">
          <div className="flex min-w-0 items-center gap-3.5 md:gap-4">
            {/* Vehicle Thumbnail */}
            <div className="relative h-14 w-20 flex-shrink-0 overflow-hidden rounded-xl border border-[#272A30] bg-[#060709] md:h-16 md:w-24">
              <img
                src={imageSrc}
                alt={`${lorry.model} (${lorry.registrationNumber})`}
                className={clsx(
                  'h-full w-full object-cover',
                  isDefaultDemo && 'opacity-95'
                )}
              />
            </div>

            {/* Title & Selected Lorry Details */}
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2
                  id="all-services-popup-title"
                  className="text-lg font-bold tracking-[-0.25px] text-[#F4F4F5] md:text-[22px] md:leading-7"
                >
                  All Services
                </h2>
                <span className="font-mono text-[15px] font-bold tracking-[0.4px] text-[#FACC15] tabular-nums">
                  {lorry.registrationNumber}
                </span>
                <span
                  role="status"
                  className={clsx(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                    statusMeta.pillClass
                  )}
                >
                  <span
                    className={clsx('h-1.5 w-1.5 rounded-full', statusMeta.dotClass)}
                    aria-hidden="true"
                  />
                  {statusMeta.label}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[13px]">
                <span className="truncate text-[#A1A1AA]">
                  {lorry.model}
                  {lorry.vehicleType &&
                  !lorry.model.toLowerCase().includes(lorry.vehicleType.toLowerCase())
                    ? ` · ${lorry.vehicleType}`
                    : ''}
                </span>
                <span className="inline-flex items-center gap-1.5 truncate text-[#F4F4F5]">
                  <User className="h-3.5 w-3.5 shrink-0 text-[#FACC15]" />
                  <span>Driver: {lorry.driverName || 'Unassigned Driver'}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Close Button */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close All Services and return to Home Page"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#272A30] bg-[#17181C] text-[#A1A1AA] transition-colors hover:border-[#FACC15] hover:text-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scrollable 4-Category / 12-Service Grid */}
        <div
          ref={scrollRef}
          onScroll={(e) =>
            NavigationStateStore.setSheetScroll(
              lorry.id,
              'all-services',
              e.currentTarget.scrollTop
            )
          }
          className="flex-1 overflow-y-auto bg-[#060709] px-4 py-5 space-y-6 md:px-7 md:py-6"
        >
          {ALL_SERVICES_GROUPS.map((group) => {
            const GroupIcon = group.headerIcon;
            const isSingleTile = group.items.length === 1;

            return (
              <section key={group.id} aria-label={group.title} className="space-y-3">
                {/* Category Header */}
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
                    <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[#F4F4F5]">
                      {group.title}
                    </h3>
                  </div>
                  <span className="text-xs font-medium text-[#A1A1AA] tabular-nums">
                    {group.items.length}{' '}
                    {group.items.length === 1 ? 'service' : 'services'}
                  </span>
                </div>

                {/* Service Tiles */}
                <div
                  className={clsx(
                    'grid gap-3 md:gap-4 items-stretch',
                    isSingleTile
                      ? 'grid-cols-1'
                      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                  )}
                >
                  {group.items.map((tile) => {
                    const TileIcon = tile.icon;
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        onClick={() => handleTileClick(tile)}
                        className="group flex h-full items-center justify-between gap-3.5 rounded-[14px] border border-[#272A30] bg-[#121316] p-4 text-left transition-all duration-150 hover:border-[#FACC15] hover:bg-[#17181C] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#272A30] bg-[#17181C] transition-colors group-hover:border-[#FACC15]/40 group-hover:bg-[#FACC15]/10">
                            <TileIcon
                              className={clsx('h-5 w-5', tile.iconColorClass)}
                              strokeWidth={1.9}
                            />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[15px] font-semibold leading-snug text-[#F4F4F5] truncate">
                              {tile.label}
                            </p>
                            <p className="mt-0.5 text-[13px] leading-snug text-[#A1A1AA] line-clamp-2">
                              {tile.subtitle}
                            </p>
                          </div>
                        </div>

                        <ChevronRight className="h-4 w-4 shrink-0 text-[#A1A1AA] transition-all group-hover:translate-x-0.5 group-hover:text-[#FACC15]" />
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {/* Contextual Footer */}
        <footer className="flex flex-shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#272A30] bg-[#121316] px-4 py-3.5 md:px-7 md:py-4">
          <div className="flex items-center gap-2 text-[13px] text-[#A1A1AA]">
            <Zap className="h-4 w-4 shrink-0 text-[#FACC15]" />
            <span>
              Select any service to open for{' '}
              <span className="font-mono font-semibold text-[#F4F4F5]">
                {lorry.registrationNumber}
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#272A30] bg-[#17181C] px-4 py-1.5 text-sm font-semibold text-[#F4F4F5] transition-colors hover:border-[#FACC15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
          >
            Back to Fleet
          </button>
        </footer>
      </section>
    </div>
  );
};
