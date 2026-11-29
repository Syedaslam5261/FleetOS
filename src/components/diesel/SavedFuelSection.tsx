import React, { useEffect, useState } from 'react';
import {
  BookmarkCheck,
  Calculator,
  Calendar,
  Fuel,
  Gauge,
  Info,
  MapPin,
  Route,
  Trash2,
} from 'lucide-react';
import { Lorry } from '../../types/lorry';
import { SavedFuelEstimate } from '../../types/fuel';
import { FuelEstimateService } from '../../services/fuelEstimateService';
import { formatDate, formatINR } from '../../utils/formatters';

interface SavedFuelSectionProps {
  lorry: Lorry;
  onOpenCalculator: () => void;
}

/**
 * Dedicated Saved Fuel view (Phase 4A).
 * Reads exclusively from FuelEstimateService scoped to the selected lorry.
 * Clearly distinguishes saved estimates from actual purchased fuel records.
 */
export const SavedFuelSection: React.FC<SavedFuelSectionProps> = ({
  lorry,
  onOpenCalculator,
}) => {
  const [estimates, setEstimates] = useState<SavedFuelEstimate[]>(() =>
    FuelEstimateService.getByLorryId(lorry.id)
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    setEstimates(FuelEstimateService.getByLorryId(lorry.id));
    const unsub = FuelEstimateService.subscribe(() => {
      setEstimates(FuelEstimateService.getByLorryId(lorry.id));
    });
    return unsub;
  }, [lorry.id]);

  const handleDelete = (id: string) => {
    FuelEstimateService.deleteEstimate(id);
    if (expandedId === id) setExpandedId(null);
  };

  return (
    <div className="space-y-5">
      {/* Dark Charcoal/Navy Header Card */}
      <div className="rounded-2xl border border-white/10 bg-gradient-to-b from-[#141b2c] to-[#0e1320] p-5 text-white shadow-lg">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#f5c431]/30 bg-[#f5c431]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#f5c431]">
              <BookmarkCheck className="h-3.5 w-3.5" />
              ESTIMATES ONLY · NOT ACTUAL PURCHASES
            </div>
            <h2 className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
              Saved Fuel Estimates —{' '}
              <span className="font-mono text-[#f5c431]">{lorry.registrationNumber}</span>
            </h2>
            <p className="text-xs text-slate-400">
              Trip fuel estimates saved from the Diesel Calculator. These never appear in Fuel History or actual diesel expenditure reports.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenCalculator}
            className="inline-flex min-h-[44px] flex-shrink-0 items-center justify-center gap-2 rounded-xl bg-[#f5c431] px-4 py-2.5 text-xs font-extrabold text-[#0b101d] shadow-sm transition-colors hover:bg-[#ffd24d]"
          >
            <Calculator className="h-4 w-4" />
            New Fuel Estimate
          </button>
        </div>
      </div>

      {/* Estimates List or Clean Empty State */}
      {estimates.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-[#0e1320] px-6 py-14 text-center text-white">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[#161d2e] text-[#f5c431]">
            <BookmarkCheck className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-bold text-white">
            No saved fuel estimates for {lorry.registrationNumber}
          </h3>
          <p className="mt-1 max-w-sm text-xs text-slate-400">
            Use the Diesel Calculator to estimate fuel litres and cost for a trip, then save it here for quick reference.
          </p>
          <button
            type="button"
            onClick={onOpenCalculator}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#f5c431] px-4 py-2.5 text-xs font-extrabold text-[#0b101d] hover:bg-[#ffd24d]"
          >
            <Calculator className="h-4 w-4" />
            Open Diesel Calculator
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {estimates.map((est) => {
            const isExpanded = expandedId === est.id;
            return (
              <div
                key={est.id}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#111624] p-4 text-white shadow-md transition-colors hover:border-[#f5c431]/35"
              >
                <div className="space-y-3">
                  {/* Top Row: Route & Estimate Badge */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                        <MapPin className="h-3.5 w-3.5 flex-shrink-0 text-[#f5c431]" />
                        <span className="truncate">
                          {est.routeLabels && est.routeLabels.length >= 2
                            ? est.routeLabels.join(' → ')
                            : `${est.totalDistanceKm.toLocaleString('en-IN')} km Trip Estimate`}
                        </span>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                        <Calendar className="h-3 w-3 text-slate-500" />
                        Saved {formatDate(est.createdAt)} ·{' '}
                        <span className="font-mono text-slate-300">{lorry.registrationNumber}</span>
                      </p>
                    </div>

                    <span className="flex-shrink-0 rounded-full border border-[#f5c431]/30 bg-[#f5c431]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#f5c431]">
                      Estimate
                    </span>
                  </div>

                  {/* Key Metrics Grid */}
                  <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-white/5 bg-[#0a0e18] p-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Est. Diesel
                      </p>
                      <p className="mt-0.5 font-mono text-base font-extrabold text-white">
                        {est.totalDieselLitres.toFixed(2)} L
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Est. Cost
                      </p>
                      <p className="mt-0.5 font-mono text-base font-extrabold text-[#f5c431]">
                        {formatINR(est.totalFuelCost)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-300">
                      <Route className="h-3.5 w-3.5 text-blue-400" />
                      <span className="font-mono">{est.totalDistanceKm.toLocaleString('en-IN')} km</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-300">
                      <Gauge className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="font-mono">{est.mileageKmPerL} km/L</span>
                    </div>
                  </div>

                  {/* Expanded Breakdown */}
                  {isExpanded && (
                    <div className="rounded-xl border border-white/5 bg-[#0a0e18]/70 p-3 text-xs text-slate-300 space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Diesel price used:</span>
                        <span className="font-mono font-semibold">₹{est.dieselPricePerL}/L</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Base litres (before buffer):</span>
                        <span className="font-mono font-semibold">{est.baseDieselLitres.toFixed(2)} L</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Safety buffer litres:</span>
                        <span className="font-mono font-semibold">{est.bufferLitres.toFixed(2)} L</span>
                      </div>
                      <div className="pt-1 border-t border-white/5 flex items-center gap-1.5 text-[11px] text-slate-400">
                        <Info className="h-3.5 w-3.5 text-blue-400 flex-shrink-0" />
                        Saved estimate only — does not affect Fuel History or P&amp;L expenses.
                      </div>
                    </div>
                  )}
                </div>

                {/* Actions Footer */}
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : est.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                  >
                    <Fuel className="h-3.5 w-3.5 text-[#f5c431]" />
                    {isExpanded ? 'Hide Details' : 'View Breakdown'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(est.id)}
                    aria-label={`Delete estimate ${est.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
