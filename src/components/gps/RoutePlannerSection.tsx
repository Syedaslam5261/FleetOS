import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Crosshair,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  Route as RouteIcon,
  Save,
  Share2,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import { RouteLocation, RoutedPathResult } from '../../types/fuel';
import {
  fetchRoadRoute,
  formatDuration,
  reverseGeocodeLocation,
} from '../../services/routingService';
import {
  formatRouteShareText,
  SavedRouteService,
} from '../../services/savedRouteService';
import { LocationSearchInput } from '../diesel/LocationSearchInput';
import { MapWaypointMarker, RoutePlannerMap } from './RoutePlannerMap';
import { NavigationStateStore } from '../../utils/navigationStateStore';

interface RoutePlannerSectionProps {
  lorry: Lorry;
}

interface IntermediateStopItem {
  id: string;
  location: RouteLocation | null;
}

type PickTarget =
  | { kind: 'start' }
  | { kind: 'destination' }
  | { kind: 'stop'; stopId: string };

/**
 * Minimal pure-black mobile-first Maps & Route Calculator.
 * Reuses existing routingService (Photon/Nominatim + OSRM), SavedRouteService, and RoutePlannerMap.
 */
export const RoutePlannerSection: React.FC<RoutePlannerSectionProps> = ({ lorry }) => {
  const initialDraft = useMemo(
    () =>
      NavigationStateStore.getDraft<{
        startLocation: RouteLocation | null;
        stops: IntermediateStopItem[];
        destination: RouteLocation | null;
      }>(lorry.id, 'route-planner'),
    [lorry.id]
  );

  const [startLocation, setStartLocation] = useState<RouteLocation | null>(
    initialDraft?.startLocation ?? null
  );
  const [stops, setStops] = useState<IntermediateStopItem[]>(initialDraft?.stops ?? []);
  const [destination, setDestination] = useState<RouteLocation | null>(
    initialDraft?.destination ?? null
  );
  const [pickTarget, setPickTarget] = useState<PickTarget | null>(null);

  useEffect(() => {
    if (startLocation || destination || stops.length > 0) {
      NavigationStateStore.setDraft(lorry.id, 'route-planner', {
        startLocation,
        stops,
        destination,
      });
    } else {
      NavigationStateStore.clearDraft(lorry.id, 'route-planner');
    }
  }, [lorry.id, startLocation, stops, destination]);

  const [routes, setRoutes] = useState<RoutedPathResult[]>([]);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState(0);
  const [isCalculating, setIsCalculating] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const routeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      routeAbortRef.current?.abort();
    };
  }, []);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3500);
  };

  const invalidateCalculation = () => {
    routeAbortRef.current?.abort();
    setIsCalculating(false);
    setRoutes([]);
    setSelectedRouteIdx(0);
    setRouteError(null);
  };

  const orderedWaypoints = useMemo(() => {
    const list: RouteLocation[] = [];
    if (startLocation) list.push(startLocation);
    stops.forEach((s) => {
      if (s.location) list.push(s.location);
    });
    if (destination) list.push(destination);
    return list;
  }, [startLocation, stops, destination]);

  const mapMarkers = useMemo<MapWaypointMarker[]>(() => {
    const list: MapWaypointMarker[] = [];
    if (startLocation) {
      list.push({ key: 'start', role: 'start', location: startLocation });
    }
    stops.forEach((s, idx) => {
      if (s.location) {
        list.push({ key: s.id, role: 'stop', stopIndex: idx, location: s.location });
      }
    });
    if (destination) {
      list.push({ key: 'destination', role: 'destination', location: destination });
    }
    return list;
  }, [startLocation, stops, destination]);

  const activeRoute = routes[selectedRouteIdx] ?? null;

  const handleAddStop = () => {
    setStops((prev) => [...prev, { id: `stop-${Date.now()}-${prev.length}`, location: null }]);
    invalidateCalculation();
  };

  const handleRemoveStop = (id: string) => {
    setStops((prev) => prev.filter((s) => s.id !== id));
    if (pickTarget?.kind === 'stop' && pickTarget.stopId === id) setPickTarget(null);
    invalidateCalculation();
  };

  const applyLocationToTarget = useCallback((target: PickTarget, loc: RouteLocation) => {
    if (target.kind === 'start') setStartLocation(loc);
    else if (target.kind === 'destination') setDestination(loc);
    else {
      setStops((prev) =>
        prev.map((s) => (s.id === target.stopId ? { ...s, location: loc } : s))
      );
    }
    invalidateCalculation();
  }, []);

  const handleMapPick = useCallback(
    async (lat: number, lng: number) => {
      if (!pickTarget) return;
      const target = pickTarget;
      setPickTarget(null);
      let label = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      try {
        label = await reverseGeocodeLocation(lat, lng);
      } catch {
        // Keep clicked coordinates if reverse geocode unavailable
      }
      applyLocationToTarget(target, { label, shortName: label, lat, lng });
      showNotice(`Selected on map: ${label}`);
    },
    [pickTarget, applyLocationToTarget]
  );

  const handleDragMarker = useCallback(
    async (marker: MapWaypointMarker, lat: number, lng: number) => {
      let label = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      try {
        label = await reverseGeocodeLocation(lat, lng);
      } catch {
        // Keep dragged coordinates
      }
      const target: PickTarget =
        marker.role === 'start'
          ? { kind: 'start' }
          : marker.role === 'destination'
            ? { kind: 'destination' }
            : { kind: 'stop', stopId: marker.key };
      applyLocationToTarget(target, { label, shortName: label, lat, lng });
    },
    [applyLocationToTarget]
  );

  const handleToggleSelectFromMap = () => {
    if (pickTarget) {
      setPickTarget(null);
      return;
    }
    setPickTarget(!startLocation ? { kind: 'start' } : { kind: 'destination' });
  };

  const handleCalculateRoute = async () => {
    setRouteError(null);
    if (!startLocation) {
      setRouteError('Please enter or select a Pickup Location first.');
      return;
    }
    if (!destination) {
      setRouteError('Please enter or select a Drop Location first.');
      return;
    }
    const incompleteStop = stops.findIndex((s) => !s.location);
    if (incompleteStop !== -1) {
      setRouteError(
        `Stop ${incompleteStop + 1} is empty. Select a location or remove the stop.`
      );
      return;
    }

    routeAbortRef.current?.abort();
    const controller = new AbortController();
    routeAbortRef.current = controller;

    setIsCalculating(true);
    try {
      const primaryRoute = await fetchRoadRoute(orderedWaypoints, controller.signal);
      if (!controller.signal.aborted) {
        setRoutes([primaryRoute]);
        setSelectedRouteIdx(0);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setRoutes([]);
        setRouteError(
          err instanceof Error
            ? err.message
            : 'Unable to calculate road route. Check your connection and try again.'
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsCalculating(false);
      }
    }
  };

  const handleClear = () => {
    setStartLocation(null);
    setStops([]);
    setDestination(null);
    setPickTarget(null);
    invalidateCalculation();
  };

  const handleSaveRoute = () => {
    if (!startLocation || !destination || !activeRoute) return;
    const validStops = stops
      .map((s) => s.location)
      .filter((loc): loc is RouteLocation => loc !== null);
    const saved = SavedRouteService.saveRoute({
      lorryId: lorry.id,
      lorryRegistration: lorry.registrationNumber,
      startLocation,
      destination,
      intermediateStops: validStops,
      distanceKm: activeRoute.distanceKm,
      durationSeconds: activeRoute.durationSeconds,
      legs: activeRoute.legs,
      routeOptionLabel: 'Primary Route',
    });
    showNotice(`Saved route ${saved.id} for ${lorry.registrationNumber}.`);
  };

  const handleShare = async () => {
    if (!startLocation || !destination || !activeRoute) return;
    const text = formatRouteShareText({
      lorryRegistration: lorry.registrationNumber,
      startLocation,
      destination,
      intermediateStops: stops
        .map((s) => s.location)
        .filter((l): l is RouteLocation => l !== null),
      distanceKm: activeRoute.distanceKm,
      durationLabel: formatDuration(activeRoute.durationSeconds),
      legs: activeRoute.legs,
      formatLegDuration: formatDuration,
    });
    try {
      if (navigator.share) {
        await navigator.share({ title: `Route — ${lorry.registrationNumber}`, text });
      } else {
        await navigator.clipboard.writeText(text);
        showNotice('Route summary copied to clipboard.');
      }
    } catch {
      // Ignore cancelled share
    }
  };

  const pickingLabel = pickTarget
    ? pickTarget.kind === 'start'
      ? 'Tap on the map to set Pickup Location'
      : pickTarget.kind === 'destination'
        ? 'Tap on the map to set Drop Location'
        : 'Tap on the map to set Stop'
    : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4 rounded-3xl bg-black p-4 text-white sm:p-5">
      {/* Subtle Lorry Context */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-tight text-white">
            Maps &amp; Route Calculator
          </h2>
          <p className="text-xs text-zinc-400">
            <span className="font-mono text-zinc-200">{lorry.registrationNumber}</span> · Road routing via OpenStreetMap &amp; OSRM
          </p>
        </div>
        {(startLocation || destination || stops.length > 0) && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-full border border-zinc-800 px-3 py-1.5 text-[11px] font-medium text-zinc-400 hover:border-zinc-600 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            Clear
          </button>
        )}
      </div>

      {/* Minimal Dark Charcoal Location Panel */}
      <div className="rounded-2xl border border-zinc-800 bg-[#141416] p-2">
        <LocationSearchInput
          variant="dark"
          indicatorDot="green"
          placeholder="Pickup Location"
          value={startLocation}
          onSelect={(loc) => {
            setStartLocation(loc);
            invalidateCalculation();
          }}
          badgeText="P"
          badgeColor="bg-emerald-500"
        />

        {stops.map((stop, idx) => (
          <div key={stop.id} className="border-t border-zinc-800/90 pt-1 mt-1">
            <LocationSearchInput
              variant="dark"
              indicatorDot="neutral"
              placeholder={`Stop ${idx + 1} location`}
              value={stop.location}
              onSelect={(loc) => {
                setStops((prev) =>
                  prev.map((s) => (s.id === stop.id ? { ...s, location: loc } : s))
                );
                invalidateCalculation();
              }}
              onRemove={() => handleRemoveStop(stop.id)}
              badgeText={String(idx + 1)}
              badgeColor="bg-zinc-600"
            />
          </div>
        ))}

        <div className="border-t border-zinc-800/90 pt-1 mt-1">
          <LocationSearchInput
            variant="dark"
            indicatorDot="orange"
            placeholder="Drop Location"
            value={destination}
            onSelect={(loc) => {
              setDestination(loc);
              invalidateCalculation();
            }}
            badgeText="D"
            badgeColor="bg-orange-500"
          />
        </div>
      </div>

      {/* Rounded Outline Action Pills: Select from Map & Add Stops */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleToggleSelectFromMap}
          className={clsx(
            'inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-colors',
            pickTarget
              ? 'border-white bg-white text-black'
              : 'border-zinc-700 bg-transparent text-zinc-200 hover:border-zinc-500 hover:text-white'
          )}
        >
          <Crosshair className="h-3.5 w-3.5" />
          {pickTarget ? 'Cancel Map Pick' : 'Select from Map'}
        </button>

        <button
          type="button"
          onClick={handleAddStop}
          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full border border-zinc-700 bg-transparent px-4 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Stops
        </button>
      </div>

      {/* Map Pick Target Switcher (when picking) */}
      {pickTarget && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#141416] px-3.5 py-2.5 text-xs">
          <span className="text-zinc-300">{pickingLabel}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPickTarget({ kind: 'start' })}
              className={clsx(
                'rounded-full px-2.5 py-1 text-[11px] font-semibold',
                pickTarget.kind === 'start'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-zinc-400 hover:text-white'
              )}
            >
              Pickup
            </button>
            <button
              type="button"
              onClick={() => setPickTarget({ kind: 'destination' })}
              className={clsx(
                'rounded-full px-2.5 py-1 text-[11px] font-semibold',
                pickTarget.kind === 'destination'
                  ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                  : 'text-zinc-400 hover:text-white'
              )}
            >
              Drop
            </button>
          </div>
        </div>
      )}

      {/* Primary Calculate Route Button */}
      <button
        type="button"
        disabled={isCalculating}
        onClick={handleCalculateRoute}
        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black transition-colors hover:bg-zinc-200 disabled:opacity-60"
      >
        {isCalculating ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Calculating Road Route...
          </>
        ) : (
          <>
            <RouteIcon className="h-4 w-4" />
            Calculate Route
          </>
        )}
      </button>

      {/* Clear Error Banner */}
      {routeError && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-950/40 px-3.5 py-3 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-400" />
          <span>{routeError}</span>
        </div>
      )}

      {/* Notice Feedback */}
      {feedback && (
        <div className="rounded-xl border border-zinc-800 bg-[#141416] px-3.5 py-2.5 text-xs text-zinc-200">
          {feedback}
        </div>
      )}

      {/* Road Distance & Travel Time Result Strip */}
      {activeRoute && (
        <div className="rounded-2xl border border-zinc-800 bg-[#141416] p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                Road Distance
              </p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-white">
                {activeRoute.distanceKm.toLocaleString('en-IN')} km
              </p>
            </div>
            <div>
              <p className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <Clock className="h-3.5 w-3.5 text-orange-400" />
                Est. Travel Time
              </p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-white">
                {formatDuration(activeRoute.durationSeconds)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3">
            <button
              type="button"
              onClick={handleSaveRoute}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full border border-zinc-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:border-zinc-500"
            >
              <Save className="h-3.5 w-3.5" />
              Save Route
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-zinc-700 px-3.5 py-1.5 text-xs font-semibold text-zinc-300 hover:border-zinc-500 hover:text-white"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>
          </div>
        </div>
      )}

      {/* Interactive Route Map Below Location Form */}
      <div className="overflow-hidden rounded-2xl border border-zinc-800">
        <RoutePlannerMap
          markers={mapMarkers}
          routes={routes}
          selectedRouteIndex={selectedRouteIdx}
          onSelectRouteIndex={setSelectedRouteIdx}
          pickingLabel={pickingLabel}
          onMapPick={handleMapPick}
          onDragMarker={handleDragMarker}
          isLoading={isCalculating}
          error={routeError}
        />
      </div>
    </div>
  );
};
