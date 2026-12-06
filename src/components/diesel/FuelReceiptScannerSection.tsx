import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileImage,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  ScanLine,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Modal } from '../common/Modal';
import { Lorry } from '../../types/lorry';
import {
  OcrExtractedReceipt,
  ReceiptPaymentMethod,
  ReceiptPaymentStatus,
} from '../../types/fuelReceipt';
import { FuelReceiptService } from '../../services/fuelReceiptService';
import { TripService } from '../../services/tripService';
import { runReceiptOcr } from '../../utils/receiptOcrParser';
import { formatDateOnly, formatINR } from '../../utils/formatters';

interface FuelReceiptScannerSectionProps {
  lorry: Lorry;
  onSaved: (targetLorryId: string) => void;
}

const PAYMENT_METHODS: ReceiptPaymentMethod[] = [
  'Cash',
  'UPI',
  'Card',
  'Bank Transfer',
  'Other',
];

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const todayIso = () => new Date().toISOString().slice(0, 10);

type FieldOcrState = 'extracted' | 'missing' | 'verify';

function getFieldBadge(state: FieldOcrState): { label: string; className: string } {
  if (state === 'extracted') {
    return { label: 'Extracted', className: 'text-[#86EFAC]' };
  }
  if (state === 'missing') {
    return { label: 'Not found', className: 'text-[#FDE68A]' };
  }
  return { label: 'Verify', className: 'text-[#C8C5CA]' };
}

