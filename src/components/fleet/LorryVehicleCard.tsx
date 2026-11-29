import React from 'react';
import {
  ChevronRight,
  Clock,
  Edit3,
  Fuel,
  Gauge,
  MapPin,
  Phone,
  Trash2,
  User,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry, LorryStatus } from '../../types/lorry';
import { LorryRecordsService } from '../../services/lorryRecordsService';

interface LorryVehicleCardProps {
  lorry: Lorry;
  onSelect: (lorry: Lorry) => void;
  onEdit: (lorry: Lorry) => void;
  onDelete: (lorry: Lorry) => void;
}

const DEFAULT_TRUCK_PATH = 'images/fleetos-truck-hero.jpg';

export function getDisplayStatus(status: LorryStatus): {
  label: string;
  pillClass: string;
  dotClass: string;
} {
  switch (status) {
    case 'Available':
    case 'Active':
      return {
        label: status === 'Active' ? 'Available' : 'Available',
        pillClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
        dotClass: 'bg-emerald-400',
      };
    case 'On Trip':
      return {
        label: 'On Journey',
        pillClass: 'bg-blue-500/20 text-blue-300 border-blue-400/30',
        dotClass: 'bg-blue-400 animate-pulse',
      };
    case 'Maintenance':
      return {
        label: 'Maintenance',
        pillClass: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
        dotClass: 'bg-amber-400',
      };
    default:
      return {
        label: status,
        pillClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
        dotClass: 'bg-slate-400',
      };
  }
}

function resolveVehicleImage(lorry: Lorry): { src: string; isDefaultDemo: boolean } {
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

function formatUpdatedTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently updated';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const LorryVehicleCard: React.FC<LorryVehicleCardProps> = ({
  lorry,
  onSelect,
  onEdit,
  onDelete,
}) => {
  const statusMeta = getDisplayStatus(lorry.status);
  const { src: imageSrc, isDefaultDemo } = resolveVehicleImage(lorry);
  const locationReport = LorryRecordsService.getLocationReport(lorry.id);
  const locationLabel =
    lorry.lastKnownLocation ||
    locationReport?.place ||
    'Location synced via Fleet Hub';

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onSelect(lorry)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(lorry);
        }
      }}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#131927] to-[#0c101a] text-left shadow-[0_12px_32px_rgba(0,0,0,0.45)] transition-all duration-200 hover:border-blue-400/40 hover:shadow-[0_16px_40px_rgba(37,99,235,0.18)] focus:outline-none focus:ring-2 focus:ring-blue-500/70 cursor-pointer"
    >
      {/* Vehicle Hero Photo Area */}
      <div className="relative h-40 w-full overflow-hidden bg-[#060911] border-b border-white/5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(59,130,246,0.22),transparent_65%)]"
        />
        <img
          src={imageSrc}
          alt={`${lorry.registrationNumber} — ${lorry.model}`}
          loading="lazy"
          className={clsx(
            'h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]',
            isDefaultDemo ? 'object-center mix-blend-lighten opacity-95' : 'object-center'
          )}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#111624] via-[#111624]/60 to-transparent"
        />

        {/* Top-left Status Badge */}
        <span
          className={clsx(
            'absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md',
            statusMeta.pillClass
          )}
        >
          <span className={clsx('h-1.5 w-1.5 rounded-full', statusMeta.dotClass)} />
          {statusMeta.label}
        </span>

        {/* Top-right Vehicle Type Tag */}
        <span className="absolute right-3 top-3 rounded-lg border border-white/10 bg-black/60 px-2 py-1 text-[10px] font-semibold tracking-wide text-slate-200 backdrop-blur-md">
          {lorry.vehicleType}
        </span>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between p-4 space-y-3.5">
        {/* Registration & Model */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-mono text-base font-extrabold tracking-wide text-white truncate">
              {lorry.registrationNumber}
            </h3>
            <p className="mt-0.5 text-xs font-medium text-slate-400 truncate">
              {lorry.model}
              {lorry.manufacturer && !lorry.model.toLowerCase().includes(lorry.manufacturer.toLowerCase().split(' ')[0])
                ? ` · ${lorry.manufacturer}`
                : ''}
            </p>
          </div>
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition-colors group-hover:border-[#f5c431]/40 group-hover:bg-[#f5c431]/15 group-hover:text-[#f5c431]">
            <ChevronRight className="h-4 w-4" />
          </span>
        </div>

        {/* Driver & Location Details */}
        <div className="space-y-2 rounded-xl border border-white/5 bg-[#090d16]/80 p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <User className="h-3.5 w-3.5 flex-shrink-0 text-blue-400" />
              <span className="truncate font-medium text-slate-200">
                {lorry.driverName || 'Unassigned Driver'}
              </span>
            </div>
            {lorry.driverMobile && (
              <span className="inline-flex flex-shrink-0 items-center gap-1 font-mono text-[11px] text-slate-400">
                <Phone className="h-3 w-3 text-slate-500" />
                {lorry.driverMobile}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <MapPin className="h-3.5 w-3.5 flex-shrink-0 text-[#f5c431]" />
            <span className="truncate">{locationLabel}</span>
          </div>
        </div>

        {/* Specs & Footer Row */}
        <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-white/5 text-[11px] text-slate-400">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1 font-mono text-slate-300">
              <Gauge className="h-3 w-3 text-slate-500" />
              {lorry.odometerReadingKm.toLocaleString('en-IN')} km
            </span>
            {lorry.mileageKmPerL ? (
              <span className="inline-flex items-center gap-1 font-mono text-slate-300">
                <Fuel className="h-3 w-3 text-[#f5c431]" />
                {lorry.mileageKmPerL} km/L
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1 flex-shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-slate-500 mr-1">
              <Clock className="h-3 w-3" />
              {formatUpdatedTime(lorry.updatedAt)}
            </span>
            <button
              type="button"
              aria-label={`Edit ${lorry.registrationNumber}`}
              onClick={(e) => {
                e.stopPropagation();
                onEdit(lorry);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:border-blue-400/40 hover:bg-blue-500/15 hover:text-blue-300 transition-colors"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={`Archive ${lorry.registrationNumber}`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete(lorry);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-300 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};
