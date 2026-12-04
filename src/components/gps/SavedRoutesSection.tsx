import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Clock,
  Eye,
  MapPin,
  Navigation,
  Pin,
  Plus,
  Route as RouteIcon,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import { SavedPlannedRoute, SavedRouteService } from '../../services/savedRouteService';
import { formatDuration } from '../../services/routingService';
import { NavigationStateStore } from '../../utils/navigationStateStore';
import { Modal } from '../common/Modal';
import { formatDate } from '../../utils/formatters';

interface SavedRoutesSectionProps {
  lorry: Lorry;
  onOpenCalculator: () => void;
}

type SavedRouteFilter = 'all' | 'multi-stop' | 'direct' | 'pinned';
type SavedRouteSort = 'recent' | 'shortest' | 'longest';

const FILTER_OPTIONS: Array<{ id: SavedRouteFilter; label: string }> = [
  { id: 'all', label: 'All Routes' },
  { id: 'multi-stop', label: 'Multi-Stop' },
  { id: 'direct', label: 'Direct Corridor' },
  { id: 'pinned', label: 'Pinned' },
];

export const SavedRoutesSection: React.FC<SavedRoutesSectionProps> = ({
  lorry,
  onOpenCalculator,
}) => {
  const [tick, setTick] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<SavedRouteFilter>('all');
  const [sortBy, setSortBy] = useState<SavedRouteSort>('recent');
  const [viewingRoute, setViewingRoute] = useState<SavedPlannedRoute | null>(null);
  const [routeToDelete, setRouteToDelete] = useState<SavedPlannedRoute | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    return SavedRouteService.subscribe(() => setTick((t) => t + 1));
  }, []);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3500);
  };

  const savedRoutes = useMemo(
    () => SavedRouteService.getByLorryId(lorry.id),
    [lorry.id, tick]
  );

  const filteredRoutes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matched = savedRoutes.filter((sr) => {
      if (activeFilter === 'multi-stop' && sr.intermediateStops.length === 0) {
        return false;
      }
      if (activeFilter === 'direct' && sr.intermediateStops.length > 0) {
        return false;
      }
      if (activeFilter === 'pinned' && !Boolean(sr.pinned)) {
        return false;
      }
      if (q) {
        const haystack = [
          sr.id,
          sr.lorryRegistration,
          sr.startLocation.shortName,
          sr.startLocation.label,
          sr.destination.shortName,
          sr.destination.label,
          ...sr.intermediateStops.flatMap((s) => [s.shortName, s.label]),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...matched];
    if (sortBy === 'shortest') {
      sorted.sort((a, b) => a.distanceKm - b.distanceKm);
    } else if (sortBy === 'longest') {
      sorted.sort((a, b) => b.distanceKm - a.distanceKm);
    } else {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    return sorted;
  }, [savedRoutes, searchQuery, activeFilter, sortBy]);

  const handleLoadRoute = (sr: SavedPlannedRoute) => {
    NavigationStateStore.setDraft(lorry.id, 'route-planner', {
      startLocation: sr.startLocation,
      stops: sr.intermediateStops.map((loc, idx) => ({
        id: `reuse-${sr.id}-${idx}`,
        location: loc,
      })),
      destination: sr.destination,
    });
    onOpenCalculator();
  };

  const handleTogglePin = (sr: SavedPlannedRoute) => {
    const nowPinned = SavedRouteService.togglePin(sr.id);
    showNotice(
      nowPinned
        ? `Pinned route ${sr.id} (${sr.startLocation.shortName} → ${sr.destination.shortName}).`
        : `Unpinned route ${sr.id}.`
    );
  };

  const handleConfirmDelete = () => {
    if (!routeToDelete) return;
    const deletedId = routeToDelete.id;
    SavedRouteService.deleteRoute(deletedId);
    if (viewingRoute?.id === deletedId) {
      setViewingRoute(null);
    }
    setRouteToDelete(null);
    showNotice(`Deleted saved route ${deletedId}.`);
  };

  const hasActiveFilters = searchQuery.trim().length > 0 || activeFilter !== 'all';

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 fleetos-home-font text-[#F4F4F5]">
      {/* Contextual Header */}
      <div className="flex flex-col gap-4 rounded-[20px] border border-[#272A30] bg-[#121316] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FACC15] text-[#0A0B0D]">
            <Bookmark className="h-5 w-5 stroke-[2.2]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-[#F4F4F5] sm:text-[22px]">
                Saved Routes
              </h1>
              <span className="inline-flex items-center rounded-full border border-[#272A30] bg-[#17181C] px-2.5 py-0.5 font-mono text-xs font-bold text-[#FACC15] tabular-nums">
                {lorry.registrationNumber}
              </span>
            </div>
            <p className="mt-0.5 text-[13px] text-[#A1A1AA]">
              Reuse calculated truck routes and ordered multi-stop paths saved for this lorry.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenCalculator}
          className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-full bg-[#FACC15] px-5 py-2.5 text-sm font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] sm:w-auto"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          Plan New Route
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[#86EFAC]/30 bg-[#14532D]/70 px-4 py-2.5 text-xs font-semibold text-[#86EFAC]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span className="truncate">{feedback}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setFeedback(null)}
            className="rounded-full p-1 text-[#86EFAC] hover:bg-black/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Summary Strip + Search, Sort & Filter Toolbar */}
      <section aria-label="Filter Saved Routes" className="space-y-4">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className="text-lg font-bold tracking-tight text-[#F4F4F5] sm:text-[20px]">
              Saved Freight Routes
            </h2>
            <span className="rounded-full border border-[#272A30] bg-[#17181C] px-3 py-0.5 text-xs font-semibold text-[#FACC15] tabular-nums">
              {filteredRoutes.length}{' '}
              {filteredRoutes.length === 1 ? 'route' : 'routes'}
            </span>
          </div>

          <div className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-center">
            {/* Search Input */}
            <label className="relative flex w-full items-center sm:w-72">
              <span className="sr-only">Search saved routes</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#A1A1AA]"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search pickup, drop, or stop..."
                className="search-pill-glow w-full rounded-full border border-[#272A30] bg-[#121316] py-2 pl-10 pr-9 text-sm text-[#F4F4F5] placeholder:text-[#A1A1AA] transition-colors focus:border-[#FACC15] focus:outline-none focus:ring-1 focus:ring-[#FACC15]"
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

            {/* Sort Select */}
            <select
              aria-label="Sort saved routes"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SavedRouteSort)}
              className="rounded-full border border-[#272A30] bg-[#121316] px-4 py-2 text-[13px] font-medium text-[#F4F4F5] focus:border-[#FACC15] focus:outline-none focus:ring-1 focus:ring-[#FACC15]"
            >
              <option value="recent">Recently Saved</option>
              <option value="shortest">Shortest Distance</option>
              <option value="longest">Longest Distance</option>
            </select>
          </div>
        </div>

        {/* Filter Pills (wraps cleanly on mobile with zero horizontal overflow) */}
        <div
          role="group"
          aria-label="Filter saved routes by type"
          className="flex flex-wrap items-center gap-2"
        >
          {FILTER_OPTIONS.map((opt) => {
            const isActive = activeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setActiveFilter(opt.id)}
                className={clsx(
                  'rounded-full px-4 py-1.5 text-xs font-semibold transition-colors',
                  isActive
                    ? 'bg-[#FACC15] text-[#0A0B0D]'
                    : 'border border-[#272A30] bg-[#17181C] text-[#A1A1AA] hover:text-[#F4F4F5]'
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Saved Routes Grid or Empty States */}
      {savedRoutes.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-[20px] border border-dashed border-[#272A30] bg-[#121316] px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#17181C] text-[#FACC15]">
            <RouteIcon className="h-6 w-6" />
          </span>
          <div className="max-w-md space-y-1">
            <h3 className="text-[17px] font-bold text-[#F4F4F5]">
              No saved routes for {lorry.registrationNumber}
            </h3>
            <p className="text-sm text-[#A1A1AA]">
              Calculate an actual road route in Maps &amp; Route Calculator and click{' '}
              <strong className="text-[#F4F4F5]">Save Route</strong> to store it here for
              one-tap reuse.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCalculator}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#FACC15] px-5 py-2.5 text-sm font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            Plan New Route
          </button>
        </div>
      ) : filteredRoutes.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-[20px] border border-[#272A30] bg-[#121316] px-6 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#17181C] text-[#A1A1AA]">
            <Search className="h-5 w-5" />
          </span>
          <div className="max-w-md space-y-1">
            <h3 className="text-[17px] font-bold text-[#F4F4F5]">
              No saved routes match
            </h3>
            <p className="text-sm text-[#A1A1AA]">
              Try clearing your search query or switching the route filter to view all saved
              routes for {lorry.registrationNumber}.
            </p>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveFilter('all');
              }}
              className="rounded-full border border-[#272A30] bg-[#17181C] px-4 py-2 text-sm font-semibold text-[#F4F4F5] transition-colors hover:border-[#FACC15]"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filteredRoutes.map((sr) => {
            const isPinned = Boolean(sr.pinned);
            return (
              <article
                key={sr.id}
                className={clsx(
                  'flex h-full flex-col justify-between gap-4 rounded-[20px] border bg-[#121316] p-5 transition-colors duration-150',
                  isPinned
                    ? 'border-[#FACC15]/50 hover:border-[#FACC15]'
                    : 'border-[#272A30] hover:border-[#FACC15]'
                )}
              >
                <div className="flex flex-col gap-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full border border-[#272A30] bg-[#17181C] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#FACC15] tabular-nums">
                          {sr.id}
                        </span>
                        {isPinned && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FACC15]/15 px-2 py-0.5 text-[11px] font-semibold text-[#FACC15]">
                            <Pin className="h-3 w-3" />
                            Pinned
                          </span>
                        )}
                      </div>
                      <h3 className="text-[16px] font-bold leading-snug text-[#F4F4F5] break-words">
                        {sr.startLocation.shortName} → {sr.destination.shortName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#A1A1AA]">
                        <span className="font-mono font-medium text-[#F4F4F5]/90 tabular-nums">
                          {sr.lorryRegistration}
                        </span>
                        <span>· Saved {formatDate(sr.createdAt)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleTogglePin(sr)}
                      aria-label={isPinned ? `Unpin route ${sr.id}` : `Pin route ${sr.id}`}
                      title={isPinned ? 'Unpin route' : 'Pin route'}
                      className={clsx(
                        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]',
                        isPinned
                          ? 'border-[#FACC15] bg-[#FACC15]/15 text-[#FACC15]'
                          : 'border-[#272A30] bg-[#17181C] text-[#A1A1AA] hover:border-[#FACC15] hover:text-[#F4F4F5]'
                      )}
                    >
                      <Pin className={clsx('h-4 w-4', isPinned && 'fill-current')} />
                    </button>
                  </div>

                  {/* Ordered Waypoint Chain */}
                  <div className="space-y-2 rounded-[14px] border border-[#272A30] bg-[#17181C] p-3.5">
                    <div className="flex items-center gap-2.5 text-[13px]">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#86EFAC]"
                        aria-hidden="true"
                      />
                      <span className="truncate text-[#F4F4F5]">
                        {sr.startLocation.shortName}
                      </span>
                    </div>

                    {sr.intermediateStops.map((stop, idx) => (
                      <div
                        key={`${sr.id}-stop-${idx}`}
                        className="flex items-center gap-2.5 text-[13px]"
                      >
                        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#FACC15] text-[10px] font-bold text-[#0A0B0D] tabular-nums">
                          {idx + 1}
                        </span>
                        <span className="truncate text-[#A1A1AA]">{stop.shortName}</span>
                      </div>
                    ))}

                    <div className="flex items-center gap-2.5 text-[13px]">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#EF4444]"
                        aria-hidden="true"
                      />
                      <span className="truncate text-[#F4F4F5]">
                        {sr.destination.shortName}
                      </span>
                    </div>
                  </div>

                  {/* Calculated Road Metrics */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-[#272A30] bg-[#17181C] px-2.5 py-2">
                      <span className="block text-[11px] font-medium text-[#A1A1AA]">
                        Distance
                      </span>
                      <span className="mt-0.5 block font-mono text-sm font-bold text-[#F4F4F5] tabular-nums">
                        {sr.distanceKm.toLocaleString('en-IN')} km
                      </span>
                    </div>
                    <div className="rounded-xl border border-[#272A30] bg-[#17181C] px-2.5 py-2">
                      <span className="block text-[11px] font-medium text-[#A1A1AA]">
                        Est. Time
                      </span>
                      <span className="mt-0.5 block font-mono text-sm font-bold text-[#F4F4F5] tabular-nums">
                        {formatDuration(sr.durationSeconds)}
                      </span>
                    </div>
                    <div className="rounded-xl border border-[#272A30] bg-[#17181C] px-2.5 py-2">
                      <span className="block text-[11px] font-medium text-[#A1A1AA]">
                        Stops
                      </span>
                      <span className="mt-0.5 block font-mono text-sm font-bold text-[#F4F4F5] tabular-nums">
                        {sr.intermediateStops.length}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="flex items-center gap-2 border-t border-[#272A30] pt-3.5">
                  <button
                    type="button"
                    onClick={() => handleLoadRoute(sr)}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#FACC15] px-3.5 py-2 text-xs font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Load Route
                  </button>

                  <button
                    type="button"
                    onClick={() => setViewingRoute(sr)}
                    aria-label={`View details for ${sr.id}`}
                    title="Route details & leg breakdown"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#272A30] bg-[#17181C] text-[#A1A1AA] transition-colors hover:border-[#FACC15] hover:text-[#F4F4F5]"
                  >
                    <Eye className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setRouteToDelete(sr)}
                    aria-label={`Delete saved route ${sr.id}`}
                    title="Delete route"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#272A30] bg-[#17181C] text-[#A1A1AA] transition-colors hover:border-[#EF4444] hover:text-[#EF4444]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Route Details & Leg Breakdown Modal */}
      <Modal
        isOpen={!!viewingRoute}
        onClose={() => setViewingRoute(null)}
        title={viewingRoute ? `Saved Route ${viewingRoute.id}` : 'Route Details'}
        subtitle={
          viewingRoute
            ? `${viewingRoute.startLocation.shortName} → ${viewingRoute.destination.shortName}`
            : ''
        }
        maxWidth="md"
      >
        {viewingRoute && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-[#272A30] bg-[#17181C] p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-[#A1A1AA]">
                  <MapPin className="h-3.5 w-3.5 text-[#86EFAC]" />
                  Road Distance
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-[#F4F4F5] tabular-nums">
                  {viewingRoute.distanceKm.toLocaleString('en-IN')} km
                </p>
              </div>
              <div className="rounded-xl border border-[#272A30] bg-[#17181C] p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-[#A1A1AA]">
                  <Clock className="h-3.5 w-3.5 text-[#FACC15]" />
                  Est. Truck Time
                </p>
                <p className="mt-1 font-mono text-lg font-bold text-[#F4F4F5] tabular-nums">
                  {formatDuration(viewingRoute.durationSeconds)}
                </p>
              </div>
            </div>

            {viewingRoute.legs.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Stop-by-Stop Breakdown
                </p>
                <div className="divide-y divide-[#272A30] rounded-xl border border-[#272A30] bg-[#17181C]">
                  {viewingRoute.legs.map((leg, i) => (
                    <div
                      key={`${leg.from}-${leg.to}-${i}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-medium text-[#F4F4F5]">
                        {i + 1}. {leg.from} → {leg.to}
                      </span>
                      <span className="whitespace-nowrap font-mono font-semibold text-[#FACC15] tabular-nums">
                        {leg.distanceKm.toLocaleString('en-IN')} km ·{' '}
                        <span className="text-[#A1A1AA]">
                          {formatDuration(leg.durationSeconds)}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setViewingRoute(null)}
                className="min-h-[40px] rounded-full border border-[#272A30] bg-[#17181C] px-4 py-2 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FACC15]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewingRoute;
                  setViewingRoute(null);
                  handleLoadRoute(target);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#FACC15] px-4 py-2 text-xs font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047]"
              >
                <Navigation className="h-3.5 w-3.5" />
                Open in Route Planner
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!routeToDelete}
        onClose={() => setRouteToDelete(null)}
        title="Delete Saved Route?"
        subtitle={routeToDelete ? routeToDelete.id : ''}
        maxWidth="sm"
      >
        {routeToDelete && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-950/30 p-3.5 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <div className="space-y-1">
                <p className="font-semibold text-[#F4F4F5]">
                  {routeToDelete.startLocation.shortName} →{' '}
                  {routeToDelete.destination.shortName}
                </p>
                <p className="text-[#A1A1AA]">
                  This will permanently remove saved route{' '}
                  <span className="font-mono text-[#F4F4F5]">{routeToDelete.id}</span> for{' '}
                  <span className="font-mono text-[#F4F4F5]">
                    {routeToDelete.lorryRegistration}
                  </span>
                  .
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRouteToDelete(null)}
                className="min-h-[40px] rounded-full border border-[#272A30] bg-[#17181C] px-4 py-2 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FACC15]"
              >
                Keep Route
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="min-h-[40px] rounded-full bg-[#EF4444] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-600"
              >
                Delete Route
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
