import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  Calculator,
  CheckCircle2,
  Crosshair,
  Fuel,
  Loader2,
  Plus,
  RotateCw,
  Save,
} from 'lucide-react';
import { clsx } from 'clsx';
import { LocationSearchInput } from './LocationSearchInput';
import { MapWaypointMarker, RoutePlannerMap } from '../gps/RoutePlannerMap';
import {
  FuelLedgerEntry,
  RouteLocation,
  RoutedPathResult,
  TripFuelCalculation,
} from '../../types/fuel';
import { Lorry } from '../../types/lorry';
import { calculateTripFuel, summarize } from '../../utils/fuelAnalytics';
import {
  fetchRoadRoute,
  formatDuration,
  reverseGeocodeLocation,
} from '../../services/routingService';
import { FuelEstimateService } from '../../services/fuelEstimateService';
import { FuelReceiptService } from '../../services/fuelReceiptService';
import { formatINR } from '../../utils/formatters';

interface FuelCalculatorSectionProps {
  lorry: Lorry;
  lorryFuelEntries?: FuelLedgerEntry[];
}

interface StopItem {
  id: string;
  location: RouteLocation | null;
}

type PickTarget = { kind: 'origin' } | { kind: 'destination' };

/**
 * Minimal pure-black mobile-first Diesel Calculator.
 * Reuses routingService (OSRM road distance), calculateTripFuel, and FuelEstimateService.
 * Strictly separates estimates from actual FuelReceiptService purchases.
 */
