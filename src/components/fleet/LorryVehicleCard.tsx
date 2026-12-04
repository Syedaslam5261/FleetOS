import React from 'react';
import {
  Archive,
  Clock,
  Edit3,
  Fuel,
  Gauge,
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
        label: 'Available',
        pillClass: 'bg-[#14532D] text-[#86EFAC]',
        dotClass: 'bg-[#86EFAC]',
      };
    case 'On Trip':
      return {
        label: 'On Trip',
        pillClass: 'bg-[#1E3A5F] text-[#93C5FD]',
        dotClass: 'bg-[#93C5FD]',
      };
    case 'Maintenance':
      return {
        label: 'Maintenance',
        pillClass: 'bg-[#78350F] text-[#FDE68A]',
        dotClass: 'bg-[#FDE68A]',
      };
    default:
      return {
        label: status,
        pillClass: 'bg-[#272A30] text-[#A1A1AA]',
        dotClass: 'bg-[#A1A1AA]',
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

  const subtitle = [
    lorry.model,
    lorry.vehicleType && !lorry.model.toLowerCase().includes(lorry.vehicleType.toLowerCase())
      ? lorry.vehicleType
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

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
      className="group h-full flex flex-col overflow-hidden rounded-[20px] border border-[#272A30] bg-gradient-to-b from-[#17181C] to-[#121316] text-left shadow-[0_12px_32px_rgba(0,0,0,0.45)] transition-colors duration-200 hover:border-[#FACC15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] cursor-pointer"
    >
      {/* Aspect-Video Vehicle Photo */}
      <div className="relative aspect-video w-full overflow-hidden bg-[#060709]">
        <img
          src={imageSrc}
          alt={`${lorry.model} (${lorry.registrationNumber})`}
          loading="lazy"
          className={clsx(
            'h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]',
            isDefaultDemo ? 'object-center opacity-95' : 'object-center'
          )}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#17181C]/90 via-[#17181C]/35 to-transparent"
        />
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col gap-4 p-5 sm:p-6">
        {/* Registration, Vehicle Model & Status Pill */}
        <header className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-col gap-1">
            <h3 className="font-mono text-[15px] font-bold leading-5 tracking-[0.4px] text-[#F4F4F5] tabular-nums truncate">
              {lorry.registrationNumber}
            </h3>
            <p className="text-[13px] leading-[18px] text-[#A1A1AA] truncate">
              {subtitle}
            </p>
          </div>
          <span
            role="status"
            className={clsx(
              'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
              statusMeta.pillClass
            )}
          >
            <span className={clsx('h-1.5 w-1.5 rounded-full', statusMeta.dotClass)} aria-hidden="true" />
            {statusMeta.label}
          </span>
        </header>

        {/* Key-Value Operational Metadata */}
        <div className="flex flex-col gap-2 border-t border-[#272A30] pt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-[#A1A1AA] shrink-0">Driver</span>
            <span className="text-sm font-semibold text-[#F4F4F5] text-right truncate">
              {lorry.driverName || 'Unassigned Driver'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-[#A1A1AA] shrink-0">Contact</span>
            <span className="font-mono text-xs font-medium text-[#F4F4F5] tabular-nums text-right truncate">
              {lorry.driverMobile || 'Not provided'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-[#A1A1AA] shrink-0">Location</span>
            <span className="text-[13px] text-[#F4F4F5] text-right truncate">
              {locationLabel}
            </span>
          </div>
        </div>

        {/* Compact Telemetry Strip (Preserves Odometer, Mileage & Updated Date) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1F2228] pt-2.5 text-[11px] text-[#A1A1AA]">
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#F4F4F5]/90">
              <Gauge className="h-3 w-3 text-[#A1A1AA]" />
              {lorry.odometerReadingKm.toLocaleString('en-IN')} km
            </span>
            {lorry.mileageKmPerL ? (
              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#F4F4F5]/90">
                <Fuel className="h-3 w-3 text-[#FACC15]" />
                {lorry.mileageKmPerL} km/L
              </span>
            ) : null}
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-[#A1A1AA]">
            <Clock className="h-3 w-3" />
            {formatUpdatedTime(lorry.updatedAt)}
          </span>
        </div>

        {/* Footer Action Bar */}
        <footer className="mt-auto flex items-center justify-between gap-2.5 pt-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(lorry);
            }}
            className="flex-1 inline-flex items-center justify-center rounded-full bg-[#FACC15] px-4 py-2 text-sm font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
          >
            View Services
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-label={`Edit ${lorry.registrationNumber}`}
              title="Edit lorry"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(lorry);
              }}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#272A30] bg-[#17181C] text-[#A1A1AA] transition-colors hover:border-[#FACC15] hover:text-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
            >
              <Edit3 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label={`Archive ${lorry.registrationNumber}`}
              title="Archive lorry"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(lorry);
              }}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#272A30] bg-[#17181C] text-[#A1A1AA] transition-colors hover:border-[#EF4444] hover:text-[#EF4444] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <Archive className="h-4 w-4" />
            </button>
          </div>
        </footer>
      </div>
    </article>
  );
};
