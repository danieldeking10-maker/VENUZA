import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FileCheck2,
  Printer,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  Booking,
  CurrencyCode,
  IncidentRemedy,
  Venue,
  VenueIncidentType,
} from '../types/venuza';
import { formatMoney } from '../utils/currency';
import { readAndCompressImageFile } from '../utils/venuePhotos';

const NON_CUSTODIAL_NOTICE =
  'Venuza verifies payments made directly to the verified event centre owner. Venuza does not hold customer funds or act as a custodial escrow wallet.';

function hashSeed(input: string): number[] {
  const bytes: number[] = [];
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
    bytes.push((h1 >>> 0) & 0xff, (h2 >>> 0) & 0xff);
  }
  while (bytes.length < 64) {
    h1 = Math.imul(h1 ^ bytes.length, 0x01000193);
    bytes.push((h1 >>> 0) & 0xff);
  }
  return bytes;
}

function isFinderCell(row: number, col: number, size: number): boolean | null {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= size - 7;
  const inBottomLeft = row >= size - 7 && col < 7;
  if (!inTopLeft && !inTopRight && !inBottomLeft) return null;

  const r = inBottomLeft ? row - (size - 7) : row;
  const c = inTopRight ? col - (size - 7) : col;
  if (r === 0 || r === 6 || c === 0 || c === 6) return true;
  if (r >= 2 && r <= 4 && c >= 2 && c <= 4) return true;
  return false;
}

