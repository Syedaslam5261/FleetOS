import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Header } from './Header';

export const Layout: React.FC = () => {
  const location = useLocation();
  const isDarkStandalone =
    location.pathname === '/fleet' ||
    location.pathname === '/fleet/' ||
    location.pathname === '/trips' ||
    location.pathname === '/trips/';

  // FleetOS Home & Trip Management own their own dark mobile-first header & viewport
  if (isDarkStandalone) {
    return (
      <div className="min-h-screen w-full bg-[#05070b] font-sans text-white">
        <Outlet />
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-slate-50 font-sans">
      <Header />
      <main className="w-full px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
};
