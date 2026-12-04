import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  Fuel,
  Info,
  MapPin,
  Phone,
  Play,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  Search,
  Shield,
  Truck,
  UserCheck,
  UserMinus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Lorry } from '../../types/lorry';
import {
  DriverAvailabilityStatus,
  DriverRole,
  DriverService,
  getLicenceValidityStatus,
  LorryDriver,
  normalizeMobileNumber,
} from '../../services/driverService';
import {
  ALLOWED_ASSIGNMENT_TRANSITIONS,
  AssignmentStatus,
  DriverAssignment,
  DriverAssignmentService,
} from '../../services/driverAssignmentService';
import { TripService } from '../../services/tripService';
import { FuelReceiptService } from '../../services/fuelReceiptService';
import { formatDuration } from '../../services/routingService';
import { Modal } from '../common/Modal';
import { SendToDriverModal } from './SendToDriverModal';
import { DEMO_OWNER_ID } from '../../utils/storageAdapter';
import { formatDate, formatDateOnly, formatINR } from '../../utils/formatters';

interface DriversManagementSectionProps {
  lorry: Lorry;
}

type DriverFilter = 'all' | DriverAvailabilityStatus;
type WorkFilter = 'ALL' | 'NEW' | 'ACCEPTED' | 'IN_PROGRESS' | 'COMPLETED' | 'CLOSED';

const DRIVER_FILTERS: Array<{ id: DriverFilter; label: string }> = [
  { id: 'all', label: 'All Drivers' },
  { id: 'Available', label: 'Available' },
  { id: 'On Trip', label: 'On Trip' },
  { id: 'Inactive', label: 'Inactive' },
];

const WORK_FILTERS: Array<{ id: WorkFilter; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'NEW', label: 'New / Assigned' },
  { id: 'ACCEPTED', label: 'Accepted' },
  { id: 'IN_PROGRESS', label: 'In Progress' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'CLOSED', label: 'Rejected / Cancelled' },
];

const DRIVER_STATUS_PILL: Record<DriverAvailabilityStatus, { pill: string; dot: string }> = {
  Available: { pill: 'bg-[#14532D] text-[#86EFAC]', dot: 'bg-[#86EFAC]' },
  'On Trip': { pill: 'bg-[#402D00] text-[#FFD98B]', dot: 'bg-[#FFD98B]' },
  Inactive: { pill: 'bg-[#272A30] text-[#A1A1AA]', dot: 'bg-[#A1A1AA]' },
};

const ASSIGNMENT_STATUS_PILL: Record<AssignmentStatus, string> = {
  ASSIGNED: 'bg-[#FACC15]/15 text-[#FACC15] border-[#FACC15]/30',
  ACCEPTED: 'bg-[#1E3A5F] text-[#93C5FD] border-[#93C5FD]/30',
  IN_PROGRESS: 'bg-blue-500/20 text-blue-300 border-blue-400/30',
  COMPLETED: 'bg-[#14532D] text-[#86EFAC] border-[#86EFAC]/30',
  REJECTED: 'bg-rose-950/60 text-rose-300 border-rose-500/30',
  CANCELLED: 'bg-[#272A30] text-[#A1A1AA] border-[#272A30]',
};

const LICENCE_STATUS_PILL: Record<'valid' | 'expiring' | 'expired' | 'missing', string> = {
  valid: 'bg-[#14532D]/80 text-[#86EFAC]',
  expiring: 'bg-[#78350F] text-[#FDE68A]',
  expired: 'bg-rose-950/70 text-rose-300',
  missing: 'bg-[#272A30] text-[#A1A1AA]',
};

function maskLicence(lic?: string): string {
  if (!lic) return 'Not provided';
  const cleaned = lic.trim();
  if (cleaned.length <= 8) return cleaned;
  return `${cleaned.slice(0, 4)} **** ${cleaned.slice(-4)}`;
}

/**
 * Resizes an uploaded image file to a compact <=160x160 JPEG thumbnail data URL
 * so it stays well within localStorage quota (< 20KB) without losing visual clarity.
 */
