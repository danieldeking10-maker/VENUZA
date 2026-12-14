import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  FileCheck,
  FileCheck2,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  AccountRestriction,
  AuditLogEntry,
  Booking,
  CompensationClaim,
  IncidentEvidence,
  OwnerAccountStanding,
  OwnerSubscription,
  OwnerViolation,
  RefundRecord,
  RefundStatus,
  Venue,
  VenueIncident,
} from '../types/venuza';
import { formatMoney } from '../utils/currency';
import { normalizeVenuePhotos } from '../utils/venuePhotos';
import { VenueSlideshow } from './VenueSlideshow';

export type AdminSubTab =
  | 'approvals'
  | 'incidents'
  | 'disputes'
  | 'restrictions'
  | 'listings'
  | 'audit';

interface AdminViewProps {
  venues: Venue[];
  bookings: Booking[];
  auditLogs: AuditLogEntry[];
  subscriptions: OwnerSubscription[];
  incidents?: VenueIncident[];
  incidentEvidence?: IncidentEvidence[];
  refunds?: RefundRecord[];
  compensationClaims?: CompensationClaim[];
  ownerViolations?: OwnerViolation[];
  accountRestrictions?: AccountRestriction[];
  activeSubTab: AdminSubTab;
  onReviewVenue: (
    venueId: string,
    decision: 'approved' | 'changes_requested' | 'rejected',
    note: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onResolveDispute: (
    bookingId: string,
    resolution: 'confirmed' | 'rejected',
    note: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onDecideIncident?: (payload: {
    incidentId: string;
    outcome: 'owner_liable' | 'genuine_emergency' | 'reject_complaint';
    notes: string;
    approvedReplacementCost?: number;
    agreedCompensationFee?: number;
    replacementVenueId?: string;
    keepOwnerRestricted?: boolean;
    strikePoints?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateRefundStatus?: (
    refundId: string,
    status: RefundStatus,
    note?: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateOwnerRestriction?: (
    ownerId: string,
    standing: OwnerAccountStanding,
    reason: string,
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const AdminView: React.FC<AdminViewProps> = ({
  venues,
  bookings,
  auditLogs,
  subscriptions,
  incidents = [],
  incidentEvidence = [],
  refunds = [],
  compensationClaims = [],
  ownerViolations = [],
  accountRestrictions = [],
  activeSubTab,
  onReviewVenue,
  onResolveDispute,
  onDecideIncident,
  onUpdateRefundStatus,
  onUpdateOwnerRestriction,
}) => {
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [disputeNotes, setDisputeNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string>('');
  const [actionSuccess, setActionSuccess] = useState<string>('');

  // Incident adjudication state
  const [incNotes, setIncNotes] = useState<Record<string, string>>({});
  const [incExtraCost, setIncExtraCost] = useState<Record<string, number>>({});
  const [incCompFee, setIncCompFee] = useState<Record<string, number>>({});
  const [incReplacementVenue, setIncReplacementVenue] = useState<Record<string, string>>({});
  const [incStrikePoints, setIncStrikePoints] = useState<Record<string, number>>({});
  const [incKeepRestricted, setIncKeepRestricted] = useState<Record<string, boolean>>({});
  const [ownerStandReason, setOwnerStandReason] = useState<Record<string, string>>({});

  const ownerDirectory = useMemo(() => {
    const map = new Map<
      string,
      { ownerId: string; ownerName: string; standing: OwnerAccountStanding; venuesCount: number; strikes: number; reason?: string }
    >();
    for (const v of venues) {
      const key = v.ownerUserId || v.ownerId;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          ownerId: key,
          ownerName: v.ownerName,
          standing: v.accountStanding || 'active',
          venuesCount: 1,
          strikes: 0,
          reason: v.restrictionReason,
        });
      } else {
        existing.venuesCount += 1;
        if (v.accountStanding && v.accountStanding !== 'active') {
          existing.standing = v.accountStanding;
          existing.reason = v.restrictionReason || existing.reason;
        }
      }
    }
    for (const vio of ownerViolations) {
      const entry = map.get(vio.ownerId);
      if (entry) entry.strikes += Number(vio.strikePoints || 0);
    }
    return Array.from(map.values());
  }, [venues, ownerViolations]);

  const handleVenueDecision = async (
    venueId: string,
    decision: 'approved' | 'changes_requested' | 'rejected',
    note: string,
  ) => {
    setBusyId(venueId);
    setActionError('');
    setActionSuccess('');
    const result = await onReviewVenue(venueId, decision, note);
    setBusyId(null);
    if (!result.ok) {
      setActionError(result.error || 'Could not update listing status.');
    }
  };

  const handleDisputeDecision = async (
    bookingId: string,
    resolution: 'confirmed' | 'rejected',
    note: string,
  ) => {
    setBusyId(bookingId);
    setActionError('');
    setActionSuccess('');
    const result = await onResolveDispute(bookingId, resolution, note);
    setBusyId(null);
    if (!result.ok) {
      setActionError(result.error || 'Could not resolve payment dispute.');
    }
  };

  const pendingVenues = venues.filter(
    (v) => v.status === 'pending_approval' || v.status === 'changes_requested',
  );
  const disputedBookings = bookings.filter((b) => b.status === 'disputed');

  if (activeSubTab === 'incidents') {
    return (
      <section className="mx-auto max-w-6xl px-4 sm:px-8 py-6 pb-24 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#f5c04a]">
              Option D Combined Protection Adjudication
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
              Venue Failure Incidents &amp; Refund Ledger
            </h1>
          </div>
          <span className="font-mono-num text-xs text-[#848ab0]">
            {incidents.length} incident(s) · {refunds.length} refund record(s)
          </span>
        </div>

        {actionError && (
          <div role="alert" className="rounded-xl border border-red-400/35 bg-red-500/15 px-4 py-3 text-xs text-red-200">
            {actionError}
          </div>
        )}
        {actionSuccess && (
          <div role="alert" className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-3 text-xs text-emerald-200">
            {actionSuccess}
          </div>
        )}

        {incidents.length === 0 ? (
          <div className="vz-card rounded-2xl p-10 text-center">
            <ShieldCheck className="mx-auto h-10 w-10 text-emerald-400 mb-3" />
            <h2 className="font-display text-xl font-semibold text-white">No reported venue incidents</h2>
            <p className="mt-2 text-sm text-[#c5cae3]">
              Event-day venue unavailability, double-bookings, and access refusal cases will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {incidents.map((inc) => {
              const evList = incidentEvidence.filter((e) => e.incidentId === inc.id);
              const altOptions = (inc.alternativeVenueIds ?? [])
                .map((vid) => venues.find((v) => v.id === vid))
                .filter((v): v is Venue => Boolean(v));
              const isResolved = ['resolved_owner_liable', 'resolved_emergency', 'rejected'].includes(inc.status);
              const booking = bookings.find((b) => b.id === inc.bookingId);

              return (
                <div key={inc.id} className="vz-card rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
                    <div>
                      <p className="text-xs font-mono-num text-[#f5c04a]">
                        Case {inc.id} · Booking {inc.bookingId} · Severity: {inc.severity.toUpperCase()}
                      </p>
                      <h2 className="font-display text-xl font-bold text-white mt-0.5">
                        {inc.venueName} — {inc.type.replace(/_/g, ' ')}
                      </h2>
                      <p className="text-xs text-[#c5cae3]">
                        Booker: <strong className="text-white">{inc.bookerName}</strong> · Owner:{' '}
                        <strong className="text-white">{inc.ownerName}</strong> · Date:{' '}
                        <span className="font-mono-num">{inc.incidentDate}</span>
                      </p>
                    </div>
                    <span className="text-xs font-semibold uppercase text-red-400">
                      {inc.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="rounded-xl border border-white/10 bg-[#0a0b1e] p-3.5 space-y-1.5">
                      <p className="font-semibold text-white">Booker Complaint &amp; Claim</p>
                      <p className="text-[#e2e6f5] leading-relaxed">{inc.description}</p>
                      <p className="font-mono-num text-[#f5c04a] pt-1">
                        Paid: {booking ? formatMoney(booking.amount, booking.currency) : '—'} · Claimed Extra Cost:{' '}
                        {formatMoney(inc.documentedAdditionalExpense, inc.currency)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#0a0b1e] p-3.5 space-y-1.5">
                      <p className="font-semibold text-white">Owner Written Response</p>
                      <p className="text-[#c5cae3] leading-relaxed">
                        {inc.ownerResponse || 'Awaiting owner defense (2h event-day SLA).'}
                      </p>
                      {inc.ownerAutoRestricted && (
                        <p className="text-amber-300 pt-1">
                          Owner booking privileges automatically restricted on report.
                        </p>
                      )}
                    </div>
                  </div>

                  {evList.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {evList.map((ev) => (
                        <div key={ev.id} className="rounded-lg border border-white/10 bg-[#0a0b1e] overflow-hidden">
                          <img src={ev.imageUrl} alt={ev.caption} className="h-24 w-full object-cover" />
                          <p className="p-1.5 text-[10px] text-[#c5cae3] truncate">
                            {ev.uploadedByRole.toUpperCase()}: {ev.fileName}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {inc.adminDecision && (
                    <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                      <strong>Adjudication:</strong> {inc.adminDecision}
                      {inc.adminNotes ? ` — ${inc.adminNotes}` : ''}
                    </p>
                  )}

                  {!isResolved && onDecideIncident && (
                    <div className="rounded-xl border border-white/10 bg-[#0a0b1e] p-4 space-y-3 text-xs">
                      <p className="font-semibold text-[#f5c04a]">Option D Decision Panel</p>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="text-[11px] text-[#848ab0] block mb-1">
                            Approved Extra Cost ({inc.currency})
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={incExtraCost[inc.id] ?? inc.documentedAdditionalExpense}
                            onChange={(e) =>
                              setIncExtraCost((prev) => ({
                                ...prev,
                                [inc.id]: Number(e.target.value || 0),
                              }))
                            }
                            className="vz-input w-full px-2.5 py-2 text-xs font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] text-[#848ab0] block mb-1">
                            Agreed Comp. Fee ({inc.currency})
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={incCompFee[inc.id] ?? 0}
                            onChange={(e) =>
                              setIncCompFee((prev) => ({
                                ...prev,
                                [inc.id]: Number(e.target.value || 0),
                              }))
                            }
                            className="vz-input w-full px-2.5 py-2 text-xs font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] text-[#848ab0] block mb-1">Strike Points</label>
                          <input
                            type="number"
                            min={0}
                            max={5}
                            value={incStrikePoints[inc.id] ?? 2}
                            onChange={(e) =>
                              setIncStrikePoints((prev) => ({
                                ...prev,
                                [inc.id]: Number(e.target.value || 0),
                              }))
                            }
                            className="vz-input w-full px-2.5 py-2 text-xs font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] text-[#848ab0] block mb-1">
                            Matched Alternative Venue
                          </label>
                          <select
                            value={incReplacementVenue[inc.id] || ''}
                            onChange={(e) =>
                              setIncReplacementVenue((prev) => ({
                                ...prev,
                                [inc.id]: e.target.value,
                              }))
                            }
                            className="vz-input w-full px-2.5 py-2 text-xs"
                          >
                            <option value="">None selected</option>
                            {altOptions.map((alt) => (
                              <option key={alt.id} value={alt.id}>
                                {alt.name} ({formatMoney(alt.bookingCharge, alt.currency)})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-xs text-[#c5cae3] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={incKeepRestricted[inc.id] ?? true}
                            onChange={(e) =>
                              setIncKeepRestricted((prev) => ({
                                ...prev,
                                [inc.id]: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 accent-[#f5c04a]"
                          />
                          <span>Keep owner restricted / suspended after adjudication</span>
                        </label>
                      </div>

                      <input
                        type="text"
                        value={incNotes[inc.id] || ''}
                        onChange={(e) =>
                          setIncNotes((prev) => ({ ...prev, [inc.id]: e.target.value }))
                        }
                        placeholder="Investigation findings and enforcement rationale..."
                        className="vz-input w-full px-3 py-2 text-xs"
                      />

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyId === inc.id}
                          onClick={async () => {
                            setBusyId(inc.id);
                            setActionError('');
                            const res = await onDecideIncident({
                              incidentId: inc.id,
                              outcome: 'owner_liable',
                              notes:
                                incNotes[inc.id] ||
                                'Evidence confirms owner failed to honor confirmed paid booking.',
                              approvedReplacementCost:
                                incExtraCost[inc.id] ?? inc.documentedAdditionalExpense,
                              agreedCompensationFee: incCompFee[inc.id] ?? 0,
                              replacementVenueId: incReplacementVenue[inc.id] || undefined,
                              keepOwnerRestricted: incKeepRestricted[inc.id] ?? true,
                              strikePoints: incStrikePoints[inc.id] ?? 2,
                            });
                            setBusyId(null);
                            if (!res.ok) setActionError(res.error || 'Could not record decision.');
                            else setActionSuccess(`Case ${inc.id} resolved as Owner Liable.`);
                          }}
                          className="min-h-[38px] rounded-xl bg-red-500 px-4 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-60"
                        >
                          Owner Liable (Refund + Comp)
                        </button>
                        <button
                          type="button"
                          disabled={busyId === inc.id}
                          onClick={async () => {
                            setBusyId(inc.id);
                            setActionError('');
                            const res = await onDecideIncident({
                              incidentId: inc.id,
                              outcome: 'genuine_emergency',
                              notes:
                                incNotes[inc.id] ||
                                'Genuine emergency established; refund & alternative venue assistance ordered.',
                              approvedReplacementCost:
                                incExtraCost[inc.id] ?? inc.documentedAdditionalExpense,
                              agreedCompensationFee: 0,
                              replacementVenueId: incReplacementVenue[inc.id] || undefined,
                              keepOwnerRestricted: false,
                              strikePoints: 0,
                            });
                            setBusyId(null);
                            if (!res.ok) setActionError(res.error || 'Could not record decision.');
                            else setActionSuccess(`Case ${inc.id} resolved as Genuine Emergency.`);
                          }}
                          className="min-h-[38px] rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 disabled:opacity-60"
                        >
                          Genuine Emergency (Refund + Alt Venue)
                        </button>
                        <button
                          type="button"
                          disabled={busyId === inc.id}
                          onClick={async () => {
                            setBusyId(inc.id);
                            setActionError('');
                            const res = await onDecideIncident({
                              incidentId: inc.id,
                              outcome: 'reject_complaint',
                              notes:
                                incNotes[inc.id] ||
                                'Complaint unsupported by booking and check-in evidence; claim rejected.',
                              keepOwnerRestricted: false,
                              strikePoints: 0,
                            });
                            setBusyId(null);
                            if (!res.ok) setActionError(res.error || 'Could not reject complaint.');
                            else setActionSuccess(`Case ${inc.id} claim rejected & owner restored.`);
                          }}
                          className="min-h-[38px] rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-60"
                        >
                          Reject Claim &amp; Restore Owner
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {(refunds.length > 0 || compensationClaims.length > 0) && (
          <div className="vz-card rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-white">
              Refund &amp; Compensation Settlement Tracker
            </h2>
            <div className="space-y-3">
              {refunds.map((ref) => (
                <div
                  key={ref.id}
                  className="rounded-xl border border-white/10 bg-[#0a0b1e] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <p className="font-mono-num font-bold text-[#f5c04a]">
                      {ref.id} · Booking {ref.bookingId} · {formatMoney(ref.amount, ref.currency)}
                    </p>
                    <p className="text-[#c5cae3]">{ref.reason}</p>
                    {ref.ownerSettlementNote && (
                      <p className="text-emerald-300">Owner transfer note: {ref.ownerSettlementNote}</p>
                    )}
                  </div>
                  {onUpdateRefundStatus && (
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={ref.status}
                        disabled={busyId === ref.id}
                        onChange={async (e) => {
                          setBusyId(ref.id);
                          await onUpdateRefundStatus(
                            ref.id,
                            e.target.value as RefundStatus,
                            ref.ownerSettlementNote,
                          );
                          setBusyId(null);
                        }}
                        className="vz-input px-2.5 py-2 text-xs"
                      >
                        <option value="requested">Requested</option>
                        <option value="under_review">Under Review</option>
                        <option value="approved">Approved</option>
                        <option value="awaiting_owner_payment">Awaiting Owner Payment</option>
                        <option value="processing">Processing</option>
                        <option value="completed">Completed</option>
                        <option value="failed">Failed</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  if (activeSubTab === 'restrictions') {
    const receiptCount = bookings.filter((b) => Boolean(b.receipt)).length;
    const checkinCount = bookings.filter((b) => Boolean(b.checkedInAt)).length;
    const dualCompletedCount = bookings.filter((b) => b.status === 'completed').length;

    return (
      <section className="mx-auto max-w-6xl px-4 sm:px-8 py-6 pb-24 space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#f5c04a]">
            Accountability &amp; Platform Safeguards
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
            Owner Standings, Violations &amp; Verification Telemetry
          </h1>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="vz-card rounded-2xl p-4">
            <span className="text-xs text-[#848ab0] inline-flex items-center gap-1">
              <FileCheck2 className="h-3.5 w-3.5 text-[#f5c04a]" />
              Issued Receipts
            </span>
            <p className="font-mono-num text-2xl font-bold text-white mt-1">{receiptCount}</p>
          </div>
          <div className="vz-card rounded-2xl p-4">
            <span className="text-xs text-[#848ab0] inline-flex items-center gap-1">
              <QrCode className="h-3.5 w-3.5 text-[#f5c04a]" />
              QR Check-Ins Logged
            </span>
            <p className="font-mono-num text-2xl font-bold text-emerald-400 mt-1">{checkinCount}</p>
          </div>
          <div className="vz-card rounded-2xl p-4">
            <span className="text-xs text-[#848ab0]">Dual Completions</span>
            <p className="font-mono-num text-2xl font-bold text-white mt-1">{dualCompletedCount}</p>
          </div>
          <div className="vz-card rounded-2xl p-4">
            <span className="text-xs text-[#848ab0]">Active Restrictions</span>
            <p className="font-mono-num text-2xl font-bold text-red-400 mt-1">
              {accountRestrictions.filter((r) => r.active).length}
            </p>
          </div>
        </div>

        {actionError && (
          <div role="alert" className="rounded-xl border border-red-400/35 bg-red-500/15 px-4 py-3 text-xs text-red-200">
            {actionError}
          </div>
        )}
        {actionSuccess && (
          <div role="alert" className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-3 text-xs text-emerald-200">
            {actionSuccess}
          </div>
        )}

        <div className="vz-card rounded-2xl p-5 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">Owner Account Standings</h2>
          <div className="divide-y divide-white/10">
            {ownerDirectory.map((owner) => (
              <div key={owner.ownerId} className="py-4 first:pt-0 last:pb-0 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-bold text-white">{owner.ownerName}</span>
                    <span className="text-[#848ab0]"> · {owner.venuesCount} centre(s) · </span>
                    <span className="font-mono-num text-[#f5c04a]">{owner.strikes} strikes</span>
                  </div>
                  <span
                    className={`font-semibold uppercase ${
                      owner.standing === 'active'
                        ? 'text-emerald-400'
                        : owner.standing === 'restricted'
                          ? 'text-amber-300'
                          : 'text-red-400'
                    }`}
                  >
                    {owner.standing}
                  </span>
                </div>
                {owner.reason && <p className="text-[#c5cae3]">{owner.reason}</p>}
                {onUpdateOwnerRestriction && (
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={ownerStandReason[owner.ownerId] || ''}
                      onChange={(e) =>
                        setOwnerStandReason((prev) => ({ ...prev, [owner.ownerId]: e.target.value }))
                      }
                      placeholder="Audit reason for standing update..."
                      className="vz-input flex-1 min-h-[36px] px-3 text-xs"
                    />
                    {(['active', 'restricted', 'suspended'] as OwnerAccountStanding[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busyId === `${owner.ownerId}-${st}` || owner.standing === st}
                        onClick={async () => {
                          setBusyId(`${owner.ownerId}-${st}`);
                          setActionError('');
                          const res = await onUpdateOwnerRestriction(
                            owner.ownerId,
                            st,
                            ownerStandReason[owner.ownerId] ||
                              `Administrator updated owner standing to ${st}.`,
                          );
                          setBusyId(null);
                          if (!res.ok) setActionError(res.error || 'Could not update owner standing.');
                          else setActionSuccess(`${owner.ownerName} standing updated to ${st}.`);
                        }}
                        className={`min-h-[36px] rounded-lg px-3 font-semibold capitalize disabled:opacity-40 ${
                          st === 'active'
                            ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                            : st === 'restricted'
                              ? 'border border-amber-500/40 bg-amber-500/10 text-amber-200'
                              : 'border border-red-500/40 bg-red-500/10 text-red-300'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {ownerViolations.length > 0 && (
          <div className="vz-card rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-red-400" />
              <span>Recorded Owner Violations</span>
            </h2>
            <div className="divide-y divide-white/10 text-xs">
              {ownerViolations.map((vio) => (
                <div key={vio.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white">
                      {vio.ownerName} · {vio.violationType.replace(/_/g, ' ')}
                    </p>
                    <p className="text-[#c5cae3] mt-0.5">{vio.summary}</p>
                  </div>
                  <span className="font-mono-num text-red-400 font-semibold">
                    +{vio.strikePoints} strike(s)
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  if (activeSubTab === 'disputes') {
    return (
      <section className="mx-auto max-w-6xl px-4 sm:px-8 py-6 pb-24 space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#f5c04a]">
            Escrow & Payment Evidence
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
            Disputes & Receipt Verification
          </h1>
        </div>

        {actionError && (
          <div role="alert" className="rounded-xl border border-red-400/35 bg-red-500/15 px-4 py-3 text-xs text-red-200">
            {actionError}
          </div>
        )}

        {disputedBookings.length === 0 ? (
          <div className="vz-card rounded-2xl p-10 text-center">
            <ShieldCheck className="mx-auto h-10 w-10 text-emerald-400 mb-3" />
            <h2 className="font-display text-xl font-semibold text-white">
              Zero active disputes
            </h2>
            <p className="mt-2 text-sm text-[#c5cae3]">
              All uploaded Mobile Money and bank payment proofs are currently reconciled.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {disputedBookings.map((b) => (
              <div
                key={b.id}
                className="vz-card rounded-2xl border-red-500/35 p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">{b.venueName}</h2>
                    <p className="text-xs text-[#c5cae3]">
                      Booker: {b.bookerName} · Date:{' '}
                      <span className="font-mono-num">{b.eventDate}</span>
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-red-400">Disputed</span>
                </div>

                <p className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-200">
                  Reason: {b.disputeReason || 'Payment proof requires verification.'}
                </p>

                {b.proofImage && (
                  <img
                    src={b.proofImage}
                    alt={`Disputed proof ${b.paymentReference}`}
                    referrerPolicy="no-referrer"
                    className="max-h-48 w-full rounded-xl object-contain bg-[#0a0b1e] border border-white/10"
                  />
                )}

                <input
                  type="text"
                  value={disputeNotes[b.id] || ''}
                  onChange={(e) =>
                    setDisputeNotes((prev) => ({ ...prev, [b.id]: e.target.value }))
                  }
                  placeholder="Resolution note for audit log..."
                  className="vz-input w-full min-h-[42px] px-3 text-xs"
                />

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={busyId === b.id}
                    onClick={() =>
                      void handleDisputeDecision(
                        b.id,
                        'confirmed',
                        disputeNotes[b.id] || 'Payment verified against evidence; date locked.',
                      )
                    }
                    className="flex-1 min-h-[42px] rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-[#0a0b1e] hover:bg-emerald-400 disabled:opacity-60"
                  >
                    Approve Payment & Lock Date
                  </button>
                  <button
                    type="button"
                    disabled={busyId === b.id}
                    onClick={() =>
                      void handleDisputeDecision(
                        b.id,
                        'rejected',
                        disputeNotes[b.id] || 'Invalid payment evidence; date released.',
                      )
                    }
                    className="flex-1 min-h-[42px] rounded-xl border border-red-500/40 bg-red-500/10 px-4 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-60"
                  >
                    Reject & Release Date
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  if (activeSubTab === 'listings') {
    return (
      <section className="mx-auto max-w-6xl px-4 sm:px-8 py-6 pb-24 space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#f5c04a]">
            Platform Directory
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
            All Centres, Owners & Subscriptions
          </h1>
        </div>

        <div className="vz-card overflow-x-auto rounded-2xl">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 bg-[#0d0f27] text-[#848ab0]">
              <tr>
                <th className="px-4 py-3.5 font-semibold">Event Centre</th>
                <th className="px-4 py-3.5 font-semibold">Location</th>
                <th className="px-4 py-3.5 font-semibold">Owner</th>
                <th className="px-4 py-3.5 font-semibold text-right">Booking Fee</th>
                <th className="px-4 py-3.5 font-semibold">Status</th>
                <th className="px-4 py-3.5 font-semibold">Standing</th>
                <th className="px-4 py-3.5 font-semibold">Subscription</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 text-white">
              {venues.map((v) => {
                const sub = subscriptions.find((s) => s.ownerId === v.ownerId);
                return (
                  <tr key={v.id} className="hover:bg-white/[0.03]">
                    <td className="px-4 py-3.5 font-semibold">{v.name}</td>
                    <td className="px-4 py-3.5 text-[#c5cae3]">
                      {v.city}, {v.country}
                    </td>
                    <td className="px-4 py-3.5 text-[#c5cae3]">{v.ownerName}</td>
                    <td className="px-4 py-3.5 text-right font-mono-num text-[#f5c04a]">
                      {formatMoney(v.bookingCharge, v.currency)}
                    </td>
                    <td className="px-4 py-3.5 capitalize font-semibold">
                      <span
                        className={
                          v.status === 'approved'
                            ? 'text-emerald-400'
                            : v.status === 'pending_approval'
                              ? 'text-[#f5c04a]'
                              : 'text-red-400'
                        }
                      >
                        {v.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 capitalize font-semibold">
                      <span
                        className={
                          !v.accountStanding || v.accountStanding === 'active'
                            ? 'text-emerald-400'
                            : v.accountStanding === 'restricted'
                              ? 'text-amber-300'
                              : 'text-red-400'
                        }
                      >
                        {v.accountStanding || 'active'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-[#c5cae3]">
                      {sub?.plan === 'super_package' ? 'Super (15 mo)' : '14-Day Trial / 10%'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  if (activeSubTab === 'audit') {
    return (
      <section className="mx-auto max-w-5xl px-4 sm:px-8 py-6 pb-24 space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#f5c04a]">
            Security & Compliance
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
            Administrator Audit Log
          </h1>
        </div>

        <div className="vz-card rounded-2xl divide-y divide-white/10">
          {auditLogs.map((entry) => (
            <div
              key={entry.id}
              className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono-num font-semibold text-[#f5c04a]">{entry.action}</span>
                  <span className="text-[#848ab0]">·</span>
                  <span className="font-semibold text-white">{entry.target}</span>
                  <span className="text-[#848ab0]">by {entry.actor}</span>
                </div>
                <p className="mt-1 text-xs text-[#c5cae3]">{entry.detail}</p>
              </div>
              <span className="font-mono-num text-[11px] text-[#848ab0] shrink-0">
                {new Date(entry.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </section>
    );
  }

  // ============================================================================
  // DEFAULT SUB-TAB: PENDING APPROVALS & VERIFICATION BOT REPORTS
  // ============================================================================
  return (
    <section className="mx-auto max-w-6xl px-4 sm:px-8 py-6 pb-24 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#f5c04a]">
            Administration & Bot Moderation
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
            Pending Centre Approvals ({pendingVenues.length})
          </h1>
        </div>
        <span className="font-mono-num text-xs text-[#848ab0]">
          {venues.filter((v) => v.status === 'approved').length} live centres
        </span>
      </div>

      {actionError && (
        <div role="alert" className="rounded-xl border border-red-400/35 bg-red-500/15 px-4 py-3 text-xs text-red-200">
          {actionError}
        </div>
      )}

      {pendingVenues.length === 0 ? (
        <div className="vz-card rounded-2xl p-10 text-center">
          <FileCheck className="mx-auto h-10 w-10 text-emerald-400 mb-3" />
          <h2 className="font-display text-xl font-semibold text-white">Approval queue clear</h2>
          <p className="mt-2 text-sm text-[#c5cae3]">
            Every submitted event centre has been reviewed.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {pendingVenues.map((venue) => (
            <div
              key={venue.id}
              className="vz-card rounded-2xl p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6"
            >
              <div className="lg:col-span-4 space-y-3">
                <VenueSlideshow
                  photos={normalizeVenuePhotos(venue)}
                  theme={venue.visualTheme}
                  venueName={venue.name}
                  variant="card"
                  className="h-44 w-full rounded-xl border border-white/10"
                />
                <div className="text-xs text-[#c5cae3] space-y-1">
                  <p className="font-semibold text-white">{venue.address}</p>
                  <p>
                    {venue.city}, {venue.region}, {venue.country}
                  </p>
                  <p className="font-mono-num text-[#f5c04a]">
                    {formatMoney(venue.bookingCharge, venue.currency)} · Cap {venue.capacity}
                  </p>
                </div>
              </div>

              <div className="lg:col-span-8 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-white">{venue.name}</h2>
                    <p className="text-xs text-[#848ab0]">
                      Submitted by {venue.ownerName} ({venue.planningContact.phone})
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      venue.botReport.recommendation === 'recommend_approval'
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }`}
                  >
                    <Bot className="h-4 w-4" />
                    {venue.botReport.recommendation === 'recommend_approval'
                      ? 'Bot Recommends Approval'
                      : 'Bot Flagged for Review'}
                  </span>
                </div>

                <p className="text-sm text-[#c5cae3]">{venue.description}</p>

                {/* Verification Bot 4-Check Breakdown */}
                <div className="vz-well rounded-xl p-4 space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#f5c04a]">
                    Automated Verification Bot Pre-Check
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {venue.botReport.checks.map((chk) => (
                      <div key={chk.label} className="flex items-start gap-2 text-xs">
                        {chk.passed ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p className="font-medium text-white">{chk.label}</p>
                          <p className="text-[11px] text-[#848ab0]">{chk.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Admin Decision Controls */}
                <div className="space-y-3 pt-2 border-t border-white/10">
                  <input
                    type="text"
                    value={adminNotes[venue.id] || ''}
                    onChange={(e) =>
                      setAdminNotes((prev) => ({ ...prev, [venue.id]: e.target.value }))
                    }
                    placeholder="Optional note to centre owner (required when requesting changes or rejecting)..."
                    className="vz-input w-full min-h-[42px] px-3.5 text-xs"
                  />
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={busyId === venue.id}
                      onClick={() =>
                        void handleVenueDecision(
                          venue.id,
                          'approved',
                          adminNotes[venue.id] || 'All verification requirements satisfied.',
                        )
                      }
                      className="vz-btn-primary min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-5 text-xs disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Approve Listing</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === venue.id}
                      onClick={() =>
                        void handleVenueDecision(
                          venue.id,
                          'changes_requested',
                          adminNotes[venue.id] || 'Please upload clearer exterior photography.',
                        )
                      }
                      className="min-h-[44px] rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-60"
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      disabled={busyId === venue.id}
                      onClick={() =>
                        void handleVenueDecision(
                          venue.id,
                          'rejected',
                          adminNotes[venue.id] || 'Listing did not meet verification criteria.',
                        )
                      }
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-60"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