export const FuelCalculatorSection: React.FC<FuelCalculatorSectionProps> = ({
  lorry,
  lorryFuelEntries = [],
}) => {
  const lorryDefaults = useMemo(() => {
    const stats = summarize(lorryFuelEntries);
    const latestReceipt = FuelReceiptService.getByLorryId(lorry.id)[0];
    const preferredMileage =
      lorry.mileageKmPerL && lorry.mileageKmPerL > 0
        ? lorry.mileageKmPerL.toFixed(1)
        : stats.avgMileage
          ? stats.avgMileage.toFixed(2)
          : '';
    return {
      mileage: preferredMileage,
      price: latestReceipt ? latestReceipt.pricePerLitre.toFixed(2) : '91.50',
    };
  }, [lorry.id, lorry.mileageKmPerL, lorryFuelEntries]);

  // Route & Map Pick state
  const [origin, setOrigin] = useState<RouteLocation | null>(null);
  const [stops, setStops] = useState<StopItem[]>([]);
  const [destination, setDestination] = useState<RouteLocation | null>(null);
  const [pickTarget, setPickTarget] = useState<PickTarget | null>(null);
  const [includeReturn, setIncludeReturn] = useState(false);

  // Manual distance fallback (only if user explicitly types a distance)
  const [manualDistanceInput, setManualDistanceInput] = useState('');

  // OSRM routing state
  const [routedPath, setRoutedPath] = useState<RoutedPathResult | null>(null);
  const [isRouting, setIsRouting] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Fuel parameters
  const [mileageInput, setMileageInput] = useState(lorryDefaults.mileage);
  const [priceInput, setPriceInput] = useState(lorryDefaults.price);

  // Calculation state
  const [hasCalculated, setHasCalculated] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  useEffect(() => {
    setMileageInput(lorryDefaults.mileage);
    setPriceInput(lorryDefaults.price);
    setHasCalculated(false);
    setValidationError(null);
    setSaveNotice(null);
  }, [lorry.id, lorryDefaults.mileage, lorryDefaults.price]);

  const orderedWaypoints = useMemo(() => {
    const list: RouteLocation[] = [];
    if (origin) list.push(origin);
    stops.forEach((s) => {
      if (s.location) list.push(s.location);
    });
    if (destination) list.push(destination);
    return list;
  }, [origin, stops, destination]);

  // Fetch actual OSRM road route when origin & destination are set
  useEffect(() => {
    if (!origin || !destination) {
      setRoutedPath(null);
      setRouteError(null);
      return;
    }

    const controller = new AbortController();
    setIsRouting(true);
    setRouteError(null);

    fetchRoadRoute(orderedWaypoints, controller.signal)
      .then((res) => {
        setRoutedPath(res);
        setManualDistanceInput('');
      })
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setRoutedPath(null);
          setRouteError(
            err instanceof Error
              ? err.message
              : 'Could not calculate road route. Enter distance manually below or retry.'
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsRouting(false);
      });

    return () => controller.abort();
  }, [origin, destination, orderedWaypoints]);

  const activeOneWayDistanceKm = useMemo(() => {
    if (manualDistanceInput.trim() !== '') {
      const parsed = parseFloat(manualDistanceInput);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
    return routedPath?.distanceKm ?? 0;
  }, [manualDistanceInput, routedPath]);

  const calculation: TripFuelCalculation | null = useMemo(() => {
    if (!hasCalculated) return null;
    const mileage = parseFloat(mileageInput);
    const price = parseFloat(priceInput);
    return calculateTripFuel(activeOneWayDistanceKm, includeReturn, mileage, price, 0);
  }, [hasCalculated, activeOneWayDistanceKm, includeReturn, mileageInput, priceInput]);

  const mapMarkers = useMemo<MapWaypointMarker[]>(() => {
    const list: MapWaypointMarker[] = [];
    if (origin) list.push({ key: 'start', role: 'start', location: origin });
    stops.forEach((s, idx) => {
      if (s.location) list.push({ key: s.id, role: 'stop', stopIndex: idx, location: s.location });
    });
    if (destination) list.push({ key: 'destination', role: 'destination', location: destination });
    return list;
  }, [origin, stops, destination]);

  const handleMapPick = useCallback(
    async (lat: number, lng: number) => {
      if (!pickTarget) return;
      const target = pickTarget;
      setPickTarget(null);
      let label = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      try {
        label = await reverseGeocodeLocation(lat, lng);
      } catch {
        // Fallback to clicked coordinates
      }
      const loc: RouteLocation = { label, shortName: label, lat, lng };
      if (target.kind === 'origin') setOrigin(loc);
      else setDestination(loc);
    },
    [pickTarget]
  );

  const handleDragMarker = useCallback(
    async (marker: MapWaypointMarker, lat: number, lng: number) => {
      let label = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      try {
        label = await reverseGeocodeLocation(lat, lng);
      } catch {
        // Fallback to dragged coordinates
      }
      const loc: RouteLocation = { label, shortName: label, lat, lng };
      if (marker.role === 'start') setOrigin(loc);
      else if (marker.role === 'destination') setDestination(loc);
      else {
        setStops((prev) =>
          prev.map((s) => (s.id === marker.key ? { ...s, location: loc } : s))
        );
      }
    },
    []
  );

  const handleToggleMapPick = () => {
    if (pickTarget) {
      setPickTarget(null);
      return;
    }
    setPickTarget(!origin ? { kind: 'origin' } : { kind: 'destination' });
  };

  const handleAddStop = () => {
    setStops((prev) => [...prev, { id: `stop-${Date.now()}-${prev.length}`, location: null }]);
  };

  const handleCalculateDiesel = () => {
    setSaveNotice(null);
    if (activeOneWayDistanceKm <= 0) {
      setValidationError(
        'Select Starting Location and Destination for road distance, or enter trip distance (km).'
      );
      setHasCalculated(false);
      return;
    }
    const mileage = parseFloat(mileageInput);
    if (!Number.isFinite(mileage) || mileage <= 0) {
      setValidationError('Enter a valid lorry mileage (km/L) greater than zero.');
      setHasCalculated(false);
      return;
    }
    const price = parseFloat(priceInput);
    if (!Number.isFinite(price) || price <= 0) {
      setValidationError('Enter a valid diesel price (₹/L) greater than zero.');
      setHasCalculated(false);
      return;
    }
    setValidationError(null);
    setHasCalculated(true);
  };

  const handleSaveEstimate = () => {
    if (!calculation) return;
    const routeLabels =
      orderedWaypoints.length >= 2
        ? orderedWaypoints.map((w) => w.shortName)
        : [`${activeOneWayDistanceKm} km Trip Estimate`];

    FuelEstimateService.saveEstimate({
      ...calculation,
      lorryId: lorry.id,
      lorryRegistration: lorry.registrationNumber,
      routeLabels,
      distanceSource: manualDistanceInput.trim() === '' && routedPath ? 'OSRM_ROAD' : 'MANUAL_DEMO',
      durationSeconds:
        manualDistanceInput.trim() === '' && routedPath
          ? includeReturn
            ? routedPath.durationSeconds * 2
            : routedPath.durationSeconds
          : undefined,
    });

    setSaveNotice(
      `Estimate saved for ${lorry.registrationNumber} (kept separate from actual fuel purchases).`
    );
    window.setTimeout(() => setSaveNotice(null), 4500);
  };

  const pickingLabel = pickTarget
    ? pickTarget.kind === 'origin'
      ? 'Tap on the map to set Starting Location'
      : 'Tap on the map to set Destination'
    : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4 rounded-3xl bg-black p-4 text-white sm:p-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div>
          <h2 className="text-base font-bold tracking-tight text-white">Diesel Calculator</h2>
          <p className="text-xs text-zinc-400">
            <span className="font-mono text-zinc-200">{lorry.registrationNumber}</span> · Trip fuel &amp; cost estimate
          </p>
        </div>
        <span className="rounded-full border border-zinc-800 bg-[#141416] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
          Estimate Only
        </span>
      </div>

      {/* Minimal Dark Charcoal Location Panel */}
      <div className="rounded-2xl border border-zinc-800 bg-[#141416] p-2">
        <LocationSearchInput
          variant="dark"
          indicatorDot="green"
          placeholder="Starting Location"
          value={origin}
          onSelect={setOrigin}
          badgeText="A"
          badgeColor="bg-emerald-500"
        />

        {stops.map((stop, idx) => (
          <div key={stop.id} className="border-t border-zinc-800/90 pt-1 mt-1">
            <LocationSearchInput
              variant="dark"
              indicatorDot="neutral"
              placeholder={`Stop ${idx + 1}`}
              value={stop.location}
              onSelect={(loc) =>
                setStops((prev) =>
                  prev.map((s) => (s.id === stop.id ? { ...s, location: loc } : s))
                )
              }
              onRemove={() => setStops((prev) => prev.filter((s) => s.id !== stop.id))}
              badgeText={String(idx + 1)}
              badgeColor="bg-zinc-600"
            />
          </div>
        ))}

        <div className="border-t border-zinc-800/90 pt-1 mt-1">
          <LocationSearchInput
            variant="dark"
            indicatorDot="orange"
            placeholder="Destination"
            value={destination}
            onSelect={setDestination}
            badgeText="B"
            badgeColor="bg-orange-500"
          />
        </div>
      </div>

      {/* Rounded Outline Pills: Select from Map & Add Stops */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleToggleMapPick}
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

      {pickTarget && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#141416] px-3.5 py-2 text-xs">
          <span className="text-zinc-300">{pickingLabel}</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setPickTarget({ kind: 'origin' })}
              className={clsx(
                'rounded-full px-2.5 py-1 text-[11px] font-semibold',
                pickTarget.kind === 'origin'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-zinc-400 hover:text-white'
              )}
            >
              Start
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
              Destination
            </button>
          </div>
        </div>
      )}

      {/* Distance / Mileage / Price Compact Panel */}
      <div className="rounded-2xl border border-zinc-800 bg-[#141416] p-4 space-y-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Distance (km) {routedPath && !manualDistanceInput ? '· OSRM' : ''}
            </label>
            <input
              type="number"
              min="0"
              step="0.1"
              value={
                manualDistanceInput !== ''
                  ? manualDistanceInput
                  : routedPath
                    ? String(routedPath.distanceKm)
                    : ''
              }
              onChange={(e) => setManualDistanceInput(e.target.value)}
              placeholder={isRouting ? 'Routing...' : 'Auto or enter km'}
              className="min-h-[44px] w-full rounded-xl border border-zinc-800 bg-black px-3 font-mono text-sm text-white placeholder-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Lorry Mileage (km/L)
            </label>
            <input
              type="number"
              min="0.1"
              step="0.1"
              value={mileageInput}
              onChange={(e) => setMileageInput(e.target.value)}
              placeholder="e.g. 4.5"
              className="min-h-[44px] w-full rounded-xl border border-zinc-800 bg-black px-3 font-mono text-sm text-white placeholder-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Diesel Price (₹/L)
            </label>
            <input
              type="number"
              min="0.1"
              step="0.1"
              value={priceInput}
              onChange={(e) => setPriceInput(e.target.value)}
              placeholder="e.g. 92.00"
              className="min-h-[44px] w-full rounded-xl border border-zinc-800 bg-black px-3 font-mono text-sm text-white placeholder-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setIncludeReturn((r) => !r)}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              includeReturn
                ? 'border-white bg-white/10 text-white'
                : 'border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
            )}
          >
            <RotateCw className="h-3 w-3" />
            Return Trip ({includeReturn ? '2×' : '1×'})
          </button>

          {routedPath && !manualDistanceInput && (
            <span className="text-[11px] text-zinc-400">
              Est. drive time: <strong className="text-zinc-200">{formatDuration(routedPath.durationSeconds)}</strong>
            </span>
          )}
        </div>
      </div>

      {/* Calculate Diesel Button */}
      <button
        type="button"
        disabled={isRouting}
        onClick={handleCalculateDiesel}
        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black transition-colors hover:bg-zinc-200 disabled:opacity-60"
      >
        {isRouting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Fetching Road Distance...
          </>
        ) : (
          <>
            <Calculator className="h-4 w-4" />
            Calculate Diesel
          </>
        )}
      </button>

      {/* Errors / Save Notice */}
      {(validationError || routeError) && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-950/40 px-3.5 py-3 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-400" />
          <span>{validationError || routeError}</span>
        </div>
      )}

      {saveNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-3.5 py-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-400" />
          <span>{saveNotice}</span>
        </div>
      )}

      {/* Estimated Litres & Total Cost Result Panel */}
      {calculation && (
        <div className="rounded-2xl border border-zinc-800 bg-[#141416] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <BookmarkCheck className="h-3.5 w-3.5 text-[#f5c431]" />
              Estimated Diesel Requirement
            </span>
            <span className="font-mono text-xs text-zinc-400">
              {calculation.totalDistanceKm.toLocaleString('en-IN')} km · {calculation.mileageKmPerL} km/L
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-zinc-800 bg-black p-3">
              <p className="flex items-center gap-1 text-[11px] text-zinc-400">
                <Fuel className="h-3.5 w-3.5 text-[#f5c431]" />
                Estimated Litres
              </p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-white">
                {calculation.totalDieselLitres.toFixed(2)} L
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-black p-3">
              <p className="text-[11px] text-zinc-400">Estimated Total Cost</p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-[#f5c431]">
                {formatINR(calculation.totalFuelCost)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-3">
            <span className="text-[11px] text-zinc-400">
              Estimate only · Not logged as an actual purchase
            </span>
            <button
              type="button"
              onClick={handleSaveEstimate}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-zinc-700 px-4 py-1.5 text-xs font-semibold text-white hover:border-zinc-500"
            >
              <Save className="h-3.5 w-3.5" />
              Save Estimate
            </button>
          </div>
        </div>
      )}

      {/* Interactive Route Map Below */}
      <div className="overflow-hidden rounded-2xl border border-zinc-800">
        <RoutePlannerMap
          markers={mapMarkers}
          routes={routedPath ? [routedPath] : []}
          selectedRouteIndex={0}
          onSelectRouteIndex={() => undefined}
          pickingLabel={pickingLabel}
          onMapPick={handleMapPick}
          onDragMarker={handleDragMarker}
          isLoading={isRouting}
          error={routeError}
        />
      </div>
    </div>
  );
};
