import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FleetOSLogo } from '../common/FleetOSBrand';

const PAGE_TITLES: Array<{ prefix: string; title: string }> = [
  { prefix: '/fleet', title: 'Fleet Home' },
  { prefix: '/diesel', title: 'Diesel Management' },
  { prefix: '/trips', title: 'Trips' },
  { prefix: '/maintenance', title: 'Maintenance' },
  { prefix: '/expenses', title: 'Expenses' },
  { prefix: '/reports', title: 'Reports' },
  { prefix: '/settings', title: 'Settings' },
];

export const Header: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const match = PAGE_TITLES.find((p) => location.pathname.startsWith(p.prefix));
  const pageTitle = match ? match.title : 'FleetOS';

  return (
    <header className="sticky top-0 z-30 w-full border-b border-[#263244] bg-[#0B0F17]/95 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left: FleetOS Logo + Relevant Page Title */}
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/fleet')}
            className="flex items-center flex-shrink-0 focus:outline-none"
            title="FleetOS — Fleet Home"
          >
            <FleetOSLogo variant="dark" />
          </button>

          <span className="h-6 w-px bg-[#263244] flex-shrink-0" aria-hidden="true" />
          <h1 className="truncate text-sm font-semibold text-[#F8FAFC] sm:text-base">
            {pageTitle}
          </h1>
        </div>

        {/* Right: Generic Fleet Owner Profile */}
        <div className="flex items-center gap-2.5 flex-shrink-0">
          <div className="hidden sm:block text-right">
            <p className="text-xs font-semibold text-[#F8FAFC] leading-tight">Fleet Owner</p>
            <p className="text-[11px] text-[#94A3B8] leading-tight">Demo Account</p>
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#FACC15]/30 bg-[#172033] text-xs font-extrabold text-[#FACC15]">
            FO
          </div>
        </div>
      </div>
    </header>
  );
};