export const QrCodeMatrixSvg: React.FC<{
  token: string;
  checkinCode: string;
  sizePx?: number;
}> = ({ token, checkinCode, sizePx = 152 }) => {
  const [copied, setCopied] = useState<'code' | 'token' | null>(null);
  const gridSize = 21;

  const cells = useMemo(() => {
    const seed = hashSeed(`${token}|${checkinCode}`);
    const out: Array<{ r: number; c: number; dark: boolean }> = [];
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        const finder = isFinderCell(r, c, gridSize);
        if (finder !== null) {
          out.push({ r, c, dark: finder });
          continue;
        }
        // Quiet separator border around finder boxes
        if (
          (r === 7 && c <= 7) ||
          (c === 7 && r <= 7) ||
          (r === 7 && c >= gridSize - 8) ||
          (c === gridSize - 8 && r <= 7) ||
          (r === gridSize - 8 && c <= 7) ||
          (c === 7 && r >= gridSize - 8)
        ) {
          out.push({ r, c, dark: false });
          continue;
        }
        const idx = r * gridSize + c;
        const byte = seed[idx % seed.length];
        const bit = (byte >> (idx % 8)) & 1;
        out.push({ r, c, dark: bit === 1 });
      }
    }
    return out;
  }, [token, checkinCode]);

  const copyValue = async (val: string, kind: 'code' | 'token') => {
    try {
      await navigator.clipboard.writeText(val);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div className="rounded-xl border border-white/10 bg-[#0a0b1e] p-4 flex flex-col sm:flex-row items-center gap-4">
      <div className="rounded-lg bg-white p-2.5 shrink-0">
        <svg
          width={sizePx}
          height={sizePx}
          viewBox={`0 0 ${gridSize} ${gridSize}`}
          role="img"
          aria-label={`Event check-in QR matrix for ${checkinCode}`}
          className="block"
        >
          <rect x={0} y={0} width={gridSize} height={gridSize} fill="#ffffff" />
          {cells
            .filter((cell) => cell.dark)
            .map((cell) => (
              <rect
                key={`${cell.r}-${cell.c}`}
                x={cell.c}
                y={cell.r}
                width={1}
                height={1}
                fill="#0a0b1e"
              />
            ))}
        </svg>
      </div>

      <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#f5c04a]">
          <QrCode className="h-4 w-4" />
          <span>Event-Day Access Verification Pass</span>
        </div>
        <p className="text-xs text-[#c5cae3] leading-relaxed">
          Present this pass at the venue entrance. The centre owner or gate staff scans or enters the verification code to log arrival separately from payment.
        </p>
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
          <button
            type="button"
            onClick={() => void copyValue(checkinCode, 'code')}
            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-[#f5c04a]/40 bg-[#f5c04a]/10 px-3 text-xs font-mono-num font-bold text-[#f5c04a] hover:bg-[#f5c04a]/20"
          >
            {copied === 'code' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{checkinCode}</span>
          </button>
          <button
            type="button"
            onClick={() => void copyValue(token, 'token')}
            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#111827] px-3 text-[11px] font-mono-num text-[#c5cae3] hover:text-white"
          >
            {copied === 'token' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span className="truncate max-w-[180px]">{copied === 'token' ? 'Token copied' : token}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const DigitalReceiptModal: React.FC<{
  booking: Booking | null;
  onClose: () => void;
}> = ({ booking, onClose }) => {
  useEffect(() => {
    if (!booking) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [booking, onClose]);

  if (!booking) return null;

  const receipt = booking.receipt;
  const checkinCode = booking.checkinCode || 'PENDING';
  const qrToken = booking.qrToken || `VENUZA:${booking.id}:${checkinCode}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Verified Digital Payment Receipt"
      className="fixed inset-0 z-50 overflow-y-auto bg-[#0a0b1e]/90 backdrop-blur-md p-4 sm:p-6 flex items-start justify-center"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#111827] p-5 sm:p-7 space-y-5 my-4">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-400 inline-flex items-center gap-1.5">
              <FileCheck2 className="h-4 w-4" />
              <span>Verified Payment Receipt &amp; Event Pass</span>
            </p>
            <h2 className="font-display text-2xl font-bold text-white mt-1">
              {receipt?.venueName || booking.venueName}
            </h2>
            <p className="text-xs text-[#c5cae3] mt-0.5">
              Receipt No.{' '}
              <span className="font-mono-num text-[#f5c04a] font-semibold">
                {receipt?.receiptNumber || `RCP-${booking.id.slice(-6).toUpperCase()}`}
              </span>
              {' · '}Booking ID{' '}
              <span className="font-mono-num text-white">{booking.id}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt modal"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-white/15 text-[#c5cae3] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 rounded-xl border border-white/10 bg-[#0a0b1e] p-4 text-xs">
          <div>
            <span className="text-[#848ab0] block">Amount Verified Paid</span>
            <span className="font-mono-num text-base font-bold text-[#f5c04a] mt-0.5 block">
              {formatMoney(receipt?.amountPaid ?? booking.amount, receipt?.currency ?? booking.currency)}
            </span>
          </div>
          <div>
            <span className="text-[#848ab0] block">Outstanding Balance</span>
            <span className="font-mono-num text-base font-semibold text-white mt-0.5 block">
              {formatMoney(
                receipt?.outstandingBalance ?? booking.outstandingBalance ?? 0,
                receipt?.currency ?? booking.currency,
              )}
            </span>
          </div>
          <div>
            <span className="text-[#848ab0] block">Transaction Reference</span>
            <span className="font-mono-num text-white font-semibold mt-0.5 block truncate">
              {receipt?.transactionReference || booking.paymentReference}
            </span>
          </div>
          <div>
            <span className="text-[#848ab0] block">Confirmed Event Date</span>
            <span className="font-mono-num text-emerald-400 font-semibold mt-0.5 block">
              {receipt?.eventDate || booking.eventDate}
            </span>
          </div>
          <div>
            <span className="text-[#848ab0] block">Time Window</span>
            <span className="font-mono-num text-white mt-0.5 block">
              {receipt?.eventStartTime || booking.eventStartTime || '09:00'} –{' '}
              {receipt?.eventEndTime || booking.eventEndTime || '22:00'}
            </span>
          </div>
          <div>
            <span className="text-[#848ab0] block">Payment Verified At</span>
            <span className="font-mono-num text-[#c5cae3] mt-0.5 block">
              {new Date(receipt?.paymentDate || booking.createdAt).toLocaleString()}
            </span>
          </div>
        </div>

        <QrCodeMatrixSvg token={qrToken} checkinCode={checkinCode} />

        <div className="rounded-xl border border-[#f5c04a]/25 bg-[#f5c04a]/5 p-3.5 text-xs text-[#e7d8ac] leading-relaxed">
          <p className="font-semibold text-[#f5c04a]">Non-Custodial Payment &amp; Date-Lock Record</p>
          <p className="mt-1">{receipt?.nonCustodialNotice || NON_CUSTODIAL_NOTICE}</p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0a0b1e] px-4 text-xs font-semibold text-white hover:border-[#f5c04a]"
          >
            <Printer className="h-4 w-4 text-[#f5c04a]" />
            <span>Print / Save PDF</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl bg-[#f5c04a] px-5 text-xs font-semibold text-[#0a0b1e] hover:bg-[#ffd166]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export const BookingAgreementSummary: React.FC<{
  venue: Venue;
  eventDate: string;
  eventStartTime: string;
  eventEndTime: string;
}> = ({ venue, eventDate, eventStartTime, eventEndTime }) => {
  return (
    <div className="rounded-xl border border-white/10 bg-[#0a0b1e]/75 p-4 space-y-2.5 text-xs text-[#c5cae3]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-white inline-flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-[#f5c04a]" />
          Digital Booking Agreement (v1.2-protection)
        </span>
        <span className="font-mono-num text-[11px] text-[#f5c04a]">
          {formatMoney(venue.bookingCharge, venue.currency)}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 border-y border-white/10 py-2 text-[11px]">
        <div>
          <span className="text-[#848ab0] block">Reserved Window</span>
          <span className="font-mono-num text-white">
            {eventDate || 'Select date'} · {eventStartTime}–{eventEndTime}
          </span>
        </div>
        <div>
          <span className="text-[#848ab0] block">Setup / Cleanup Buffer</span>
          <span className="font-mono-num text-white">
            {venue.setupBufferHours ?? 2}h setup · {venue.cleanupBufferHours ?? 2}h cleanup
          </span>
        </div>
      </div>
      <p className="text-[11px] leading-relaxed">
        · <strong className="text-white">Direct Verification:</strong> {NON_CUSTODIAL_NOTICE} Screenshots alone never confirm a booking.
      </p>
      <p className="text-[11px] leading-relaxed">
        · <strong className="text-white">Option D Venue Failure Protection:</strong> Confirmed paid dates are locked exclusively. If an owner fails to provide the venue, Venuza may restrict their account, require refund &amp; documented replacement cost compensation, and help match an alternative venue.
      </p>
    </div>
  );
};

export interface ReportProblemPayload {
  bookingId: string;
  type: VenueIncidentType;
  incidentDate: string;
  description: string;
  requestedRemedy: IncidentRemedy;
  documentedAdditionalExpense: number;
  evidenceImages: Array<{ fileName: string; imageUrl: string; caption: string }>;
}

const INCIDENT_TYPE_OPTIONS: Array<{ value: VenueIncidentType; label: string }> = [
  { value: 'double_booked', label: 'Venue double-booked / given to another event' },
  { value: 'venue_unavailable', label: 'Venue unavailable on confirmed date' },
  { value: 'owner_refused_access', label: 'Owner denied access despite paid receipt' },
  { value: 'payment_dispute', label: 'Owner disputes verified payment' },
  { value: 'unauthorized_charges', label: 'Owner changed agreed price after payment' },
  { value: 'facilities_missing', label: 'Critical promised facilities unavailable' },
];

export const ReportProblemModal: React.FC<{
  booking: Booking | null;
  onClose: () => void;
  onSubmit: (
    payload: ReportProblemPayload,
  ) => Promise<{ ok: boolean; error?: string; alternativesCount?: number }>;
}> = ({ booking, onClose, onSubmit }) => {
  const [type, setType] = useState<VenueIncidentType>('double_booked');
  const [incidentDate, setIncidentDate] = useState<string>(booking?.eventDate || '');
  const [requestedRemedy, setRequestedRemedy] = useState<IncidentRemedy>('both');
  const [additionalExpense, setAdditionalExpense] = useState<number>(0);
  const [description, setDescription] = useState<string>('');
  const [evidenceImages, setEvidenceImages] = useState<
    Array<{ fileName: string; imageUrl: string; caption: string }>
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (booking) {
      setIncidentDate(booking.eventDate);
      setDescription('');
      setEvidenceImages([]);
      setAdditionalExpense(0);
      setError('');
    }
  }, [booking]);

  if (!booking) return null;

  const handleEvidenceUpload = async (files: FileList) => {
    const valid = Array.from(files).filter((f) => f.type.startsWith('image/')).slice(0, 4);
    const loaded: Array<{ fileName: string; imageUrl: string; caption: string }> = [];
    for (const file of valid) {
      const imageUrl = await readAndCompressImageFile(file);
      loaded.push({
        fileName: file.name,
        imageUrl,
        caption: `On-site evidence (${file.name})`,
      });
    }
    setEvidenceImages((prev) => [...prev, ...loaded].slice(0, 4));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 15) {
      setError('Describe what happened at the venue (at least 15 characters).');
      return;
    }
    setSubmitting(true);
    setError('');
    const res = await onSubmit({
      bookingId: booking.id,
      type,
      incidentDate: incidentDate || booking.eventDate,
      description: description.trim(),
      requestedRemedy,
      documentedAdditionalExpense: Math.max(0, Number(additionalExpense || 0)),
      evidenceImages,
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Could not submit booking problem report.');
    } else {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Report a Booking Problem"
      className="fixed inset-0 z-50 overflow-y-auto bg-[#0a0b1e]/90 backdrop-blur-md p-4 sm:p-6 flex items-start justify-center"
    >
      <div className="w-full max-w-xl rounded-2xl border border-red-500/35 bg-[#111827] p-5 sm:p-6 space-y-4 my-4">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-red-400 inline-flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4" />
              <span>Venue Protection &amp; Incident Desk</span>
            </p>
            <h2 className="font-display text-xl font-bold text-white mt-1">
              Report a Booking Problem
            </h2>
            <p className="text-xs text-[#c5cae3] mt-0.5">
              {booking.venueName} · Event Date{' '}
              <span className="font-mono-num text-white">{booking.eventDate}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close problem report modal"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-white/15 text-[#c5cae3] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            Confirmed-booking failure reports immediately log evidence, notify the owner (2h event-day response SLA), match comparable available venues, and temporarily pause new owner bookings during investigation.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[#c5cae3] block mb-1">Issue Category</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as VenueIncidentType)}
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-xs text-white"
              >
                {INCIDENT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-[#c5cae3] block mb-1">Preferred Resolution (Option D)</label>
              <select
                value={requestedRemedy}
                onChange={(e) => setRequestedRemedy(e.target.value as IncidentRemedy)}
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-xs text-white"
              >
                <option value="both">Refund + Alternative Venue Compensation</option>
                <option value="refund">Full Refund &amp; Compensation Claim</option>
                <option value="alternative_venue">Urgent Comparable Alternative Venue</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[#c5cae3] block mb-1">Incident Date</label>
              <input
                type="date"
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-xs text-white font-mono-num"
              />
            </div>
            <div>
              <label className="text-xs text-[#c5cae3] block mb-1">
                Documented Replacement Extra Cost ({booking.currency as CurrencyCode})
              </label>
              <input
                type="number"
                min={0}
                value={additionalExpense || ''}
                onChange={(e) => setAdditionalExpense(Number(e.target.value || 0))}
                placeholder="0 if unknown yet"
                className="w-full min-h-[42px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-xs text-white font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[#c5cae3] block mb-1">
              Detailed Incident Account
            </label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain what happened on site, who you spoke with, and any alternative arrangements needed..."
              className="w-full rounded-xl border border-white/15 bg-[#0a0b1e] p-3 text-xs text-white placeholder-[#848ab0]"
            />
          </div>

          <div>
            <label className="text-xs text-[#c5cae3] block mb-1.5">
              Supporting Photos / Messages (up to 4)
            </label>
            <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-[#0a0b1e] px-4 py-3 text-xs text-[#c5cae3] cursor-pointer hover:border-[#f5c04a]">
              <Upload className="h-4 w-4 text-[#f5c04a]" />
              <span>Attach photos, closed gate proof, or chat screenshots</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleEvidenceUpload(e.target.files);
                    e.target.value = '';
                  }
                }}
                className="sr-only"
              />
            </label>
            {evidenceImages.length > 0 && (
              <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {evidenceImages.map((img, idx) => (
                  <div
                    key={`${img.fileName}-${idx}`}
                    className="relative rounded-lg border border-white/10 bg-[#0a0b1e] overflow-hidden"
                  >
                    <img src={img.imageUrl} alt={img.fileName} className="h-16 w-full object-cover" />
                    <button
                      type="button"
                      onClick={() =>
                        setEvidenceImages((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove evidence photo"
                      className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded bg-[#0a0b1e]/85 text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/15 p-3 text-xs text-red-200">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#c5cae3]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] rounded-xl bg-red-500 px-5 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-60"
            >
              {submitting ? 'Filing Incident Report…' : 'Submit Incident Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
