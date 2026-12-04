import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  CheckCircle2,
  Clock,
  Crosshair,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Route as RouteIcon,
  Send,
  Share2,
  Trash2,
  X,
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
import { SendToDriverModal } from '../drivers/SendToDriverModal';
import { DriverAssignmentService } from '../../services/driverAssignmentService';
import { LorryDriver } from '../../services/driverService';
import { DEMO_OWNER_ID } from '../../utils/storageAdapter';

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

type MobileViewTab = 'locations' | 'map';

/**
 * FleetOS Reference Style Maps & Route Calculator.
 * Reuses existing routingService (Photon/Nominatim + OSRM), SavedRouteService,
 * LocationSearchInput, and RoutePlannerMap (Leaflet + OpenStreetMap).
 * Never falls back to straight-line distance.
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
  const [mobileTab, setMobileTab] = useState<MobileViewTab>('locations');

  // Persist draft per lorry so switching screens preserves in-progress planning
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
  const [isSendModalOpen, setIsSendModalOpen] = useState(false);
  const routeAbortRef = useRef<AbortController | null>(null);
  const locationCardRef = useRef<HTMLElement | null>(null);
  const pendingSendRouteIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      routeAbortRef.current?.abort();
    };
  }, []);

  const showNotice = useCallback((msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 4000);
  }, []);

  const invalidateCalculation = useCallback(() => {
    routeAbortRef.current?.abort();
    setIsCalculating(false);
    setRoutes([]);
    setSelectedRouteIdx(0);
    setRouteError(null);
  }, []);

  // Build ordered waypoints: Pickup -> Intermediate Stops (in exact order) -> Drop
  const orderedWaypoints = useMemo(() => {
    const list: RouteLocation[] = [];
    if (startLocation) list.push(startLocation);
    stops.forEach((s) => {
      if (s.location) list.push(s.location);
    });
    if (destination) list.push(destination);
    return list;
  }, [startLocation, stops, destination]);

  // Sequence items for the Route Sequence display
  const sequenceItems = useMemo(() => {
    const items: Array<{
      key: string;
      tag: string;
      role: 'start' | 'stop' | 'destination';
      location: RouteLocation;
    }> = [];
    if (startLocation) {
      items.push({ key: 'start', tag: 'Origin', role: 'start', location: startLocation });
    }
    stops.forEach((s, idx) => {
      if (s.location) {
        items.push({
          key: s.id,
          tag: `Stop ${idx + 1}`,
          role: 'stop',
          location: s.location,
        });
      }
    });
    if (destination) {
      items.push({ key: 'destination', tag: 'Drop', role: 'destination', location: destination });
    }
    return items;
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

  const hasAllRequiredWaypoints =
    startLocation !== null &&
    destination !== null &&
    stops.every((s) => s.location !== null);

  const waypointsSignature = useMemo(() => {
    if (!hasAllRequiredWaypoints) return '';
    return orderedWaypoints
      .map((w) => `${w.lat.toFixed(5)},${w.lng.toFixed(5)}`)
      .join('|');
  }, [hasAllRequiredWaypoints, orderedWaypoints]);

  const runOsrmCalculation = useCallback(
    async (waypoints: RouteLocation[], switchToMapOnSuccess = false) => {
      routeAbortRef.current?.abort();
      const controller = new AbortController();
      routeAbortRef.current = controller;

      setRouteError(null);
      setIsCalculating(true);
      try {
        const primaryRoute = await fetchRoadRoute(waypoints, controller.signal);
        if (!controller.signal.aborted) {
          setRoutes([primaryRoute]);
          setSelectedRouteIdx(0);
          if (switchToMapOnSuccess) {
            setMobileTab('map');
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setRoutes([]);
          setRouteError(
            err instanceof Error
              ? err.message
              : 'Unable to calculate road route via OSRM. Check your connection and try again.'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsCalculating(false);
        }
      }
    },
    []
  );

  // Automatically recalculate via OSRM whenever pickup, stops, order, or drop change
  useEffect(() => {
    if (!waypointsSignature) {
      return;
    }

    const timer = window.setTimeout(() => {
      void runOsrmCalculation(orderedWaypoints, false);
    }, 220);

    return () => {
      window.clearTimeout(timer);
    };
  }, [waypointsSignature, orderedWaypoints, runOsrmCalculation]);

  const activeRoute = routes[selectedRouteIdx] ?? null;

  const handleAddStop = () => {
    setStops((prev) => [...prev, { id: `stop-${Date.now()}-${prev.length}`, location: null }]);
    invalidateCalculation();
  };

  const handleMapAddStop = () => {
    const newStopId = `stop-${Date.now()}-${stops.length}`;
    setStops((prev) => [...prev, { id: newStopId, location: null }]);
    setPickTarget({ kind: 'stop', stopId: newStopId });
    invalidateCalculation();
  };

  const handleEditLocations = () => {
    setMobileTab('locations');
    window.requestAnimationFrame(() => {
      locationCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const firstInput = locationCardRef.current?.querySelector('input');
      if (firstInput instanceof HTMLInputElement) {
        firstInput.focus();
      }
    });
  };

  const handleRemoveStop = (id: string) => {
    setStops((prev) => prev.filter((s) => s.id !== id));
    if (pickTarget?.kind === 'stop' && pickTarget.stopId === id) setPickTarget(null);
    invalidateCalculation();
  };

  const handleMoveStop = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= stops.length) return;
    setStops((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[nextIndex];
      next[nextIndex] = temp;
      return next;
    });
    invalidateCalculation();
  };

  const applyLocationToTarget = useCallback(
    (target: PickTarget, loc: RouteLocation) => {
      if (target.kind === 'start') setStartLocation(loc);
      else if (target.kind === 'destination') setDestination(loc);
      else {
        setStops((prev) =>
          prev.map((s) => (s.id === target.stopId ? { ...s, location: loc } : s))
        );
      }
      invalidateCalculation();
    },
    [invalidateCalculation]
  );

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
    [pickTarget, applyLocationToTarget, showNotice]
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
    const emptyStop = stops.find((s) => !s.location);
    if (!startLocation) {
      setPickTarget({ kind: 'start' });
    } else if (emptyStop) {
      setPickTarget({ kind: 'stop', stopId: emptyStop.id });
    } else {
      setPickTarget({ kind: 'destination' });
    }
    setMobileTab('map');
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

    await runOsrmCalculation(orderedWaypoints, true);
  };

  const handleClear = () => {
    setStartLocation(null);
    setStops([]);
    setDestination(null);
    setPickTarget(null);
    invalidateCalculation();
    setMobileTab('locations');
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

  const handleConfirmSendRouteToDriver = (driver: LorryDriver) => {
    if (!startLocation || !destination || !activeRoute) {
      throw new Error('Calculate a valid road route before sending to a driver.');
    }
    const validStops = stops
      .map((s) => s.location)
      .filter((loc): loc is RouteLocation => loc !== null);

    // 1. Save reusable route once (reuse saved ID if retrying after a partial failure)
    const savedRouteId =
      pendingSendRouteIdRef.current ??
      SavedRouteService.saveRoute({
        lorryId: lorry.id,
        lorryRegistration: lorry.registrationNumber,
        startLocation,
        destination,
        intermediateStops: validStops,
        distanceKm: activeRoute.distanceKm,
        durationSeconds: activeRoute.durationSeconds,
        legs: activeRoute.legs,
        routeOptionLabel: 'Primary Route',
      }).id;
    pendingSendRouteIdRef.current = savedRouteId;

    // 2. Create separate driver-specific assignment (throws on failure so modal never shows success)
    const { assignment, duplicatePrevented } = DriverAssignmentService.createAssignment({
      ownerId: lorry.ownerId || DEMO_OWNER_ID,
      driverId: driver.id,
      lorryId: lorry.id,
      lorryRegistration: lorry.registrationNumber,
      assignmentType: 'ROUTE',
      routeId: savedRouteId,
      snapshot: {
        title: `${startLocation.shortName} → ${destination.shortName}`,
        pickup: startLocation.shortName,
        intermediateStops: validStops.map((s) => s.shortName),
        destination: destination.shortName,
        distanceKm: activeRoute.distanceKm,
        durationSeconds: activeRoute.durationSeconds,
      },
    });

    pendingSendRouteIdRef.current = null;
    showNotice(
      duplicatePrevented
        ? `Route ${savedRouteId} is already assigned to ${driver.name} (${assignment.assignmentId}).`
        : `Saved route ${savedRouteId} and assigned to ${driver.name} (${assignment.assignmentId}).`
    );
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
      ? 'Pickup Location'
      : pickTarget.kind === 'destination'
        ? 'Drop Location'
        : `Stop ${Math.max(1, stops.findIndex((s) => s.id === pickTarget.stopId) + 1)}`
    : null;

  const hasAnyInput = Boolean(startLocation || destination || stops.length > 0);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 fleetos-home-font text-[#F4F4F5]">
      {/* Contextual Module Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight text-[#F4F4F5] sm:text-[22px]">
              Maps &amp; Route Calculator
            </h2>
            <span className="inline-flex items-center rounded-full border border-[#272A30] bg-[#17181C] px-2.5 py-0.5 font-mono text-xs font-bold text-[#FACC15] tabular-nums">
              {lorry.registrationNumber}
            </span>
          </div>
          <p className="mt-0.5 text-[13px] text-[#A1A1AA]">
            Plan pickup, intermediate stops, and drop destination with actual OSRM road routing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Clean 2-Step Mobile View Switcher (Desktop shows split view) */}
          <div className="flex items-center gap-1 rounded-full border border-[#272A30] bg-[#121316] p-1 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileTab('locations')}
              className={clsx(
                'rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                mobileTab === 'locations'
                  ? 'bg-[#FACC15] text-[#0A0B0D]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              )}
            >
              1. Locations
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('map')}
              className={clsx(
                'rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                mobileTab === 'map'
                  ? 'bg-[#FACC15] text-[#0A0B0D]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              )}
            >
              2. Route Map
            </button>
          </div>

          {hasAnyInput && (
            <button
              type="button"
              onClick={handleClear}
              className="hidden items-center gap-1.5 rounded-full border border-[#272A30] bg-[#17181C] px-3.5 py-1.5 text-xs font-semibold text-[#A1A1AA] transition-colors hover:border-[#EF4444] hover:text-[#F4F4F5] sm:inline-flex"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear All
            </button>
          )}
        </div>
      </div>

      {/* Feedback Toast Banner */}
      {feedback && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-[#86EFAC]/30 bg-[#14532D]/70 px-4 py-2.5 text-xs font-semibold text-[#86EFAC]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Main Responsive Split Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Column: Location Entry + Route Summary & Sequence */}
        <div
          className={clsx(
            'space-y-4 lg:col-span-5',
            mobileTab === 'map' ? 'hidden lg:block' : 'block'
          )}
        >
          {/* Location Entry Card */}
          <section
            ref={locationCardRef}
            aria-label="Pickup, Stops and Drop Locations"
            className="rounded-[20px] border border-[#272A30] bg-[#121316] p-4 sm:p-5"
          >
            {/* Pickup */}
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

            {/* Intermediate Stops with Reorder & Remove */}
            {stops.map((stop, idx) => (
              <div
                key={stop.id}
                className="mt-1.5 flex items-center gap-2 border-t border-[#272A30] pt-1.5"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FACC15] text-[11px] font-bold text-[#0A0B0D] tabular-nums">
                  {idx + 1}
                </span>

                <div className="min-w-0 flex-1">
                  <LocationSearchInput
                    variant="dark"
                    indicatorDot="neutral"
                    placeholder={`Intermediate Stop ${idx + 1}`}
                    value={stop.location}
                    onSelect={(loc) => {
                      setStops((prev) =>
                        prev.map((s) => (s.id === stop.id ? { ...s, location: loc } : s))
                      );
                      invalidateCalculation();
                    }}
                    badgeText={String(idx + 1)}
                    badgeColor="bg-zinc-600"
                  />
                </div>

                {/* Reorder Up / Down & Remove Controls */}
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMoveStop(idx, -1)}
                    aria-label={`Move Stop ${idx + 1} up`}
                    title="Move stop up"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#272A30] bg-[#17181C] text-[#A1A1AA] transition-colors hover:border-[#FACC15] hover:text-[#F4F4F5] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === stops.length - 1}
                    onClick={() => handleMoveStop(idx, 1)}
                    aria-label={`Move Stop ${idx + 1} down`}
                    title="Move stop down"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#272A30] bg-[#17181C] text-[#A1A1AA] transition-colors hover:border-[#FACC15] hover:text-[#F4F4F5] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveStop(stop.id)}
                    aria-label={`Remove Stop ${idx + 1}`}
                    title="Remove stop"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#272A30] bg-[#17181C] text-[#A1A1AA] transition-colors hover:border-[#EF4444] hover:text-[#EF4444]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}

            {/* Drop Destination */}
            <div className="mt-1.5 border-t border-[#272A30] pt-1.5">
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
          </section>

          {/* Action Pills: Select from Map + Add Stops */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleSelectFromMap}
              className={clsx(
                'inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-colors',
                pickTarget
                  ? 'border-[#FACC15] bg-[#FACC15] text-[#0A0B0D]'
                  : 'border-[#272A30] bg-[#121316] text-[#F4F4F5] hover:border-[#FACC15]'
              )}
            >
              <Crosshair
                className={clsx('h-3.5 w-3.5', pickTarget ? 'text-[#0A0B0D]' : 'text-[#FACC15]')}
              />
              {pickTarget ? 'Cancel Map Pick' : 'Select from Map'}
            </button>

            <button
              type="button"
              onClick={handleAddStop}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full border border-[#272A30] bg-[#121316] px-4 py-2 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FACC15]"
            >
              <Plus className="h-3.5 w-3.5 text-[#FACC15]" />
              Add Stops
            </button>
          </div>

          {/* Map Pick Target Switcher */}
          {pickTarget && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#FACC15]/40 bg-[#17181C] px-3.5 py-2.5 text-xs">
              <span className="text-[#F4F4F5]">
                Picking: <strong className="text-[#FACC15]">{pickingLabel}</strong>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPickTarget({ kind: 'start' })}
                  className={clsx(
                    'rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors',
                    pickTarget.kind === 'start'
                      ? 'bg-[#14532D] text-[#86EFAC]'
                      : 'border border-[#272A30] text-[#A1A1AA] hover:text-[#F4F4F5]'
                  )}
                >
                  Pickup
                </button>
                {stops.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setPickTarget({ kind: 'stop', stopId: s.id })}
                    className={clsx(
                      'rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors',
                      pickTarget.kind === 'stop' && pickTarget.stopId === s.id
                        ? 'bg-[#FACC15] text-[#0A0B0D]'
                        : 'border border-[#272A30] text-[#A1A1AA] hover:text-[#F4F4F5]'
                    )}
                  >
                    Stop {idx + 1}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPickTarget({ kind: 'destination' })}
                  className={clsx(
                    'rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors',
                    pickTarget.kind === 'destination'
                      ? 'bg-[#78350F] text-[#FDE68A]'
                      : 'border border-[#272A30] text-[#A1A1AA] hover:text-[#F4F4F5]'
                  )}
                >
                  Drop
                </button>
              </div>
            </div>
          )}

          {/* Primary Calculate Route & Clear Buttons */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isCalculating}
              onClick={handleCalculateRoute}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full bg-[#FACC15] px-5 py-2.5 text-sm font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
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

            <button
              type="button"
              onClick={handleClear}
              className="inline-flex min-h-[46px] items-center justify-center rounded-full border border-[#272A30] bg-[#17181C] px-5 py-2.5 text-sm font-semibold text-[#F4F4F5] transition-colors hover:border-[#EF4444] hover:text-[#EF4444]"
            >
              Clear
            </button>
          </div>

          {/* Error Banner */}
          {routeError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-rose-500/30 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-400" />
              <span>{routeError}</span>
            </div>
          )}

          {/* Route Summary, Ordered Sequence & Individual Leg Breakdown */}
          {(activeRoute || sequenceItems.length > 0) && (
            <section
              aria-label="Calculated Route Summary"
              className="space-y-4 rounded-[20px] border border-[#272A30] bg-[#121316] p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-[#F4F4F5]">Route Summary</h3>
                  {activeRoute && (
                    <span className="rounded-full border border-[#272A30] bg-[#17181C] px-2.5 py-0.5 text-[11px] font-semibold text-[#A1A1AA]">
                      OSRM
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleEditLocations}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#FACC15] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] rounded"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Locations
                </button>
              </div>

              {/* Road Distance & Travel Time Cards */}
              {activeRoute && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-[14px] border border-[#272A30] bg-[#17181C] p-3.5">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA]">
                      <MapPin className="h-3.5 w-3.5 text-[#86EFAC]" />
                      Road Distance
                    </p>
                    <p className="mt-1.5 font-mono text-2xl font-bold text-[#F4F4F5] tabular-nums">
                      {activeRoute.distanceKm.toLocaleString('en-IN')} km
                    </p>
                  </div>
                  <div className="rounded-[14px] border border-[#272A30] bg-[#17181C] p-3.5">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA]">
                      <Clock className="h-3.5 w-3.5 text-[#FACC15]" />
                      Estimated Truck Time
                    </p>
                    <p className="mt-1.5 font-mono text-2xl font-bold text-[#F4F4F5] tabular-nums">
                      {formatDuration(activeRoute.durationSeconds)}
                    </p>
                  </div>
                </div>
              )}

              {/* Ordered Route Sequence with Coordinates */}
              {sequenceItems.length > 0 && (
                <div className="space-y-2 border-t border-[#272A30] pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                    Route Sequence
                  </p>
                  <ol className="space-y-2">
                    {sequenceItems.map((item, idx) => (
                      <li
                        key={item.key}
                        className="flex items-start justify-between gap-3 text-[13px]"
                      >
                        <div className="flex min-w-0 items-start gap-2">
                          <span
                            className={clsx(
                              'mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums',
                              item.role === 'start'
                                ? 'bg-[#14532D] text-[#86EFAC]'
                                : item.role === 'destination'
                                  ? 'bg-[#78350F] text-[#FDE68A]'
                                  : 'bg-[#FACC15] text-[#0A0B0D]'
                            )}
                          >
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[#F4F4F5]">
                              {item.location.shortName}
                            </p>
                            <p className="font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                              {item.location.lat.toFixed(4)}, {item.location.lng.toFixed(4)}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-medium text-[#A1A1AA]">
                          {item.tag}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Individual Leg Distances & Durations */}
              {activeRoute && activeRoute.legs.length > 0 && (
                <div className="space-y-2 border-t border-[#272A30] pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                    Leg Breakdown ({activeRoute.legs.length}{' '}
                    {activeRoute.legs.length === 1 ? 'leg' : 'legs'})
                  </p>
                  <ul className="space-y-2">
                    {activeRoute.legs.map((leg, idx) => (
                      <li
                        key={`${leg.from}-${leg.to}-${idx}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#272A30] bg-[#17181C] px-3 py-2 text-xs"
                      >
                        <span className="min-w-0 truncate text-[#F4F4F5]">
                          <span className="font-mono text-[#A1A1AA] mr-1.5">
                            L{idx + 1}
                          </span>
                          {leg.from} → {leg.to}
                        </span>
                        <span className="shrink-0 font-mono font-semibold text-[#FACC15] tabular-nums">
                          {leg.distanceKm.toLocaleString('en-IN')} km ·{' '}
                          <span className="text-[#A1A1AA]">
                            {formatDuration(leg.durationSeconds)}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Route Actions: Save Only, Save & Send to Driver, Share, Clear */}
              {activeRoute && (
                <div className="flex flex-wrap items-center gap-2 border-t border-[#272A30] pt-3.5">
                  <button
                    type="button"
                    onClick={handleSaveRoute}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[#272A30] bg-[#17181C] px-4 py-2 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FACC15]"
                  >
                    <Bookmark className="h-3.5 w-3.5 text-[#FACC15]" />
                    Save Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSendModalOpen(true)}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#FACC15] px-4 py-2 text-xs font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047]"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Save &amp; Send to Driver
                  </button>
                  <button
                    type="button"
                    onClick={handleShare}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[#272A30] bg-[#17181C] px-3.5 py-2 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FACC15]"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Share
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    aria-label="Clear route"
                    title="Clear route"
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[#272A30] bg-[#17181C] px-3.5 py-2 text-xs font-semibold text-[#A1A1AA] transition-colors hover:border-[#EF4444] hover:text-[#EF4444]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear Route
                  </button>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right Column: Interactive Leaflet + OpenStreetMap + OSRM Map */}
        <div
          className={clsx(
            'lg:col-span-7',
            mobileTab === 'locations' ? 'hidden lg:block' : 'block'
          )}
        >
          <RoutePlannerMap
            markers={mapMarkers}
            routes={routes}
            selectedRouteIndex={selectedRouteIdx}
            onSelectRouteIndex={setSelectedRouteIdx}
            pickingLabel={pickingLabel}
            onMapPick={handleMapPick}
            onDragMarker={handleDragMarker}
            onAddStop={handleMapAddStop}
            isLoading={isCalculating}
            error={routeError}
          />
        </div>
      </div>

      {/* Save & Send Route to Driver Modal */}
      {startLocation && destination && activeRoute && (
        <SendToDriverModal
          isOpen={isSendModalOpen}
          onClose={() => {
            pendingSendRouteIdRef.current = null;
            setIsSendModalOpen(false);
          }}
          lorry={lorry}
          assignmentType="ROUTE"
          summary={{
            title: `${startLocation.shortName} → ${destination.shortName}`,
            pickup: startLocation.shortName,
            intermediateStops: stops
              .map((s) => s.location?.shortName)
              .filter((name): name is string => Boolean(name)),
            destination: destination.shortName,
            distanceKm: activeRoute.distanceKm,
            durationSeconds: activeRoute.durationSeconds,
          }}
          onConfirmSend={handleConfirmSendRouteToDriver}
        />
      )}
    </div>
  );
};
