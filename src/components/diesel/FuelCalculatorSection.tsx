import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  Crosshair,
  Fuel,
  Gauge,
  IndianRupee,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  RotateCw,
  Route as RouteIcon,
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
 * Stitch-styled Obsidian & Yellow Diesel Calculator.
 * Preserves 100% of existing OSRM routing, calculateTripFuel, map interaction,
 * selected lorry defaults, and FuelEstimateService localStorage persistence.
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

  const handleCalculateDiesel = (e?: React.FormEvent) => {
    e?.preventDefault();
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

  const handleReset = () => {
    setOrigin(null);
    setStops([]);
    setDestination(null);
    setPickTarget(null);
    setIncludeReturn(false);
    setManualDistanceInput('');
    setRoutedPath(null);
    setRouteError(null);
    setMileageInput(lorryDefaults.mileage);
    setPriceInput(lorryDefaults.price);
    setHasCalculated(false);
    setValidationError(null);
    setSaveNotice(null);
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
      ? 'Starting Location'
      : 'Destination'
    : null;

  return (
    <div className="fleetos-calc-body mx-auto w-full max-w-7xl space-y-6 rounded-[16px] bg-[#0E0E11] p-4 text-[#E4E1E6] sm:p-6">
      {/* Contextual Header Bar (Stitch Obsidian & Yellow) */}
      <div className="flex flex-col justify-between gap-4 rounded-[16px] border border-[#353438] bg-[#131316] p-4 sm:flex-row sm:items-center sm:px-6 sm:py-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#F5B800] text-[#1B1B1E]">
            <Fuel className="h-5 w-5 stroke-[2.2]" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#C8C5CA]">
              Diesel Management / Diesel Calculator
            </p>
            <h2 className="fleetos-calc-headline truncate text-[20px] font-semibold leading-7 tracking-[-0.25px] text-[#E4E1E6]">
              Diesel Calculator
            </h2>
          </div>
        </div>

        {/* Compact Truck Identification Pill */}
        <div className="inline-flex items-center gap-2 self-start rounded-full border border-[#353438] bg-[#1B1B1E] px-3.5 py-1.5 sm:self-auto shrink-0">
          <span className="h-2 w-2 rounded-full bg-[#F5B800]" aria-hidden="true" />
          <span className="fleetos-calc-mono text-xs font-bold text-[#F5B800] tabular-nums">
            {lorry.registrationNumber}
          </span>
          <span className="hidden text-xs text-[#C8C5CA] md:inline">
            · {lorry.model}
          </span>
        </div>
      </div>

      {/* Balanced 12-Column Desktop Workspace / Vertical Stack on Mobile */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Column: Route & Fuel Expense Inputs */}
        <section
          aria-labelledby="calc-inputs-heading"
          className="flex flex-col gap-5 rounded-[16px] border border-[#353438] bg-[#131316] p-4 sm:p-6 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#353438] pb-3.5">
            <div>
              <h3
                id="calc-inputs-heading"
                className="fleetos-calc-headline text-[20px] font-semibold leading-7 tracking-[-0.25px] text-[#E4E1E6]"
              >
                Fuel Expense Inputs
              </h3>
              <p className="mt-0.5 text-[13px] text-[#C8C5CA]">
                Calculate estimated diesel litres and trip fuel cost for your truck.
              </p>
            </div>
            <span className="rounded-full border border-[#353438] bg-[#1B1B1E] px-3 py-1 text-[11px] font-semibold text-[#F5B800]">
              INR (₹) · Litres · KM
            </span>
          </div>

          <form onSubmit={handleCalculateDiesel} className="flex flex-col gap-4">
            {/* Route Locations Card (Preserves OSRM Multi-Stop & Autocomplete) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">
                  Route Distance (OSRM Road Routing)
                </span>
                <span className="text-[11px] text-[#9C8F78]">Optional if entering km manually</span>
              </div>

              <div className="rounded-[12px] border border-[#353438] bg-[#1B1B1E] p-2">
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
                  <div key={stop.id} className="mt-1 border-t border-[#353438] pt-1">
                    <LocationSearchInput
                      variant="dark"
                      indicatorDot="neutral"
                      placeholder={`Intermediate Stop ${idx + 1}`}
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

                <div className="mt-1 border-t border-[#353438] pt-1">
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

              {/* Select from Map & Add Stops Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleToggleMapPick}
                  className={clsx(
                    'inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-[10px] border px-3.5 py-2 text-xs font-semibold transition-colors',
                    pickTarget
                      ? 'border-[#F5B800] bg-[#F5B800] text-[#1B1B1E]'
                      : 'border-[#353438] bg-[#1B1B1E] text-[#E4E1E6] hover:border-[#F5B800]'
                  )}
                >
                  <Crosshair
                    className={clsx(
                      'h-3.5 w-3.5',
                      pickTarget ? 'text-[#1B1B1E]' : 'text-[#F5B800]'
                    )}
                  />
                  {pickTarget ? 'Cancel Map Pick' : 'Select from Map'}
                </button>

                <button
                  type="button"
                  onClick={handleAddStop}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-[10px] border border-[#353438] bg-[#1B1B1E] px-3.5 py-2 text-xs font-semibold text-[#E4E1E6] transition-colors hover:border-[#F5B800]"
                >
                  <Plus className="h-3.5 w-3.5 text-[#F5B800]" />
                  Add Stops
                </button>
              </div>

              {pickTarget && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#F5B800]/40 bg-[#1B1B1E] px-3.5 py-2 text-xs">
                  <span className="text-[#C8C5CA]">
                    Tap map below to set: <strong className="text-[#F5B800]">{pickingLabel}</strong>
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPickTarget({ kind: 'origin' })}
                      className={clsx(
                        'rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                        pickTarget.kind === 'origin'
                          ? 'bg-[#14532D] text-[#86EFAC]'
                          : 'border border-[#353438] text-[#C8C5CA] hover:text-[#E4E1E6]'
                      )}
                    >
                      Start
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickTarget({ kind: 'destination' })}
                      className={clsx(
                        'rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                        pickTarget.kind === 'destination'
                          ? 'bg-[#78350F] text-[#FDE68A]'
                          : 'border border-[#353438] text-[#C8C5CA] hover:text-[#E4E1E6]'
                      )}
                    >
                      Destination
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Distance (KM) */}
            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">
                  One-Way Distance (KM)
                </span>
                {routedPath && !manualDistanceInput ? (
                  <span className="text-[11px] font-semibold text-[#F5B800]">
                    Auto-filled via OSRM
                  </span>
                ) : (
                  <span className="text-[11px] text-[#9C8F78]">Auto or manual override</span>
                )}
              </div>
              <div className="relative flex items-center">
                <RouteIcon
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#F5B800]"
                />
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
                  placeholder={isRouting ? 'Fetching OSRM road distance...' : 'Enter distance in km'}
                  className="fleetos-calc-mono min-h-[46px] w-full rounded-[10px] border border-[#353438] bg-[#1B1B1E] py-2.5 pl-10 pr-12 text-sm text-[#E4E1E6] tabular-nums placeholder:text-[#9C8F78] focus:border-[#F5B800] focus:outline-none focus:ring-1 focus:ring-[#F5B800]"
                />
                <span className="pointer-events-none absolute right-3.5 text-xs font-semibold text-[#C8C5CA]">
                  km
                </span>
              </div>
            </label>

            {/* Mileage & Price Per Litre */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-[#E4E1E6]">
                  Lorry Mileage (km/L)
                </span>
                <div className="relative flex items-center">
                  <Gauge
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#F5B800]"
                  />
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={mileageInput}
                    onChange={(e) => setMileageInput(e.target.value)}
                    placeholder="e.g. 4.5"
                    className="fleetos-calc-mono min-h-[46px] w-full rounded-[10px] border border-[#353438] bg-[#1B1B1E] py-2.5 pl-10 pr-14 text-sm text-[#E4E1E6] tabular-nums placeholder:text-[#9C8F78] focus:border-[#F5B800] focus:outline-none focus:ring-1 focus:ring-[#F5B800]"
                  />
                  <span className="pointer-events-none absolute right-3.5 text-xs font-semibold text-[#C8C5CA]">
                    km/L
                  </span>
                </div>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-[#E4E1E6]">
                  Price Per Litre (₹)
                </span>
                <div className="relative flex items-center">
                  <IndianRupee
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#F5B800]"
                  />
                  <input
                    type="number"
                    min="0.1"
                    step="0.01"
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    placeholder="e.g. 91.50"
                    className="fleetos-calc-mono min-h-[46px] w-full rounded-[10px] border border-[#353438] bg-[#1B1B1E] py-2.5 pl-10 pr-14 text-sm text-[#E4E1E6] tabular-nums placeholder:text-[#9C8F78] focus:border-[#F5B800] focus:outline-none focus:ring-1 focus:ring-[#F5B800]"
                  />
                  <span className="pointer-events-none absolute right-3.5 text-xs font-semibold text-[#C8C5CA]">
                    ₹ / L
                  </span>
                </div>
              </label>
            </div>

            {/* Return Trip Toggle & Drive Time */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIncludeReturn((r) => !r)}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors',
                  includeReturn
                    ? 'border-[#F5B800] bg-[#402D00] text-[#FFDF9F]'
                    : 'border-[#353438] bg-[#1B1B1E] text-[#C8C5CA] hover:border-[#F5B800] hover:text-[#E4E1E6]'
                )}
              >
                <RotateCw className="h-3.5 w-3.5" />
                Return Trip ({includeReturn ? '2× Round Trip' : '1× One-Way'})
              </button>

              {routedPath && !manualDistanceInput && (
                <span className="text-xs text-[#C8C5CA]">
                  Est. drive time:{' '}
                  <strong className="fleetos-calc-mono text-[#E4E1E6]">
                    {formatDuration(
                      includeReturn ? routedPath.durationSeconds * 2 : routedPath.durationSeconds
                    )}
                  </strong>
                </span>
              )}
            </div>

            {/* Primary Calculate & Reset Buttons */}
            <div className="flex flex-col items-stretch gap-2.5 border-t border-[#353438] pt-4 sm:flex-row sm:items-center">
              <button
                type="submit"
                disabled={isRouting}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#F5B800] px-5 py-3 text-sm font-semibold text-[#1B1B1E] transition-colors hover:bg-[#FFDF9F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B800] disabled:opacity-60"
              >
                {isRouting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Fetching Road Distance...
                  </>
                ) : (
                  <>
                    <Calculator className="h-4 w-4" />
                    Calculate
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[10px] border border-[#353438] bg-[#1B1B1E] px-5 py-3 text-sm font-semibold text-[#E4E1E6] transition-colors hover:border-[#F5B800]"
              >
                <RotateCcw className="h-4 w-4 text-[#C8C5CA]" />
                Reset
              </button>
            </div>
          </form>

          {/* Validation / Routing Error Banner */}
          {(validationError || routeError) && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[10px] border border-rose-500/30 bg-rose-950/40 px-3.5 py-3 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-400" />
              <span>{validationError || routeError}</span>
            </div>
          )}

          {/* Save Notice Banner */}
          {saveNotice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-[10px] border border-[#86EFAC]/30 bg-[#14532D]/70 px-3.5 py-3 text-xs font-medium text-[#86EFAC]"
            >
              <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
              <span>{saveNotice}</span>
            </div>
          )}
        </section>

        {/* Right Column: Calculation Result & Supporting Info */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          {/* Visually Distinct Calculation Result Card */}
          <section
            aria-labelledby="calc-result-heading"
            className="flex flex-col gap-4 rounded-[16px] border border-[#353438] bg-[#131316] p-4 sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <h3
                id="calc-result-heading"
                className="fleetos-calc-headline text-[18px] font-semibold leading-6 text-[#E4E1E6]"
              >
                Calculation Result
              </h3>
              <span className="fleetos-calc-mono text-xs text-[#C8C5CA] tabular-nums">
                {lorry.registrationNumber}
              </span>
            </div>

            {/* Highlighted Total Diesel Cost */}
            <div className="flex flex-col gap-1 rounded-[12px] border border-[#353438] bg-[#1B1B1E] p-5">
              <span className="text-xs font-semibold text-[#C8C5CA]">
                Total Diesel Cost
              </span>
              <span className="fleetos-calc-headline text-[28px] font-bold leading-9 tracking-[-0.5px] text-[#F5B800] tabular-nums sm:text-[34px] sm:leading-10">
                {calculation ? formatINR(calculation.totalFuelCost) : '₹0.00'}
              </span>
            </div>

            {/* Breakdown Rows */}
            <div className="flex flex-col divide-y divide-[#353438]">
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-sm text-[#C8C5CA]">Total Fuel Quantity</span>
                <span className="fleetos-calc-mono text-[15px] font-bold text-[#E4E1E6] tabular-nums">
                  {calculation ? `${calculation.totalDieselLitres.toFixed(2)} L` : '0.00 L'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-sm text-[#C8C5CA]">Total Trip Distance</span>
                <span className="fleetos-calc-mono text-[15px] font-bold text-[#E4E1E6] tabular-nums">
                  {calculation
                    ? `${calculation.totalDistanceKm.toLocaleString('en-IN')} km`
                    : `${(activeOneWayDistanceKm * (includeReturn ? 2 : 1)).toLocaleString('en-IN')} km`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-sm text-[#C8C5CA]">Price Per Litre</span>
                <span className="fleetos-calc-mono text-[15px] font-bold text-[#E4E1E6] tabular-nums">
                  {calculation
                    ? `₹${calculation.dieselPricePerL.toFixed(2)} / L`
                    : priceInput
                      ? `₹${Number(priceInput).toFixed(2)} / L`
                      : '₹0.00 / L'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-[13px] text-[#C8C5CA]">Calculation</span>
                <span className="fleetos-calc-mono text-right text-xs text-[#F5B800] tabular-nums">
                  {calculation
                    ? `${calculation.totalDieselLitres.toFixed(2)} L × ₹${calculation.dieselPricePerL.toFixed(2)} = ${formatINR(calculation.totalFuelCost)}`
                    : 'Enter inputs & click Calculate'}
                </span>
              </div>
            </div>

            {/* Save Estimate Action */}
            {calculation && (
              <div className="flex flex-col gap-2 border-t border-[#353438] pt-4">
                <button
                  type="button"
                  onClick={handleSaveEstimate}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[10px] border border-[#F5B800] bg-[#402D00]/60 px-4 py-2 text-xs font-semibold text-[#FFDF9F] transition-colors hover:bg-[#F5B800] hover:text-[#1B1B1E]"
                >
                  <Save className="h-4 w-4" />
                  Save Estimate for {lorry.registrationNumber}
                </button>
                <span className="text-center text-[11px] text-[#9C8F78]">
                  Estimate only · Not logged as an actual diesel purchase
                </span>
              </div>
            )}
          </section>

          {/* Supporting Information Card (Stitch Design) */}
          <section
            aria-labelledby="calc-info-heading"
            className="flex items-start gap-3.5 rounded-[16px] border border-[#353438] bg-[#131316] p-4 sm:p-5"
          >
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#F5B800]" aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <h4
                id="calc-info-heading"
                className="text-sm font-semibold text-[#E4E1E6]"
              >
                How this is calculated
              </h4>
              <p className="text-[13px] leading-[18px] text-[#C8C5CA]">
                Estimated Fuel Quantity equals Total Distance (1× one-way or 2× return) divided by
                Lorry Mileage (km/L). Total Diesel Cost multiplies Estimated Litres by Price Per
                Litre (₹). Saved estimates remain strictly separate from actual fuel receipts.
              </p>
            </div>
          </section>
        </div>
      </div>

      {/* Interactive Route Map Below */}
      <div className="overflow-hidden rounded-[16px]">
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
