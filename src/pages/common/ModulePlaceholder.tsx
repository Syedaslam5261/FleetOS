import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Truck, ArrowRight } from 'lucide-react';

interface ModulePlaceholderProps {
  moduleName: string;
  moduleDescription: string;
}

export const ModulePlaceholder: React.FC<ModulePlaceholderProps> = ({
  moduleName,
  moduleDescription,
}) => {
  const navigate = useNavigate();

  return (
    <div className="py-12 max-w-2xl mx-auto">
      <div className="rounded-2xl border border-[#263244] bg-[#111827] p-8 text-center space-y-5 shadow-xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#263244] bg-[#172033] text-[#FACC15]">
          <Truck className="w-7 h-7" />
        </div>
        <div>
          <span className="inline-block rounded-full border border-[#FACC15]/30 bg-[#FACC15]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#FACC15]">
            FleetOS Module
          </span>
          <h2 className="mt-3 text-xl font-extrabold text-[#F8FAFC]">{moduleName}</h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#94A3B8]">
            {moduleDescription}
          </p>
        </div>

        <div className="pt-1">
          <button
            type="button"
            onClick={() => navigate('/fleet')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FACC15] px-5 py-2.5 text-xs font-extrabold text-[#05070B] hover:bg-[#fde047] transition-colors"
          >
            Open Fleet Home
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