async function resizeImageToThumbnail(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });
    const maxDim = 160;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable for image processing.');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    if (dataUrl.length > 20_000) {
      return canvas.toDataURL('image/jpeg', 0.5);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const DriversManagementSection: React.FC<DriversManagementSectionProps> = ({ lorry }) => {
  const navigate = useNavigate();
  const ownerId = lorry.ownerId || DEMO_OWNER_ID;
  const [tick, setTick] = useState(0);
  const [statusFilter, setStatusFilter] = useState<DriverFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  // Add / Edit Driver Modal State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<LorryDriver | null>(null);
  const [formName, setFormName] = useState('');
  const [formMobile, setFormMobile] = useState('');
  const [formLicence, setFormLicence] = useState('');
  const [formExpiry, setFormExpiry] = useState('');
  const [formEmergency, setFormEmergency] = useState('');
  const [formRole, setFormRole] = useState<DriverRole>('Secondary Driver');
  const [formStatus, setFormStatus] = useState<DriverAvailabilityStatus>('Available');
  const [formAddress, setFormAddress] = useState('');
  const [formPhotoDataUrl, setFormPhotoDataUrl] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Selected Driver Profile View + Assigned Work / Detail / Reassign State
  const [profileDriverId, setProfileDriverId] = useState<string | null>(null);
  const [workFilter, setWorkFilter] = useState<WorkFilter>('ALL');
  const [viewingAssignment, setViewingAssignment] = useState<DriverAssignment | null>(null);
  const [reassigningAssignment, setReassigningAssignment] = useState<DriverAssignment | null>(null);
  const assignedWorkRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    DriverService.ensurePrimaryDriverFromLorry(lorry);
    setTick((t) => t + 1);
    const u1 = DriverService.subscribe(() => setTick((t) => t + 1));
    const u2 = DriverAssignmentService.subscribe(() => setTick((t) => t + 1));
    const u3 = TripService.subscribe(() => setTick((t) => t + 1));
    const u4 = FuelReceiptService.subscribe(() => setTick((t) => t + 1));
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [lorry]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  const drivers = useMemo(
    () => DriverService.getByLorryId(lorry.id, ownerId),
    [lorry.id, ownerId, tick]
  );

  const kpis = useMemo(
    () => ({
      total: drivers.length,
      active: drivers.filter((d) => d.status !== 'Inactive').length,
      available: drivers.filter((d) => d.status === 'Available').length,
      onTrip: drivers.filter((d) => d.status === 'On Trip').length,
    }),
    [drivers]
  );

  const filteredDrivers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return drivers.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (q) {
        const hay = `${d.name} ${d.id} ${d.mobile} ${d.role} ${d.licenceNumber ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [drivers, statusFilter, searchQuery]);

  const profileDriver = useMemo(
    () =>
      profileDriverId
        ? DriverService.getById(profileDriverId, { ownerId, lorryId: lorry.id }) ?? null
        : null,
    [profileDriverId, ownerId, lorry.id, tick]
  );

  // Strict ownerId + lorryId + driverId isolated assignments
  const profileAssignments = useMemo(() => {
    if (!profileDriver) return [];
    return DriverAssignmentService.getAssignmentsForDriver({
      driverId: profileDriver.id,
      lorryId: lorry.id,
      ownerId,
    });
  }, [profileDriver, lorry.id, ownerId, tick]);

  const filteredProfileAssignments = useMemo(() => {
    return profileAssignments.filter((a) => {
      if (workFilter === 'NEW') return a.assignmentStatus === 'ASSIGNED';
      if (workFilter === 'ACCEPTED') return a.assignmentStatus === 'ACCEPTED';
      if (workFilter === 'IN_PROGRESS') return a.assignmentStatus === 'IN_PROGRESS';
      if (workFilter === 'COMPLETED') return a.assignmentStatus === 'COMPLETED';
      if (workFilter === 'CLOSED') {
        return a.assignmentStatus === 'REJECTED' || a.assignmentStatus === 'CANCELLED';
      }
      return true;
    });
  }, [profileAssignments, workFilter]);

  // Real driver-specific Trip History (conservatively matched, NEVER fabricated)
  const driverTrips = useMemo(() => {
    if (!profileDriver) return [];
    const lorryTrips = TripService.getByLorryId(lorry.id, { ownerId });
    const assignedTripIds = new Set(
      profileAssignments
        .map((a) => a.tripId || a.tripDesignId)
        .filter((id): id is string => Boolean(id))
    );
    const normDriverMobile = normalizeMobileNumber(profileDriver.mobile);
    const normDriverName = profileDriver.name.trim().toLowerCase();

    return lorryTrips.filter((t) => {
      if (assignedTripIds.has(t.id)) return true;
      if (normDriverMobile && t.driverMobile && normalizeMobileNumber(t.driverMobile) === normDriverMobile) {
        return true;
      }
      if (normDriverName && t.driverName && t.driverName.trim().toLowerCase() === normDriverName) {
        return true;
      }
      return false;
    });
  }, [profileDriver, lorry.id, ownerId, profileAssignments, tick]);

  // Real Fuel Entries Submitted (strictly scoped to confidently matched driver trips)
  const driverFuelReceipts = useMemo(() => {
    if (!profileDriver || driverTrips.length === 0) return [];
    const matchedTripIds = new Set(driverTrips.map((t) => t.id));
    return FuelReceiptService.getByLorryId(lorry.id).filter(
      (r) => Boolean(r.tripId) && matchedTripIds.has(r.tripId as string)
    );
  }, [profileDriver, driverTrips, lorry.id, tick]);

  const openAddModal = () => {
    setEditingDriver(null);
    setFormName('');
    setFormMobile('');
    setFormLicence('');
    setFormExpiry('');
    setFormEmergency('');
    setFormRole(drivers.length === 0 ? 'Primary Driver' : 'Secondary Driver');
    setFormStatus('Available');
    setFormAddress('');
    setFormPhotoDataUrl(undefined);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (driver: LorryDriver) => {
    setEditingDriver(driver);
    setFormName(driver.name);
    setFormMobile(driver.mobile);
    setFormLicence(driver.licenceNumber ?? '');
    setFormExpiry(driver.licenceExpiryDate ?? '');
    setFormEmergency(driver.emergencyContact ?? '');
    setFormRole(driver.role);
    setFormStatus(driver.status);
    setFormAddress(driver.address ?? '');
    setFormPhotoDataUrl(driver.photoDataUrl);
    setFormError(null);
    setIsFormOpen(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const thumb = await resizeImageToThumbnail(file);
      setFormPhotoDataUrl(thumb);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to process profile photo.');
    }
  };

  const handleSaveDriver = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      if (editingDriver) {
        const updated = DriverService.updateDriver(
          editingDriver.id,
          {
            name: formName,
            mobile: formMobile,
            licenceNumber: formLicence || undefined,
            licenceExpiryDate: formExpiry || undefined,
            emergencyContact: formEmergency || undefined,
            role: formRole,
            status: formStatus,
            address: formAddress || undefined,
            photoDataUrl: formPhotoDataUrl,
          },
          ownerId
        );
        showToast(`Updated driver ${updated.name} (${updated.id}).`);
      } else {
        const created = DriverService.addDriver({
          ownerId,
          lorryId: lorry.id,
          name: formName,
          mobile: formMobile,
          licenceNumber: formLicence || undefined,
          licenceExpiryDate: formExpiry || undefined,
          emergencyContact: formEmergency || undefined,
          role: formRole,
          status: formStatus,
          address: formAddress || undefined,
          photoDataUrl: formPhotoDataUrl,
        });
        showToast(`Added ${created.name} (${created.id}) to ${lorry.registrationNumber}.`);
      }
      setIsFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save driver.');
    }
  };

  const handleToggleActive = (driver: LorryDriver) => {
    const nextStatus: DriverAvailabilityStatus =
      driver.status === 'Inactive' ? 'Available' : 'Inactive';
    try {
      DriverService.setDriverStatus(driver.id, nextStatus, ownerId);
      showToast(`${driver.name} marked as ${nextStatus}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update driver status.');
    }
  };

  const handleUpdateAssignmentStatus = (
    assignment: DriverAssignment,
    nextStatus: AssignmentStatus
  ) => {
    if (!profileDriver) return;
    try {
      DriverAssignmentService.updateAssignmentStatus({
        assignmentId: assignment.assignmentId,
        driverId: profileDriver.id,
        lorryId: lorry.id,
        ownerId,
        nextStatus,
      });
      showToast(`Assignment ${assignment.assignmentId} updated to ${nextStatus}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update assignment.');
    }
  };

  const handleConfirmReassign = (
    targetDriver: LorryDriver,
    options?: { allowReassignment?: boolean }
  ) => {
    if (!reassigningAssignment) return;
    const { assignment } = DriverAssignmentService.createAssignment({
      ownerId,
      driverId: targetDriver.id,
      lorryId: lorry.id,
      lorryRegistration: lorry.registrationNumber,
      assignmentType: reassigningAssignment.assignmentType,
      routeId: reassigningAssignment.routeId,
      tripDesignId: reassigningAssignment.tripDesignId,
      tripId: reassigningAssignment.tripId,
      snapshot: reassigningAssignment.snapshot,
      allowReassignment: options?.allowReassignment ?? true,
    });
    showToast(
      `Reassigned ${reassigningAssignment.snapshot.title} to ${targetDriver.name} (${assignment.assignmentId}).`
    );
  };

  const openProfileView = (driverId: string, scrollToWork = false) => {
    setWorkFilter('ALL');
    setProfileDriverId(driverId);
    if (scrollToWork) {
      window.requestAnimationFrame(() => {
        assignedWorkRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  // =========================================================================
  // VIEW B: FULL 2-COLUMN DRIVER PROFILE VIEW (Matching Stitch ZIP 8)
  // =========================================================================
  if (profileDriver) {
    const statusStyle = DRIVER_STATUS_PILL[profileDriver.status];
    const licenceInfo = getLicenceValidityStatus(profileDriver.licenceExpiryDate);

    return (
      <div className="mx-auto w-full max-w-7xl space-y-6 fleetos-home-font text-[#F4F4F5]">
        {/* Top Contextual Profile Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#272A30] bg-[#121316] p-4 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setProfileDriverId(null)}
              aria-label="Back to Drivers"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#272A30] bg-[#17181C] text-[#A1A1AA] transition-colors hover:border-[#FACC15] hover:text-[#F4F4F5]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight text-[#F4F4F5] sm:text-xl">
                Driver Profile
              </h1>
              <p className="truncate font-mono text-xs text-[#A1A1AA]">
                {profileDriver.id} · Assigned to {lorry.registrationNumber}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openEditModal(profileDriver)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#272A30] bg-[#17181C] px-4 py-1.5 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FACC15]"
            >
              <Edit3 className="h-3.5 w-3.5 text-[#FACC15]" />
              Edit Profile
            </button>
            <button
              type="button"
              onClick={() => handleToggleActive(profileDriver)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#272A30] bg-[#17181C] px-4 py-1.5 text-xs font-semibold text-rose-300 transition-colors hover:border-rose-400"
            >
              <UserMinus className="h-3.5 w-3.5" />
              {profileDriver.status === 'Inactive' ? 'Reactivate' : 'Deactivate Driver'}
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {toast && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl border border-[#86EFAC]/30 bg-[#14532D]/70 px-4 py-2.5 text-xs font-semibold text-[#86EFAC]"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{toast}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="rounded-full p-1 hover:bg-black/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* 2-Column Profile Layout (Stitch ZIP 8) */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left Column: Identity, Contact & Licence */}
          <section
            aria-label="Driver Identity and Licence"
            className="space-y-4 rounded-[20px] border border-[#272A30] bg-[#121316] p-5 lg:col-span-4"
          >
            <div className="flex items-center gap-4">
              {profileDriver.photoDataUrl ? (
                <img
                  src={profileDriver.photoDataUrl}
                  alt={profileDriver.name}
                  className="h-16 w-16 shrink-0 rounded-full border-2 border-[#FACC15] object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-[#FACC15] bg-[#16283D] text-lg font-bold text-[#FACC15]">
                  {profileDriver.name
                    .split(' ')
                    .map((p) => p[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </div>
              )}

              <div className="min-w-0 space-y-1">
                <h2 className="truncate text-xl font-bold text-[#F4F4F5]">
                  {profileDriver.name}
                </h2>
                <p className="truncate font-mono text-xs text-[#FACC15]">
                  {profileDriver.id} · {profileDriver.role}
                </p>
                <span
                  className={clsx(
                    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                    statusStyle.pill
                  )}
                >
                  <span className={clsx('h-1.5 w-1.5 rounded-full', statusStyle.dot)} />
                  {profileDriver.status}
                </span>
              </div>
            </div>

            {/* Contact Information */}
            <div className="space-y-2.5 rounded-[14px] border border-[#272A30] bg-[#17181C] p-4 text-xs">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                Contact Information
              </span>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Mobile</span>
                <span className="font-mono text-[#F4F4F5] tabular-nums">
                  {profileDriver.mobile || 'Not provided'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Emergency</span>
                <span className="font-mono text-[#F4F4F5] tabular-nums">
                  {profileDriver.emergencyContact || 'Not provided'}
                </span>
              </div>
              <div className="border-t border-[#272A30] pt-2">
                <span className="block text-[#A1A1AA]">Address</span>
                <p className="mt-0.5 text-[#F4F4F5]">
                  {profileDriver.address || 'Not provided'}
                </p>
              </div>
            </div>

            {/* Licence & Vehicle */}
            <div className="space-y-2.5 rounded-[14px] border border-[#272A30] bg-[#17181C] p-4 text-xs">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                Licence &amp; Vehicle
              </span>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Licence No.</span>
                <span className="font-mono text-[#F4F4F5] tabular-nums">
                  {profileDriver.licenceNumber || 'Not provided'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Licence Expiry</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[#F4F4F5] tabular-nums">
                    {profileDriver.licenceExpiryDate
                      ? formatDateOnly(profileDriver.licenceExpiryDate)
                      : 'Not set'}
                  </span>
                  <span
                    className={clsx(
                      'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                      LICENCE_STATUS_PILL[licenceInfo.status]
                    )}
                  >
                    {licenceInfo.label}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#A1A1AA]">Assigned Lorry</span>
                <span className="font-mono font-semibold text-[#FACC15] tabular-nums">
                  {lorry.registrationNumber}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-[#272A30] pt-2">
                <span className="text-[#A1A1AA]">Isolation Scope</span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#86EFAC]">
                  <Shield className="h-3.5 w-3.5" />
                  {profileDriver.id}
                </span>
              </div>
            </div>
          </section>

          {/* Right Column: Assigned Work + Trip History + Fuel Entries */}
          <div className="space-y-6 lg:col-span-8">
            {/* 1. Assigned Work (All 5 Buckets, Strict driverId Isolation) */}
            <section
              ref={assignedWorkRef}
              aria-labelledby="assigned-work-heading"
              className="space-y-4 rounded-[20px] border border-[#272A30] bg-[#121316] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="assigned-work-heading" className="text-base font-bold text-[#F4F4F5]">
                    Assigned Work ({profileAssignments.length})
                  </h2>
                  <p className="text-xs text-[#A1A1AA]">
                    Strictly filtered to {profileDriver.name} ({profileDriver.id}) on{' '}
                    {lorry.registrationNumber}
                  </p>
                </div>
              </div>

              {/* 5 Status Buckets */}
              <div className="flex flex-wrap items-center gap-1.5">
                {WORK_FILTERS.map((wf) => (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => setWorkFilter(wf.id)}
                    className={clsx(
                      'rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                      workFilter === wf.id
                        ? 'bg-[#FACC15] text-[#0A0B0D]'
                        : 'border border-[#272A30] bg-[#17181C] text-[#A1A1AA] hover:text-[#F4F4F5]'
                    )}
                  >
                    {wf.label}
                  </button>
                ))}
              </div>

              {filteredProfileAssignments.length === 0 ? (
                <div className="rounded-[14px] border border-dashed border-[#272A30] bg-[#17181C]/60 p-7 text-center">
                  <RouteIcon className="mx-auto h-6 w-6 text-[#A1A1AA]" />
                  <p className="mt-2 text-sm font-semibold text-[#F4F4F5]">
                    No assignments in this category
                  </p>
                  <p className="mt-1 text-xs text-[#A1A1AA]">
                    Routes or trip designs sent specifically to {profileDriver.name} appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredProfileAssignments.map((asn) => {
                    const allowedNext = ALLOWED_ASSIGNMENT_TRANSITIONS[asn.assignmentStatus];
                    const isActiveWork =
                      asn.assignmentStatus === 'ASSIGNED' ||
                      asn.assignmentStatus === 'ACCEPTED' ||
                      asn.assignmentStatus === 'IN_PROGRESS';

                    return (
                      <div
                        key={asn.assignmentId}
                        className="space-y-3 rounded-[16px] border border-[#272A30] bg-[#17181C] p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-full border border-[#272A30] bg-[#121316] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#FACC15]">
                                {asn.assignmentId}
                              </span>
                              <span className="rounded-full bg-[#121316] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#A1A1AA]">
                                {asn.assignmentType === 'ROUTE' ? 'Route' : 'Trip Design'}
                              </span>
                              <span className="font-mono text-[11px] text-[#A1A1AA]">
                                {asn.lorryRegistration}
                              </span>
                            </div>
                            <h3 className="text-sm font-bold text-[#F4F4F5]">
                              {asn.snapshot.pickup} → {asn.snapshot.destination}
                            </h3>
                            <p className="text-[11px] text-[#A1A1AA]">
                              Assigned {formatDate(asn.assignedAt)}
                            </p>
                          </div>

                          <span
                            className={clsx(
                              'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                              ASSIGNMENT_STATUS_PILL[asn.assignmentStatus]
                            )}
                          >
                            {asn.assignmentStatus}
                          </span>
                        </div>

                        <div className="space-y-1 text-xs text-[#A1A1AA]">
                          <p className="text-[#F4F4F5]">
                            {asn.snapshot.pickup}
                            {asn.snapshot.intermediateStops.length > 0 &&
                              ` → ${asn.snapshot.intermediateStops.join(' → ')}`}
                            {' → '}
                            {asn.snapshot.destination}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px]">
                            {asn.snapshot.distanceKm !== undefined && asn.snapshot.distanceKm > 0 && (
                              <span className="inline-flex items-center gap-1 text-[#F4F4F5]">
                                <MapPin className="h-3 w-3 text-[#86EFAC]" />
                                {asn.snapshot.distanceKm.toLocaleString('en-IN')} km
                              </span>
                            )}
                            {asn.snapshot.durationSeconds !== undefined &&
                              asn.snapshot.durationSeconds > 0 && (
                                <span className="inline-flex items-center gap-1 text-[#F4F4F5]">
                                  <Clock className="h-3 w-3 text-[#FACC15]" />
                                  Est. {formatDuration(asn.snapshot.durationSeconds)}
                                </span>
                              )}
                          </div>
                        </div>

                        {/* Actions: View Assignment, View Trip Details, Lifecycle, Reassign, Cancel */}
                        <div className="flex flex-wrap items-center gap-2 border-t border-[#272A30] pt-3">
                          <button
                            type="button"
                            onClick={() => setViewingAssignment(asn)}
                            className="inline-flex items-center gap-1 rounded-full border border-[#272A30] bg-[#121316] px-3 py-1 text-xs font-semibold text-[#F4F4F5] hover:border-[#FACC15]"
                          >
                            <Eye className="h-3.5 w-3.5 text-[#FACC15]" />
                            View Assignment
                          </button>

                          {asn.tripId && (
                            <button
                              type="button"
                              onClick={() => navigate('/trips')}
                              className="inline-flex items-center gap-1 rounded-full border border-[#272A30] bg-[#121316] px-3 py-1 text-xs font-semibold text-[#93C5FD] hover:border-[#93C5FD]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              View Trip Details
                            </button>
                          )}

                          {isActiveWork && drivers.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setReassigningAssignment(asn)}
                              className="inline-flex items-center gap-1 rounded-full border border-[#272A30] bg-[#121316] px-3 py-1 text-xs font-semibold text-[#FACC15] hover:border-[#FACC15]"
                            >
                              <RefreshCw className="h-3 w-3" />
                              Reassign
                            </button>
                          )}

                          {allowedNext.includes('ACCEPTED') && (
                            <button
                              type="button"
                              onClick={() => handleUpdateAssignmentStatus(asn, 'ACCEPTED')}
                              className="inline-flex items-center gap-1 rounded-full bg-[#FACC15] px-3 py-1 text-xs font-semibold text-[#0A0B0D] hover:bg-[#FDE047]"
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              Accept
                            </button>
                          )}
                          {allowedNext.includes('IN_PROGRESS') && (
                            <button
                              type="button"
                              onClick={() => handleUpdateAssignmentStatus(asn, 'IN_PROGRESS')}
                              className="inline-flex items-center gap-1 rounded-full bg-[#1E3A5F] px-3 py-1 text-xs font-semibold text-[#93C5FD] hover:bg-blue-800/70"
                            >
                              <Play className="h-3.5 w-3.5" />
                              Start
                            </button>
                          )}
                          {allowedNext.includes('COMPLETED') && (
                            <button
                              type="button"
                              onClick={() => handleUpdateAssignmentStatus(asn, 'COMPLETED')}
                              className="inline-flex items-center gap-1 rounded-full bg-[#14532D] px-3 py-1 text-xs font-semibold text-[#86EFAC] hover:bg-emerald-800/80"
                            >
                              <BadgeCheck className="h-3.5 w-3.5" />
                              Complete
                            </button>
                          )}
                          {allowedNext.includes('CANCELLED') && (
                            <button
                              type="button"
                              onClick={() => handleUpdateAssignmentStatus(asn, 'CANCELLED')}
                              className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-950/40 px-3 py-1 text-xs font-semibold text-rose-300 hover:bg-rose-900/50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 2. Trip History (Real Data Only from TripService) */}
            <section
              aria-labelledby="trip-history-heading"
              className="space-y-4 rounded-[20px] border border-[#272A30] bg-[#121316] p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 id="trip-history-heading" className="text-base font-bold text-[#F4F4F5]">
                  Trip History
                </h2>
                <span className="font-mono text-xs font-semibold text-[#FACC15] tabular-nums">
                  {driverTrips.length} {driverTrips.length === 1 ? 'trip' : 'trips'}
                </span>
              </div>

              {driverTrips.length === 0 ? (
                <p className="rounded-[14px] border border-dashed border-[#272A30] bg-[#17181C]/60 p-5 text-center text-xs text-[#A1A1AA]">
                  No recorded trips matched to {profileDriver.name} on {lorry.registrationNumber}.
                </p>
              ) : (
                <div className="divide-y divide-[#272A30]">
                  {driverTrips.map((trip) => (
                    <div
                      key={trip.id}
                      className="flex flex-col justify-between gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#FACC15]">
                            {trip.id}
                          </span>
                          <span className="text-sm font-semibold text-[#F4F4F5]">
                            {trip.startLocation} → {trip.destination}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#A1A1AA]">
                          {formatDateOnly(trip.startDate)}
                          {trip.completionDate && trip.completionDate !== trip.startDate
                            ? ` – ${formatDateOnly(trip.completionDate)}`
                            : ''}{' '}
                          · {lorry.registrationNumber}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        {trip.distanceKm !== undefined && trip.distanceKm > 0 && (
                          <span className="font-mono text-xs text-[#F4F4F5] tabular-nums">
                            {trip.distanceKm.toLocaleString('en-IN')} km
                          </span>
                        )}
                        <span
                          className={clsx(
                            'rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                            trip.status === 'Completed'
                              ? 'bg-[#14532D] text-[#86EFAC]'
                              : trip.status === 'In Transit'
                                ? 'bg-[#402D00] text-[#FFD98B]'
                                : trip.status === 'Cancelled'
                                  ? 'bg-rose-950/60 text-rose-300'
                                  : 'bg-[#1E3A5F] text-[#93C5FD]'
                          )}
                        >
                          {trip.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 3. Fuel Entries Submitted (Real Data Only from FuelReceiptService) */}
            <section
              aria-labelledby="fuel-entries-heading"
              className="space-y-4 rounded-[20px] border border-[#272A30] bg-[#121316] p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 id="fuel-entries-heading" className="text-base font-bold text-[#F4F4F5]">
                  Fuel Entries Submitted
                </h2>
                <span className="font-mono text-xs font-semibold text-[#FACC15] tabular-nums">
                  {driverFuelReceipts.length}{' '}
                  {driverFuelReceipts.length === 1 ? 'receipt' : 'receipts'}
                </span>
              </div>

              {driverFuelReceipts.length === 0 ? (
                <p className="rounded-[14px] border border-dashed border-[#272A30] bg-[#17181C]/60 p-5 text-center text-xs text-[#A1A1AA]">
                  No fuel receipts linked to {profileDriver.name}&apos;s trips on{' '}
                  {lorry.registrationNumber}.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {driverFuelReceipts.map((rcp) => (
                    <div
                      key={rcp.id}
                      className="space-y-1.5 rounded-[14px] border border-[#272A30] bg-[#17181C] p-4 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-[#F4F4F5] truncate">
                          {rcp.fuelStation || 'Fuel Station'}
                        </span>
                        <span className="shrink-0 font-mono font-bold text-[#FACC15] tabular-nums">
                          {rcp.dieselLitres.toFixed(1)} L
                        </span>
                      </div>
                      <p className="text-[#A1A1AA]">
                        {formatDateOnly(rcp.receiptDate)}
                        {rcp.receiptTime ? ` · ${rcp.receiptTime}` : ''} · Receipt{' '}
                        <span className="font-mono text-[#F4F4F5]">{rcp.receiptNumber}</span>
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="font-mono text-sm font-bold text-[#F4F4F5] tabular-nums">
                          {formatINR(rcp.totalAmount)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {rcp.tripId && (
                            <span className="rounded bg-[#121316] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA]">
                              {rcp.tripId}
                            </span>
                          )}
                          <span
                            className={clsx(
                              'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                              rcp.paymentStatus === 'PAID'
                                ? 'bg-[#14532D] text-[#86EFAC]'
                                : 'bg-[#78350F] text-[#FDE68A]'
                            )}
                          >
                            {rcp.paymentStatus}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="flex items-start gap-2 rounded-xl border border-[#272A30] bg-[#121316] px-3.5 py-2.5 text-[11px] text-[#A1A1AA]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FACC15]" />
              <span>
                Owner-device local demo storage. Cross-device delivery and server-side driver
                authorization require the future FastAPI + PostgreSQL backend.
              </span>
            </div>
          </div>
        </div>

        {/* Assignment Detail Modal */}
        <Modal
          isOpen={!!viewingAssignment}
          onClose={() => setViewingAssignment(null)}
          title={viewingAssignment ? `Assignment ${viewingAssignment.assignmentId}` : 'Assignment'}
          subtitle={viewingAssignment ? viewingAssignment.snapshot.title : ''}
          maxWidth="md"
        >
          {viewingAssignment && (
            <div className="space-y-4 fleetos-home-font text-xs text-[#F4F4F5]">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#272A30] bg-[#17181C] p-3.5">
                <div>
                  <span className="text-[#A1A1AA]">Type</span>
                  <p className="mt-0.5 font-semibold">
                    {viewingAssignment.assignmentType === 'ROUTE' ? 'Route' : 'Trip Design'}
                  </p>
                </div>
                <div>
                  <span className="text-[#A1A1AA]">Status</span>
                  <p className="mt-0.5 font-semibold text-[#FACC15]">
                    {viewingAssignment.assignmentStatus}
                  </p>
                </div>
                <div>
                  <span className="text-[#A1A1AA]">Assigned To</span>
                  <p className="mt-0.5 font-mono">{profileDriver.name} ({profileDriver.id})</p>
                </div>
                <div>
                  <span className="text-[#A1A1AA]">Lorry</span>
                  <p className="mt-0.5 font-mono">{viewingAssignment.lorryRegistration}</p>
                </div>
              </div>

              <div className="space-y-1.5 rounded-xl border border-[#272A30] bg-[#17181C] p-3.5">
                <p className="font-semibold text-[#A1A1AA] uppercase text-[10px]">Route Sequence</p>
                <p className="text-sm font-semibold">
                  {viewingAssignment.snapshot.pickup}
                  {viewingAssignment.snapshot.intermediateStops.length > 0 &&
                    ` → ${viewingAssignment.snapshot.intermediateStops.join(' → ')}`}
                  {' → '}
                  {viewingAssignment.snapshot.destination}
                </p>
                {viewingAssignment.snapshot.distanceKm !== undefined && (
                  <p className="font-mono text-[#FACC15]">
                    {viewingAssignment.snapshot.distanceKm.toLocaleString('en-IN')} km
                    {viewingAssignment.snapshot.durationSeconds
                      ? ` · Est. ${formatDuration(viewingAssignment.snapshot.durationSeconds)}`
                      : ''}
                  </p>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setViewingAssignment(null)}
                  className="rounded-full bg-[#FACC15] px-4 py-2 text-xs font-semibold text-[#0A0B0D]"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </Modal>

        {/* Explicit Reassignment Modal */}
        {reassigningAssignment && (
          <SendToDriverModal
            isOpen={true}
            onClose={() => setReassigningAssignment(null)}
            lorry={lorry}
            assignmentType={reassigningAssignment.assignmentType}
            summary={reassigningAssignment.snapshot}
            supportsReassignment={true}
            onConfirmSend={handleConfirmReassign}
          />
        )}

        {/* Reuse Edit Driver Modal inside Profile View */}
        {renderDriverFormModal()}
      </div>
    );
  }

  // Helper to render Add / Edit Driver Modal (shared between List and Profile views)
  function renderDriverFormModal() {
    return (
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={
          editingDriver
            ? `Edit Driver — ${editingDriver.name}`
            : `Add Driver to ${lorry.registrationNumber}`
        }
        subtitle={`${lorry.model} · No password collected in owner form`}
        maxWidth="lg"
      >
        <form onSubmit={handleSaveDriver} className="space-y-4 fleetos-home-font text-[#F4F4F5]">
          {formError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{formError}</span>
            </div>
          )}

          {/* Profile Photo Upload & Preview */}
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#272A30] bg-[#17181C] p-3.5">
            {formPhotoDataUrl ? (
              <img
                src={formPhotoDataUrl}
                alt="Driver preview"
                className="h-14 w-14 rounded-full border-2 border-[#FACC15] object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#272A30] bg-[#121316] text-[#A1A1AA]">
                <Camera className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#F4F4F5]">Profile Photo (Optional)</p>
              <p className="text-[11px] text-[#A1A1AA]">
                Automatically resized for local thumbnail storage.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="rounded-full border border-[#272A30] bg-[#121316] px-3 py-1 text-xs font-semibold text-[#F4F4F5] hover:border-[#FACC15]"
                >
                  {formPhotoDataUrl ? 'Change Photo' : 'Upload Photo'}
                </button>
                {formPhotoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setFormPhotoDataUrl(undefined)}
                    className="text-xs font-semibold text-rose-300 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#F4F4F5]">Full Name *</span>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Mahesh Kulkarni"
                className="w-full rounded-xl border border-[#272A30] bg-[#17181C] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#A1A1AA] focus:border-[#FACC15] focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#F4F4F5]">Mobile Number *</span>
              <input
                type="tel"
                required
                value={formMobile}
                onChange={(e) => setFormMobile(e.target.value)}
                placeholder="e.g. 98480 11223"
                className="w-full rounded-xl border border-[#272A30] bg-[#17181C] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#A1A1AA] focus:border-[#FACC15] focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#F4F4F5]">Driving Licence Number</span>
              <input
                type="text"
                value={formLicence}
                onChange={(e) => setFormLicence(e.target.value)}
                placeholder="e.g. TS08 20190048921"
                className="w-full rounded-xl border border-[#272A30] bg-[#17181C] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#A1A1AA] focus:border-[#FACC15] focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#F4F4F5]">Licence Expiry Date</span>
              <input
                type="date"
                value={formExpiry}
                onChange={(e) => setFormExpiry(e.target.value)}
                className="w-full rounded-xl border border-[#272A30] bg-[#17181C] px-3 py-2 text-sm text-[#F4F4F5] focus:border-[#FACC15] focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#F4F4F5]">Emergency Contact Number</span>
              <input
                type="tel"
                value={formEmergency}
                onChange={(e) => setFormEmergency(e.target.value)}
                placeholder="e.g. 97654 11220"
                className="w-full rounded-xl border border-[#272A30] bg-[#17181C] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#A1A1AA] focus:border-[#FACC15] focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#F4F4F5]">Assigned Lorry</span>
              <input
                type="text"
                readOnly
                value={`${lorry.registrationNumber} (${lorry.model})`}
                className="w-full cursor-not-allowed rounded-xl border border-[#272A30] bg-[#121316] px-3 py-2 font-mono text-xs text-[#FACC15]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#F4F4F5]">Driver Role</span>
              <select
                value={formRole}
                onChange={(e) => setFormRole(e.target.value as DriverRole)}
                className="w-full rounded-xl border border-[#272A30] bg-[#17181C] px-3 py-2 text-sm text-[#F4F4F5] focus:border-[#FACC15] focus:outline-none"
              >
                <option value="Primary Driver">Primary Driver</option>
                <option value="Secondary Driver">Secondary Driver</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold text-[#F4F4F5]">Availability</span>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as DriverAvailabilityStatus)}
                className="w-full rounded-xl border border-[#272A30] bg-[#17181C] px-3 py-2 text-sm text-[#F4F4F5] focus:border-[#FACC15] focus:outline-none"
              >
                <option value="Available">Available</option>
                <option value="On Trip">On Trip</option>
                <option value="Inactive">Inactive</option>
              </select>
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-semibold text-[#F4F4F5]">Address</span>
              <input
                type="text"
                value={formAddress}
                onChange={(e) => setFormAddress(e.target.value)}
                placeholder="Optional residential or transport nagar address"
                className="w-full rounded-xl border border-[#272A30] bg-[#17181C] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#A1A1AA] focus:border-[#FACC15] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-[#272A30] pt-4">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="min-h-[40px] rounded-full border border-[#272A30] bg-[#17181C] px-4 py-2 text-xs font-semibold text-[#F4F4F5] hover:border-[#FACC15]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-full bg-[#FACC15] px-5 py-2 text-xs font-semibold text-[#0A0B0D] hover:bg-[#FDE047]"
            >
              {editingDriver ? 'Save Changes' : 'Save Driver'}
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  // =========================================================================
  // VIEW A: DRIVER LIST SCREEN
  // =========================================================================
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 fleetos-home-font text-[#F4F4F5]">
      {/* Header Strip */}
      <div className="flex flex-col gap-4 rounded-[20px] border border-[#272A30] bg-[#121316] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FACC15] text-[#0A0B0D]">
            <Users className="h-5 w-5 stroke-[2.2]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-[#F4F4F5] sm:text-[22px]">
                Drivers
              </h1>
              <span className="inline-flex items-center rounded-full border border-[#272A30] bg-[#17181C] px-2.5 py-0.5 font-mono text-xs font-bold text-[#FACC15] tabular-nums">
                {lorry.registrationNumber}
              </span>
            </div>
            <p className="mt-0.5 text-[13px] text-[#A1A1AA]">
              Manage drivers assigned to this lorry · {lorry.model}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-full bg-[#FACC15] px-5 py-2.5 text-sm font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047] sm:w-auto"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          Add Driver
        </button>
      </div>

      {/* Feedback Banner */}
      {toast && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[#86EFAC]/30 bg-[#14532D]/70 px-4 py-2.5 text-xs font-semibold text-[#86EFAC]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="rounded-full p-1 hover:bg-black/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 4 Summary KPI Cards */}
      <section aria-label="Driver Readiness Summary" className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 lg:gap-5">
        <div className="rounded-[18px] border border-[#272A30] bg-gradient-to-br from-[#16283D] to-[#17181C] p-4 sm:p-5">
          <span className="text-xs font-semibold text-[#A1A1AA]">Total Drivers</span>
          <p className="mt-2 font-mono text-3xl font-bold text-[#F4F4F5] tabular-nums">
            {kpis.total}
          </p>
        </div>
        <div className="rounded-[18px] border border-[#272A30] bg-gradient-to-br from-[#16283D] to-[#17181C] p-4 sm:p-5">
          <span className="text-xs font-semibold text-[#A1A1AA]">Active Drivers</span>
          <p className="mt-2 font-mono text-3xl font-bold text-[#F4F4F5] tabular-nums">
            {kpis.active}
          </p>
        </div>
        <div className="rounded-[18px] border border-[#272A30] bg-gradient-to-br from-[#16283D] to-[#17181C] p-4 sm:p-5">
          <span className="text-xs font-semibold text-[#A1A1AA]">Available</span>
          <p className="mt-2 font-mono text-3xl font-bold text-[#86EFAC] tabular-nums">
            {kpis.available}
          </p>
        </div>
        <div className="rounded-[18px] border border-[#272A30] bg-gradient-to-br from-[#16283D] to-[#17181C] p-4 sm:p-5">
          <span className="text-xs font-semibold text-[#A1A1AA]">On Trip</span>
          <p className="mt-2 font-mono text-3xl font-bold text-[#FACC15] tabular-nums">
            {kpis.onTrip}
          </p>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter drivers">
          {DRIVER_FILTERS.map((opt) => {
            const active = statusFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={clsx(
                  'rounded-full px-4 py-1.5 text-xs font-semibold transition-colors',
                  active
                    ? 'bg-[#FACC15] text-[#0A0B0D]'
                    : 'border border-[#272A30] bg-[#17181C] text-[#A1A1AA] hover:text-[#F4F4F5]'
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <label className="relative flex w-full items-center sm:w-72">
          <span className="sr-only">Search drivers</span>
          <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#A1A1AA]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, ID, or mobile..."
            className="search-pill-glow w-full rounded-full border border-[#272A30] bg-[#121316] py-2 pl-10 pr-8 text-sm text-[#F4F4F5] placeholder:text-[#A1A1AA] focus:border-[#FACC15] focus:outline-none focus:ring-1 focus:ring-[#FACC15]"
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
      </section>

      {/* Drivers Card Grid or Empty State */}
      {filteredDrivers.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-[20px] border border-dashed border-[#272A30] bg-[#121316] px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#17181C] text-[#FACC15]">
            <Users className="h-6 w-6" />
          </span>
          <div className="max-w-md space-y-1">
            <h2 className="text-[17px] font-bold text-[#F4F4F5]">
              {drivers.length === 0
                ? `No drivers registered for ${lorry.registrationNumber}`
                : 'No drivers match your filters'}
            </h2>
            <p className="text-sm text-[#A1A1AA]">
              {drivers.length === 0
                ? 'Add a primary or secondary driver to assign routes and trip designs specifically to that driver.'
                : 'Try clearing your search query or switching the availability filter.'}
            </p>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#FACC15] px-5 py-2 text-sm font-semibold text-[#0A0B0D] hover:bg-[#FDE047]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            Add Driver
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filteredDrivers.map((driver) => {
            const statusStyle = DRIVER_STATUS_PILL[driver.status];
            const licenceInfo = getLicenceValidityStatus(driver.licenceExpiryDate);
            const driverAssignments = DriverAssignmentService.getAssignmentsForDriver({
              driverId: driver.id,
              lorryId: lorry.id,
              ownerId,
            });

            return (
              <article
                key={driver.id}
                className="flex h-full flex-col justify-between gap-4 rounded-[20px] border border-[#272A30] bg-[#121316] p-5 transition-colors hover:border-[#FACC15]"
              >
                <div className="space-y-4">
                  {/* Identity Header */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      {driver.photoDataUrl ? (
                        <img
                          src={driver.photoDataUrl}
                          alt={driver.name}
                          className="h-12 w-12 shrink-0 rounded-full border border-[#272A30] object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#272A30] bg-[#16283D] text-sm font-bold text-[#FACC15]">
                          {driver.name
                            .split(' ')
                            .map((p) => p[0])
                            .slice(0, 2)
                            .join('')
                            .toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="truncate text-[16px] font-bold text-[#F4F4F5]">
                          {driver.name}
                        </h3>
                        <p className="truncate font-mono text-xs text-[#FACC15]">
                          {driver.id} · {driver.role}
                        </p>
                      </div>
                    </div>

                    <span
                      className={clsx(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
                        statusStyle.pill
                      )}
                    >
                      <span className={clsx('h-1.5 w-1.5 rounded-full', statusStyle.dot)} />
                      {driver.status}
                    </span>
                  </div>

                  {/* Details Block */}
                  <div className="space-y-2 rounded-[14px] border border-[#272A30] bg-[#17181C] p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#A1A1AA]">Mobile</span>
                      <span className="font-mono text-[#F4F4F5] tabular-nums">
                        {driver.mobile || 'Not provided'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#A1A1AA]">Licence</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[#F4F4F5] tabular-nums">
                          {maskLicence(driver.licenceNumber)}
                        </span>
                        <span
                          className={clsx(
                            'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                            LICENCE_STATUS_PILL[licenceInfo.status]
                          )}
                        >
                          {licenceInfo.label}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#A1A1AA]">Assigned Lorry</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[#FACC15] tabular-nums">
                        <Truck className="h-3 w-3" />
                        {lorry.registrationNumber}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="space-y-2.5 border-t border-[#272A30] pt-3.5">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openProfileView(driver.id, false)}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-[#272A30] bg-[#17181C] px-3 py-1.5 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FACC15]"
                    >
                      <Eye className="h-3.5 w-3.5 text-[#FACC15]" />
                      View Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => openProfileView(driver.id, true)}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full bg-[#FACC15] px-3 py-1.5 text-xs font-semibold text-[#0A0B0D] transition-colors hover:bg-[#FDE047]"
                    >
                      <Briefcase className="h-3.5 w-3.5" />
                      Assigned ({driverAssignments.length})
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 px-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(driver)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A1A1AA] transition-colors hover:text-[#FACC15]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(driver)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A1A1AA] transition-colors hover:text-[#EF4444]"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      {driver.status === 'Inactive' ? 'Reactivate' : 'Deactivate'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Honest Demo Architecture Footer */}
      <p className="text-center text-xs text-[#A1A1AA]">
        Owner-device local demo storage (<code className="font-mono">fleetos_drivers_v1</code> &amp;{' '}
        <code className="font-mono">fleetos_driver_assignments_v1</code>). Not cross-device push delivery.
      </p>

      {renderDriverFormModal()}
    </div>
  );
};