export const FuelReceiptScannerSection: React.FC<FuelReceiptScannerSectionProps> = ({
  lorry,
  onSaved,
}) => {
  const [tick, setTick] = useState(0);

  // Image capture / upload / zoom state
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageFileName, setImageFileName] = useState<string>('');
  const [zoomScale, setZoomScale] = useState<number>(100);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement>(null);

  // OCR state
  const [isScanning, setIsScanning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatusText, setOcrStatusText] = useState('');
  const [ocrResult, setOcrResult] = useState<OcrExtractedReceipt | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [plateMismatchWarning, setPlateMismatchWarning] = useState<string | null>(null);

  // Editable receipt fields (strictly scoped to `lorry.id` — never cross-lorry)
  const [selectedTripId, setSelectedTripId] = useState<string>('');
  const [fuelStation, setFuelStation] = useState('');
  const [stationLocation, setStationLocation] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [receiptDate, setReceiptDate] = useState(todayIso());
  const [receiptTime, setReceiptTime] = useState('');
  const [dieselLitres, setDieselLitres] = useState('');
  const [pricePerLitre, setPricePerLitre] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [odometerReadingKm, setOdometerReadingKm] = useState(
    lorry.odometerReadingKm ? String(lorry.odometerReadingKm) : ''
  );
  const [notes, setNotes] = useState('');
  const [gstDetails, setGstDetails] = useState('');

  // Payment confirmation modal state (user must explicitly choose PAID or UNPAID)
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [pendingPaidChoice, setPendingPaidChoice] = useState(false);
  const [paymentDate, setPaymentDate] = useState(todayIso());
  const [paymentMethod, setPaymentMethod] = useState<ReceiptPaymentMethod>('UPI');
  const [modalError, setModalError] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const u1 = FuelReceiptService.subscribe(() => setTick((t) => t + 1));
    const u2 = TripService.subscribe(() => setTick((t) => t + 1));
    return () => {
      u1();
      u2();
    };
  }, []);

  // Strictly lorry-scoped trips and saved fuel receipt history
  const lorryTrips = useMemo(
    () => TripService.getByLorryId(lorry.id),
    [lorry.id, tick]
  );

  const tripById = useMemo(() => {
    const map = new Map(lorryTrips.map((t) => [t.id, t]));
    return map;
  }, [lorryTrips]);

  const selectedTrip = selectedTripId ? tripById.get(selectedTripId) ?? null : null;

  const recentReceipts = useMemo(
    () => FuelReceiptService.getByLorryId(lorry.id),
    [lorry.id, tick]
  );

  // Stop camera stream on unmount
  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  // Attach stream when video element mounts
  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => undefined);
    }
  }, [cameraActive]);

  const handleOpenCamera = async () => {
    setCameraError(null);
    setOcrError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      mobileCameraInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      setCameraError(
        'Camera permission denied or unavailable in this browser. Using device photo picker or Upload Receipt instead.'
      );
      mobileCameraInputRef.current?.click();
    }
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCamera();
    setImageDataUrl(dataUrl);
    setImageFileName(`camera-receipt-${Date.now()}.jpg`);
    setZoomScale(100);
    setOcrResult(null);
    setOcrError(null);
    setPlateMismatchWarning(null);
    setFeedback('Captured receipt photo. Click Scan Receipt to run OCR extraction.');
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setCameraError('Please select a valid image file (JPG, PNG, or WEBP).');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setCameraError('Image file is too large. Maximum allowed size is 10 MB.');
      return;
    }

    stopCamera();
    setCameraError(null);
    setOcrError(null);
    setOcrResult(null);
    setPlateMismatchWarning(null);

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
        setImageFileName(file.name);
        setZoomScale(100);
        setFeedback(`Loaded "${file.name}". Click Scan Receipt to extract details via OCR.`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunOcr = async () => {
    if (!imageDataUrl) {
      setOcrError('Upload or capture a receipt image first before scanning.');
      return;
    }
    setIsScanning(true);
    setOcrProgress(0);
    setOcrStatusText('Initializing Tesseract OCR engine...');
    setOcrError(null);
    setFormError(null);
    setPlateMismatchWarning(null);

    try {
      const extracted = await runReceiptOcr(imageDataUrl, (pct, status) => {
        setOcrProgress(pct);
        setOcrStatusText(status);
      });

      setOcrResult(extracted);
      setFuelStation(extracted.fuelStation);
      setReceiptNumber(extracted.receiptNumber);
      setReceiptDate(extracted.receiptDate || todayIso());
      setReceiptTime(extracted.receiptTime);
      setDieselLitres(extracted.dieselLitres);
      setPricePerLitre(extracted.pricePerLitre);
      // Preserve OCR-extracted totalAmount verbatim (never overwrite silently)
      setTotalAmount(extracted.totalAmount);
      setGstDetails(extracted.gstDetails);

      // Informational check ONLY — never switch away from the selected lorry
      if (extracted.lorryRegistration) {
        const extractedNorm = extracted.lorryRegistration.replace(/\s+/g, '').toUpperCase();
        const currentNorm = lorry.registrationNumber.replace(/\s+/g, '').toUpperCase();
        if (extractedNorm !== currentNorm) {
          setPlateMismatchWarning(
            `OCR read plate "${extracted.lorryRegistration}", while this scanner is scoped to ${lorry.registrationNumber}. Please verify you are logging this receipt under the correct lorry.`
          );
        }
      }

      // Informational payment method hint only — never auto-marks PAID
      if (
        extracted.detectedPaymentHint &&
        PAYMENT_METHODS.includes(extracted.detectedPaymentHint as ReceiptPaymentMethod)
      ) {
        setPaymentMethod(extracted.detectedPaymentHint as ReceiptPaymentMethod);
      }

      setFeedback(
        `OCR extraction complete (${extracted.confidence}% confidence). Verify values against the receipt and click Save Fuel Record.`
      );
    } catch (err) {
      setOcrError(
        err instanceof Error
          ? err.message
          : 'OCR extraction failed. You can still enter the receipt details manually below.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleResetForm = () => {
    stopCamera();
    setImageDataUrl(null);
    setImageFileName('');
    setZoomScale(100);
    setCameraError(null);
    setOcrResult(null);
    setOcrError(null);
    setShowRawOcr(false);
    setPlateMismatchWarning(null);
    setSelectedTripId('');
    setFuelStation('');
    setStationLocation('');
    setReceiptNumber('');
    setReceiptDate(todayIso());
    setReceiptTime('');
    setDieselLitres('');
    setPricePerLitre('');
    setTotalAmount('');
    setOdometerReadingKm(lorry.odometerReadingKm ? String(lorry.odometerReadingKm) : '');
    setNotes('');
    setGstDetails('');
    setFormError(null);
    setFeedback(null);
    setIsPaymentModalOpen(false);
    setPendingPaidChoice(false);
    setModalError(null);
  };

  // Computed litres × price (used for discrepancy check; NEVER overwrites OCR total silently)
  const computedTotal = useMemo(() => {
    const l = parseFloat(dieselLitres);
    const p = parseFloat(pricePerLitre);
    if (Number.isFinite(l) && l > 0 && Number.isFinite(p) && p > 0) {
      return Math.round(l * p * 100) / 100;
    }
    return null;
  }, [dieselLitres, pricePerLitre]);

  const parsedTotal = parseFloat(totalAmount);
  const totalDiscrepancy = useMemo(() => {
    if (computedTotal === null || !Number.isFinite(parsedTotal) || parsedTotal <= 0) {
      return null;
    }
    const diff = Math.abs(parsedTotal - computedTotal);
    if (diff > 0.5) {
      return {
        enteredTotal: parsedTotal,
        computedTotal,
        diff: Math.round(diff * 100) / 100,
      };
    }
    return null;
  }, [computedTotal, parsedTotal]);

  const fieldStatus = (ocrVal: string | undefined, currentVal: string): FieldOcrState => {
    if (!ocrResult) return 'verify';
    if (ocrVal && ocrVal.trim().length > 0) return 'extracted';
    if (!currentVal.trim()) return 'missing';
    return 'verify';
  };

  // Validate required fields before opening Paid / Unpaid Confirmation Modal
  const handleOpenSaveConfirmation = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setModalError(null);

    const litres = parseFloat(dieselLitres);
    const price = parseFloat(pricePerLitre);
    const total = parseFloat(totalAmount);

    if (!fuelStation.trim()) {
      setFormError('Fuel station name is required.');
      return;
    }
    if (!receiptNumber.trim()) {
      setFormError('Receipt / invoice number is required.');
      return;
    }
    if (!receiptDate) {
      setFormError('Transaction date is required.');
      return;
    }
    if (!Number.isFinite(litres) || litres <= 0) {
      setFormError('Enter a valid diesel quantity in litres greater than zero.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setFormError('Enter a valid diesel price per litre greater than zero.');
      return;
    }
    if (!Number.isFinite(total) || total <= 0) {
      setFormError('Enter a valid total fuel amount greater than zero.');
      return;
    }
    const odoVal = odometerReadingKm.trim() ? Number(odometerReadingKm) : undefined;
    if (odoVal !== undefined && (!Number.isFinite(odoVal) || odoVal < 0)) {
      setFormError('Odometer reading must be a valid non-negative number.');
      return;
    }

    setPendingPaidChoice(false);
    setIsPaymentModalOpen(true);
  };

  const handleFinalizeSave = (status: ReceiptPaymentStatus) => {
    setModalError(null);
    const litres = parseFloat(dieselLitres);
    const price = parseFloat(pricePerLitre);
    const total = parseFloat(totalAmount);
    const odoVal = odometerReadingKm.trim() ? Number(odometerReadingKm) : undefined;

    if (status === 'PAID' && (!paymentDate || !paymentMethod)) {
      setModalError('Please provide both Payment Date and Payment Method for a PAID receipt.');
      return;
    }

    try {
      FuelReceiptService.addReceipt({
        lorryId: lorry.id,
        lorryRegistration: lorry.registrationNumber,
        tripId: selectedTripId || undefined,
        fuelStation: fuelStation.trim(),
        stationLocation: stationLocation.trim() || undefined,
        receiptNumber: receiptNumber.trim(),
        receiptDate,
        receiptTime: receiptTime || undefined,
        dieselLitres: Math.round(litres * 100) / 100,
        pricePerLitre: Math.round(price * 100) / 100,
        totalAmount: Math.round(total * 100) / 100,
        odometerReadingKm: odoVal,
        notes: notes.trim() || undefined,
        gstDetails: gstDetails.trim() || undefined,
        paymentStatus: status,
        paymentDate: status === 'PAID' ? paymentDate : undefined,
        paymentMethod: status === 'PAID' ? paymentMethod : undefined,
        imageDataUrl: imageDataUrl ?? undefined,
        imageFileName: imageFileName || undefined,
        ocrExtracted: !!ocrResult,
      });

      setIsPaymentModalOpen(false);
      onSaved(lorry.id);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to save fuel receipt.');
    }
  };

  const inputCls =
    'min-h-[42px] w-full rounded-[10px] border border-[#353438] bg-[#1B1B1E] px-3 py-2 text-sm text-[#E4E1E6] placeholder:text-[#9C8F78] focus:border-[#F5B800] focus:outline-none focus:ring-1 focus:ring-[#F5B800]';

  const stationBadge = getFieldBadge(fieldStatus(ocrResult?.fuelStation, fuelStation));
  const receiptNoBadge = getFieldBadge(fieldStatus(ocrResult?.receiptNumber, receiptNumber));
  const dateBadge = getFieldBadge(fieldStatus(ocrResult?.receiptDate, receiptDate));
  const timeBadge = getFieldBadge(fieldStatus(ocrResult?.receiptTime, receiptTime));
  const litresBadge = getFieldBadge(fieldStatus(ocrResult?.dieselLitres, dieselLitres));
  const rateBadge = getFieldBadge(fieldStatus(ocrResult?.pricePerLitre, pricePerLitre));
  const totalBadge = getFieldBadge(fieldStatus(ocrResult?.totalAmount, totalAmount));
  const gstBadge = getFieldBadge(fieldStatus(ocrResult?.gstDetails, gstDetails));

  return (
    <div className="fleetos-calc-body mx-auto w-full max-w-7xl space-y-5 rounded-[16px] bg-[#0E0E11] p-4 text-[#E4E1E6] sm:p-6">
      {/* Hidden File Inputs */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFileSelected}
      />
      <input
        ref={mobileCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileSelected}
      />

      {/* Contextual Header Strip */}
      <div className="flex flex-col justify-between gap-3 rounded-[16px] border border-[#353438] bg-[#131316] p-4 sm:flex-row sm:items-center sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#F5B800] text-[#1B1B1E]">
            <ScanLine className="h-5 w-5 stroke-[2.2]" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#C8C5CA]">
              Diesel Management / Fuel Receipt Scanner
            </p>
            <h2 className="fleetos-calc-headline truncate text-[20px] font-semibold leading-7 tracking-[-0.25px] text-[#E4E1E6]">
              Fuel Receipt Scanner
            </h2>
          </div>
        </div>

        {/* Selected Lorry Context Pill */}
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

      {/* Compact Top Upload & Scan Strip (Stitch Design) */}
      <section
        aria-label="Upload and Scan Receipt"
        className="flex flex-col justify-between gap-3 rounded-[16px] border border-[#353438] bg-[#131316] px-4 py-3.5 sm:flex-row sm:items-center sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Upload className="h-5 w-5 shrink-0 text-[#F5B800]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#E4E1E6]">
              Upload or capture complete receipt image (JPG, PNG, WEBP · max 10 MB)
            </p>
            <p className="truncate text-xs text-[#C8C5CA]">
              Full receipt is scanned locally using Tesseract.js OCR for verification
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isScanning}
            onClick={handleOpenCamera}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-[#353438] bg-[#1B1B1E] px-3.5 text-xs font-semibold text-[#E4E1E6] transition-colors hover:border-[#F5B800] disabled:opacity-50"
          >
            <Camera className="h-4 w-4 text-[#F5B800]" />
            Camera
          </button>

          <button
            type="button"
            disabled={isScanning}
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-[#353438] bg-[#1B1B1E] px-3.5 text-xs font-semibold text-[#E4E1E6] transition-colors hover:border-[#F5B800] disabled:opacity-50"
          >
            <Upload className="h-4 w-4 text-[#F5B800]" />
            Upload Receipt
          </button>

          <button
            type="button"
            disabled={isScanning || !imageDataUrl}
            onClick={handleRunOcr}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-[#F5B800] px-4 text-xs font-semibold text-[#1B1B1E] transition-colors hover:bg-[#FFDF9F] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isScanning ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Scanning ({ocrProgress}%)
              </>
            ) : (
              <>
                <ScanLine className="h-4 w-4" />
                Scan Receipt
              </>
            )}
          </button>
        </div>
      </section>

      {/* Live Camera Stream View (when active) */}
      {cameraActive && (
        <section className="space-y-3 rounded-[16px] border border-[#353438] bg-[#131316] p-4">
          <div className="relative overflow-hidden rounded-[12px] border border-[#353438] bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className="max-h-96 w-full object-contain"
            />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={handleCapturePhoto}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#F5B800] px-4 py-2 text-sm font-semibold text-[#1B1B1E] hover:bg-[#FFDF9F]"
            >
              <Camera className="h-4 w-4" />
              Capture Receipt
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] border border-[#353438] bg-[#1B1B1E] px-4 py-2 text-sm font-semibold text-[#E4E1E6] hover:border-[#F5B800]"
            >
              <X className="h-4 w-4" />
              Cancel Camera
            </button>
          </div>
        </section>
      )}

      {/* OCR Progress Bar */}
      {isScanning && (
        <div className="space-y-2 rounded-[12px] border border-[#F5B800]/40 bg-[#131316] p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-[#E4E1E6]">
            <span className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#F5B800]" />
              {ocrStatusText || 'Scanning receipt via Tesseract.js...'}
            </span>
            <span className="fleetos-calc-mono text-[#F5B800] tabular-nums">{ocrProgress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#1B1B1E]">
            <div
              className="h-2 rounded-full bg-[#F5B800] transition-all duration-150"
              style={{ width: `${ocrProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Status / Error Banners */}
      {cameraError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[12px] border border-[#FDE68A]/30 bg-[#78350F]/40 px-4 py-3 text-xs text-[#FDE68A]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{cameraError}</span>
        </div>
      )}

      {ocrError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[12px] border border-rose-500/30 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{ocrError}</span>
        </div>
      )}

      {plateMismatchWarning && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[12px] border border-[#FDE68A]/40 bg-[#78350F]/40 px-4 py-3 text-xs text-[#FDE68A]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F5B800]" />
          <span>{plateMismatchWarning}</span>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-[12px] border border-[#86EFAC]/30 bg-[#14532D]/70 px-4 py-2.5 text-xs font-medium text-[#86EFAC]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span className="truncate">{feedback}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setFeedback(null)}
            className="rounded-full p-1 hover:bg-black/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Two-Column Workspace: Left Preview + Trip (4 cols) | Right Extracted Details (8 cols) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (4 cols): Original Receipt Preview + Assign to Trip */}
        <section aria-label="Original Receipt and Trip" className="flex flex-col gap-4 lg:col-span-4">
          {/* Original Receipt Card */}
          <div className="flex flex-col gap-3 rounded-[16px] border border-[#353438] bg-[#131316] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="fleetos-calc-headline text-base font-semibold text-[#E4E1E6]">
                Original Receipt
              </h3>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={!imageDataUrl || zoomScale <= 80}
                  onClick={() => setZoomScale((z) => Math.max(80, z - 20))}
                  aria-label="Zoom out receipt"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#353438] bg-[#1B1B1E] text-[#C8C5CA] transition-colors hover:border-[#F5B800] hover:text-[#E4E1E6] disabled:opacity-40"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={!imageDataUrl || zoomScale >= 160}
                  onClick={() => setZoomScale((z) => Math.min(160, z + 20))}
                  aria-label="Zoom in receipt"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#353438] bg-[#1B1B1E] text-[#C8C5CA] transition-colors hover:border-[#F5B800] hover:text-[#E4E1E6] disabled:opacity-40"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              </div>
            </div>

            {imageDataUrl ? (
              <>
                <div className="flex max-h-[280px] items-center justify-center overflow-auto rounded-[12px] border border-[#353438] bg-[#1B1B1E] p-2">
                  <img
                    src={imageDataUrl}
                    alt="Original uploaded fuel receipt"
                    style={{ transform: `scale(${zoomScale / 100})`, transformOrigin: 'center center' }}
                    className="max-h-[250px] rounded object-contain transition-transform duration-150"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="fleetos-calc-mono truncate text-[#C8C5CA]">
                    {imageFileName || 'Captured receipt'}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="fleetos-calc-mono font-semibold text-[#F5B800] tabular-nums">
                      {zoomScale}%
                    </span>
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => {
                        setImageDataUrl(null);
                        setImageFileName('');
                        setZoomScale(100);
                        setOcrResult(null);
                        setPlateMismatchWarning(null);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-300 hover:underline disabled:opacity-50"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Replace
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 rounded-[12px] border border-dashed border-[#353438] bg-[#1B1B1E]/60 px-4 py-10 text-center">
                <FileImage className="h-8 w-8 text-[#9C8F78]" />
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-[#E4E1E6]">No receipt uploaded yet</p>
                  <p className="text-[11px] text-[#C8C5CA]">
                    Upload or capture a receipt photo above, or enter details manually on the right.
                  </p>
                </div>
              </div>
            )}

            {/* OCR Extraction Summary & Raw Text Toggle */}
            {ocrResult && (
              <div className="space-y-2 rounded-[10px] border border-[#353438] bg-[#1B1B1E] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#E4E1E6]">OCR Extraction Summary</span>
                  <span className="fleetos-calc-mono rounded-full bg-[#402D00] px-2 py-0.5 text-[11px] font-bold text-[#FFDF9F] tabular-nums">
                    {ocrResult.confidence}% conf.
                  </span>
                </div>
                {ocrResult.missingFields.length > 0 && (
                  <p className="rounded border border-[#FDE68A]/30 bg-[#78350F]/40 p-2 text-[11px] text-[#FDE68A]">
                    <strong>Not found in receipt:</strong> {ocrResult.missingFields.join(', ')}.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setShowRawOcr((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C8C5CA] hover:text-[#F5B800]"
                >
                  {showRawOcr ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  {showRawOcr ? 'Hide raw OCR text' : 'View raw OCR text'}
                </button>
                {showRawOcr && (
                  <pre className="fleetos-calc-mono max-h-40 overflow-auto whitespace-pre-wrap rounded border border-[#353438] bg-[#0E0E11] p-2 text-[10px] text-[#C8C5CA]">
                    {ocrResult.rawText}
                  </pre>
                )}
              </div>
            )}
          </div>

          {/* Assign to Trip Card (Real Trips from TripService) */}
          <div className="flex flex-col gap-3 rounded-[16px] border border-[#353438] bg-[#131316] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="fleetos-calc-headline text-base font-semibold text-[#E4E1E6]">
                Assign to Trip
              </h3>
              <span className="fleetos-calc-mono text-xs font-bold text-[#F5B800] tabular-nums">
                {lorry.registrationNumber}
              </span>
            </div>

            <label className="flex flex-col gap-1">
              <span className="sr-only">Select Trip for {lorry.registrationNumber}</span>
              <select
                value={selectedTripId}
                onChange={(e) => setSelectedTripId(e.target.value)}
                className={inputCls}
              >
                <option value="">Unassigned Fuel Purchase</option>
                {lorryTrips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.id} · {t.startLocation} → {t.destination} ({formatDateOnly(t.startDate)})
                  </option>
                ))}
              </select>
            </label>

            {selectedTrip ? (
              <div className="space-y-1.5 rounded-[10px] border border-[#353438] bg-[#1B1B1E] px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#86EFAC]" aria-hidden="true" />
                  <span className="truncate text-xs font-semibold text-[#E4E1E6]">
                    {selectedTrip.startLocation} → {selectedTrip.destination}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#C8C5CA]">
                  <span className="fleetos-calc-mono text-[#F5B800]">{selectedTrip.id}</span>
                  <span>
                    {formatDateOnly(selectedTrip.startDate)}
                    {selectedTrip.completionDate &&
                    selectedTrip.completionDate !== selectedTrip.startDate
                      ? ` – ${formatDateOnly(selectedTrip.completionDate)}`
                      : ''}
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-[10px] border border-[#353438] bg-[#1B1B1E]/60 px-3 py-2 text-xs text-[#C8C5CA]">
                {lorryTrips.length === 0
                  ? `No active trips recorded for ${lorry.registrationNumber}. Receipt will save as Unassigned.`
                  : 'Unassigned Fuel Purchase (select a trip above to link this receipt).'}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN (8 cols): Extracted Receipt Details & Save */}
        <form
          onSubmit={handleOpenSaveConfirmation}
          className="flex flex-col gap-5 rounded-[16px] border border-[#353438] bg-[#131316] p-4 sm:p-6 lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#353438] pb-3.5">
            <div>
              <h3 className="fleetos-calc-headline text-[18px] font-semibold leading-6 text-[#E4E1E6]">
                Extracted Receipt Details
              </h3>
              <p className="mt-0.5 text-xs text-[#C8C5CA]">
                Verify values against the receipt on the left, then click Save Fuel Record.
              </p>
            </div>

            <span
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold',
                ocrResult
                  ? 'bg-[#14532D] text-[#86EFAC]'
                  : 'border border-[#353438] bg-[#1B1B1E] text-[#C8C5CA]'
              )}
            >
              <span
                className={clsx(
                  'h-1.5 w-1.5 rounded-full',
                  ocrResult ? 'bg-[#86EFAC]' : 'bg-[#F5B800]'
                )}
              />
              {ocrResult ? 'OCR Extracted' : 'Manual / Ready for OCR'}
            </span>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[10px] border border-rose-500/30 bg-rose-950/40 px-3.5 py-3 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{formError}</span>
            </div>
          )}

          {/* Discrepancy Flag: Preserves OCR Total vs Computed (Litres × Price) */}
          {totalDiscrepancy && (
            <div
              role="alert"
              className="flex flex-col justify-between gap-2.5 rounded-[10px] border border-[#FDE68A]/40 bg-[#78350F]/40 px-3.5 py-3 text-xs text-[#FDE68A] sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F5B800]" />
                <span>
                  <strong>Amount discrepancy (Δ {formatINR(totalDiscrepancy.diff)}):</strong>{' '}
                  Receipt Total is{' '}
                  <strong className="fleetos-calc-mono">
                    {formatINR(totalDiscrepancy.enteredTotal)}
                  </strong>
                  , while Litres × Price equals{' '}
                  <strong className="fleetos-calc-mono">
                    {formatINR(totalDiscrepancy.computedTotal)}
                  </strong>
                  . Original total is preserved until you choose to update it.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTotalAmount(totalDiscrepancy.computedTotal.toFixed(2))}
                className="shrink-0 rounded-[8px] border border-[#F5B800] bg-[#1B1B1E] px-2.5 py-1.5 text-[11px] font-semibold text-[#F5B800] hover:bg-[#F5B800] hover:text-[#1B1B1E]"
              >
                Use {formatINR(totalDiscrepancy.computedTotal)}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Fuel Station Name */}
            <label className="flex flex-col gap-1 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">Fuel Station Name *</span>
                <span className={clsx('text-[11px] font-semibold', stationBadge.className)}>
                  {stationBadge.label}
                </span>
              </div>
              <input
                type="text"
                required
                placeholder="e.g. IndianOil COCO Express"
                value={fuelStation}
                onChange={(e) => setFuelStation(e.target.value)}
                className={inputCls}
              />
            </label>

            {/* Receipt / Invoice Number */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">
                  Receipt / Invoice No. *
                </span>
                <span className={clsx('text-[11px] font-semibold', receiptNoBadge.className)}>
                  {receiptNoBadge.label}
                </span>
              </div>
              <input
                type="text"
                required
                placeholder="e.g. IOC-88291"
                value={receiptNumber}
                onChange={(e) => setReceiptNumber(e.target.value)}
                className={`${inputCls} fleetos-calc-mono uppercase tabular-nums`}
              />
            </label>

            {/* Station Location (Optional) */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">Station Location</span>
                <span className="text-[11px] text-[#9C8F78]">Optional</span>
              </div>
              <input
                type="text"
                placeholder="e.g. NH-48 Khalapur, MH"
                value={stationLocation}
                onChange={(e) => setStationLocation(e.target.value)}
                className={inputCls}
              />
            </label>

            {/* Transaction Date */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">Transaction Date *</span>
                <span className={clsx('text-[11px] font-semibold', dateBadge.className)}>
                  {dateBadge.label}
                </span>
              </div>
              <input
                type="date"
                required
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                className={`${inputCls} fleetos-calc-mono tabular-nums`}
              />
            </label>

            {/* Transaction Time */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">Transaction Time</span>
                <span className={clsx('text-[11px] font-semibold', timeBadge.className)}>
                  {timeBadge.label}
                </span>
              </div>
              <input
                type="time"
                value={receiptTime}
                onChange={(e) => setReceiptTime(e.target.value)}
                className={`${inputCls} fleetos-calc-mono tabular-nums`}
              />
            </label>

            {/* Quantity in Litres */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">Quantity (Litres) *</span>
                <span className={clsx('text-[11px] font-semibold', litresBadge.className)}>
                  {litresBadge.label}
                </span>
              </div>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                placeholder="e.g. 120.00"
                value={dieselLitres}
                onChange={(e) => setDieselLitres(e.target.value)}
                className={`${inputCls} fleetos-calc-mono tabular-nums`}
              />
            </label>

            {/* Price Per Litre */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">
                  Price Per Litre (₹) *
                </span>
                <span className={clsx('text-[11px] font-semibold', rateBadge.className)}>
                  {rateBadge.label}
                </span>
              </div>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                placeholder="e.g. 91.50"
                value={pricePerLitre}
                onChange={(e) => setPricePerLitre(e.target.value)}
                className={`${inputCls} fleetos-calc-mono tabular-nums`}
              />
            </label>

            {/* Total Fuel Amount (Highlighted) */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">
                  Total Fuel Amount (₹) *
                </span>
                <span className={clsx('text-[11px] font-semibold', totalBadge.className)}>
                  {totalBadge.label}
                </span>
              </div>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                placeholder={
                  computedTotal !== null ? `Calculated: ${computedTotal.toFixed(2)}` : 'e.g. 10980.00'
                }
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                className="min-h-[42px] w-full rounded-[10px] border border-[#F5B800] bg-[#1B1B1E] px-3 py-2 fleetos-calc-mono text-sm font-bold text-[#F5B800] tabular-nums placeholder:text-[#9C8F78] focus:border-[#F5B800] focus:outline-none focus:ring-1 focus:ring-[#F5B800]"
              />
              {computedTotal !== null && totalAmount.trim() === '' && (
                <button
                  type="button"
                  onClick={() => setTotalAmount(computedTotal.toFixed(2))}
                  className="self-start text-[11px] font-semibold text-[#F5B800] hover:underline"
                >
                  Fill calculated total ({formatINR(computedTotal)})
                </button>
              )}
            </label>

            {/* GST / Tax Details */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">GST / Tax Details</span>
                <span className={clsx('text-[11px] font-semibold', gstBadge.className)}>
                  {gstBadge.label}
                </span>
              </div>
              <input
                type="text"
                placeholder="Not printed — enter if applicable"
                value={gstDetails}
                onChange={(e) => setGstDetails(e.target.value)}
                className={inputCls}
              />
            </label>

            {/* Odometer Reading (Optional) */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">Odometer Reading (km)</span>
                <span className="text-[11px] text-[#9C8F78]">Optional</span>
              </div>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="Current lorry odometer"
                value={odometerReadingKm}
                onChange={(e) => setOdometerReadingKm(e.target.value)}
                className={`${inputCls} fleetos-calc-mono tabular-nums`}
              />
            </label>

            {/* Notes (Optional) */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E4E1E6]">Notes</span>
                <span className="text-[11px] text-[#9C8F78]">Optional</span>
              </div>
              <input
                type="text"
                placeholder="Any remarks about this fill"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={inputCls}
              />
            </label>
          </div>

          {/* Action Footer */}
          <div className="flex flex-col-reverse justify-between gap-3 border-t border-[#353438] pt-4 sm:flex-row sm:items-center">
            <span className="text-xs text-[#C8C5CA]">
              Clicking Save opens Paid / Unpaid confirmation for{' '}
              <strong className="fleetos-calc-mono text-[#E4E1E6]">
                {lorry.registrationNumber}
              </strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetForm}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-[#353438] bg-[#1B1B1E] px-4 text-xs font-semibold text-[#E4E1E6] transition-colors hover:border-[#F5B800]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#C8C5CA]" />
                Reset
              </button>

              <button
                type="submit"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-[#F5B800] px-5 text-sm font-semibold text-[#1B1B1E] transition-colors hover:bg-[#FFDF9F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B800]"
              >
                <Save className="h-4 w-4" />
                Save Fuel Record
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Compact Fuel Expense History Strip (Real Records from FuelReceiptService) */}
      <section
        aria-label="Fuel Expense History"
        className="flex flex-col gap-3 rounded-[16px] border border-[#353438] bg-[#131316] p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="fleetos-calc-headline text-base font-semibold text-[#E4E1E6]">
            Fuel Expense History ({lorry.registrationNumber})
          </h3>
          <span className="fleetos-calc-mono text-xs font-semibold text-[#F5B800] tabular-nums">
            {recentReceipts.length}{' '}
            {recentReceipts.length === 1 ? 'saved record' : 'saved records'}
          </span>
        </div>

        {recentReceipts.length === 0 ? (
          <p className="rounded-[10px] border border-dashed border-[#353438] bg-[#1B1B1E]/60 px-4 py-6 text-center text-xs text-[#C8C5CA]">
            No fuel receipts saved yet for {lorry.registrationNumber}.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {recentReceipts.slice(0, 6).map((item) => {
              const isPaid = item.paymentStatus === 'PAID';
              const linkedTrip = item.tripId ? tripById.get(item.tripId) : undefined;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-[10px] border border-[#353438] bg-[#1B1B1E] p-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-xs font-semibold text-[#E4E1E6]">
                      <span className="fleetos-calc-mono text-[#F5B800]">{item.receiptNumber}</span>{' '}
                      · {item.fuelStation}
                    </p>
                    <p className="fleetos-calc-mono text-xs text-[#C8C5CA] tabular-nums">
                      {item.dieselLitres.toFixed(2)} L · {formatINR(item.totalAmount)}
                    </p>
                    {linkedTrip && (
                      <p className="truncate text-[11px] text-[#9C8F78]">
                        {linkedTrip.startLocation} → {linkedTrip.destination}
                      </p>
                    )}
                  </div>
                  <span
                    className={clsx(
                      'shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                      isPaid
                        ? 'bg-[#14532D] text-[#86EFAC]'
                        : 'bg-[#78350F] text-[#FDE68A]'
                    )}
                  >
                    {isPaid ? 'Paid' : 'Unpaid'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Paid / Unpaid Confirmation Modal */}
      <Modal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setPendingPaidChoice(false);
          setModalError(null);
        }}
        title="Confirm Payment Status"
        subtitle="Explicitly choose Paid or Unpaid to save this fuel receipt"
        maxWidth="md"
      >
        <div className="fleetos-calc-body space-y-4 text-[#E4E1E6]">
          {/* Receipt & Trip Quick Summary */}
          <div className="space-y-1 rounded-[12px] border border-[#353438] bg-[#1B1B1E] p-3.5">
            <p className="fleetos-calc-mono text-sm font-bold text-[#E4E1E6] tabular-nums">
              {receiptNumber.trim().toUpperCase()} · {Number(dieselLitres || 0).toFixed(2)} L ·{' '}
              <span className="text-[#F5B800]">{formatINR(Number(totalAmount || 0))}</span>
            </p>
            <p className="truncate text-xs text-[#C8C5CA]">
              {lorry.registrationNumber} ·{' '}
              {selectedTrip
                ? `${selectedTrip.startLocation} → ${selectedTrip.destination}`
                : 'Unassigned Fuel Purchase'}
            </p>
          </div>

          {modalError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[10px] border border-rose-500/30 bg-rose-950/40 px-3 py-2.5 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{modalError}</span>
            </div>
          )}

          {/* Explicit Paid / Unpaid Choice Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setPendingPaidChoice(true)}
              className={clsx(
                'flex flex-col items-start gap-1 rounded-[12px] border p-3.5 text-left transition-all',
                pendingPaidChoice
                  ? 'border-2 border-[#86EFAC] bg-[#14532D]'
                  : 'border-[#86EFAC]/50 bg-[#14532D]/60 hover:bg-[#14532D]'
              )}
            >
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#86EFAC]">
                <CheckCircle2 className="h-4 w-4" />
                Paid
              </div>
              <span className="text-xs text-[#C8C5CA]">Confirm date &amp; method, then save</span>
            </button>

            <button
              type="button"
              onClick={() => handleFinalizeSave('UNPAID')}
              className="flex flex-col items-start gap-1 rounded-[12px] border border-[#FDE68A]/50 bg-[#78350F]/60 p-3.5 text-left transition-all hover:bg-[#78350F]"
            >
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#FDE68A]">
                <Clock className="h-4 w-4" />
                Unpaid
              </div>
              <span className="text-xs text-[#C8C5CA]">Save immediately as Pending</span>
            </button>
          </div>

          {/* Required Payment Date & Method when Paid is chosen */}
          {pendingPaidChoice && (
            <div className="space-y-3 rounded-[12px] border border-[#353438] bg-[#1B1B1E] p-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-[#E4E1E6]">Payment Date *</span>
                  <input
                    type="date"
                    required
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className={`${inputCls} fleetos-calc-mono tabular-nums`}
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-[#E4E1E6]">Payment Method *</span>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as ReceiptPaymentMethod)}
                    className={inputCls}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <button
                type="button"
                onClick={() => handleFinalizeSave('PAID')}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#F5B800] px-4 py-2 text-sm font-semibold text-[#1B1B1E] hover:bg-[#FFDF9F]"
              >
                <CheckCircle2 className="h-4 w-4" />
                Confirm &amp; Save as Paid
              </button>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
};
