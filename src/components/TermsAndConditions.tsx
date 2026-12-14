import React, { useEffect } from 'react';
import { ArrowLeft, X } from 'lucide-react';

export interface TermsSection {
  number: string;
  title: string;
  summary: string;
  clauses: string[];
}

export const TERMS_EFFECTIVE_DATE = 'December 6, 2026';

export const VENUZA_TERMS_SECTIONS: TermsSection[] = [
  {
    number: '01',
    title: 'Acceptance of Terms & Platform Scope',
    summary:
      'These Terms & Conditions govern access to and use of the Venuza website, mobile web experience, 3D entrance showcase, and all booking, listing, and administrative tools.',
    clauses: [
      'By creating an account, signing in, browsing event centres, submitting a venue listing, or initiating a booking payment on Venuza, you agree to be bound by these Terms & Conditions.',
      'Venuza operates as a multi-role venue discovery, scheduling, verification, and booking facilitation platform connecting Event Bookers, Event Centre Owners, and Platform Administrators.',
      'Access to the Demo Preview mode is provided strictly on a read-only basis with illustrative venue photography and sample records; actions performed in Demo Preview are not saved and do not create legally binding reservations.',
    ],
  },
  {
    number: '02',
    title: 'User Accounts, Authentication & Role Access',
    summary:
      'Users may register and sign in using Google authentication, Email and Password, or a One-Time Email Verification Code / Link.',
    clauses: [
      'You are responsible for maintaining the accuracy of your profile information (name, email address, and contact phone number) and safeguarding access to your email inbox and sign-in credentials.',
      'Every account starts with Booker privileges. Users who register or manage an event space may activate Centre Owner tools to list venues, manage calendars, update pricing, and review payment proofs.',
      'Administrator access is restricted to authorized Venuza review personnel responsible for venue approvals, audit logging, and payment dispute adjudication.',
      'Venuza reserves the right to suspend or restrict accounts involved in misrepresentation, fraudulent payment receipts, unauthorized scraping, or repeated policy violations.',
    ],
  },
  {
    number: '03',
    title: 'Venue Listings, Verification Bot & Admin Approval',
    summary:
      'All event centres submitted by Centre Owners must reflect truthful specifications, real pricing, and accurate location data.',
    clauses: [
      'Centre Owners must supply accurate capacity figures, supported event categories (Conferences, Shows, Weddings, Parties), facilities, daily booking charges, settlement details, street address, map pin coordinates, and authentic venue photography.',
      'Every new listing is scanned by the automated VENUZA Verification Bot across four checks: profile and contact completeness, geolocation accuracy, media integrity, and duplicate listing detection.',
      'Passing the automated pre-check does not automatically publish a listing. Website Administrators review each submission and may mark it as Approved, Changes Requested, or Rejected.',
      'By uploading venue photos, Centre Owners confirm they own or hold commercial rights to display those images and grant Venuza a non-exclusive license to showcase them across discovery feeds and slideshows.',
    ],
  },
  {
    number: '04',
    title: 'Bookings, Live Calendars & Double-Booking Guard',
    summary:
      'Venuza enforces strict single-booking date and schedule locking so two confirmed events cannot occupy the same venue with overlapping setup or cleanup windows.',
    clauses: [
      'Availability calendars distinguish open green dates from locked red dates. A venue slot becomes unavailable to other bookers once a payment reservation is pending, payment proof is uploaded, or a booking is confirmed.',
      'Centre Owners must keep blocked dates current in their Calendar Manager and cannot silently delete or override confirmed paid reservations.',
      'Any change to a confirmed booking requires an auditable reschedule or cancellation log entry through Venuza, with corresponding refund tracking where applicable.',
    ],
  },
  {
    number: '05',
    title: 'Non-Custodial Payment Verification & Digital Receipts',
    summary:
      'Venuza verifies payments sent directly to verified Centre Owner settlement accounts; Venuza does not hold customer funds in escrow custody.',
    clauses: [
      'Listed daily charges may be displayed in your selected display currency (GHS, USD, GBP, NGN, or EUR) using indicative conversion rates; settlement and verified checkout follow the venue listing currency.',
      'An uploaded payment screenshot alone is never sufficient to confirm a booking. Payment confirmation requires independent payment provider verification (e.g., Paystack webhook/callback) or confirmed owner/administrator ledger reconciliation.',
      'Upon verified payment, Venuza issues an official Verified Digital Payment Receipt showing the booking ID, venue, amount paid, outstanding balance, transaction reference, and confirmed event window, along with a unique event-day QR/check-in verification pass.',
      'Payment verification, booking date-lock verification, and event-day check-in/completion verification remain strictly separate evidence records.',
    ],
  },
  {
    number: '06',
    title: 'Event-Day Verification, Venue Failure Protection (Option D) & Refunds',
    summary:
      'Under Venuza’s Combined Protection Policy (Option D), a confirmed and paid booking is a binding commitment backed by incident reporting, account restrictions, refunds, and alternative venue support.',
    clauses: [
      'On event day, the Booker presents the Venuza QR/check-in code (`VNZ-XXXXXX`) for gate verification, followed by dual Booker and Owner event completion confirmation.',
      'If a Centre Owner fails to honor a confirmed paid booking (double-booking, denied access, unauthorized price hike, or unavailability), the Booker may immediately file a Booking Problem report with supporting evidence.',
      'Upon a confirmed-booking failure report, Venuza may temporarily restrict the Centre Owner’s privilege to accept new bookings while investigating under a 2-hour event-day owner response target, match comparable alternative venues, and require full refund plus documented replacement cost differences and agreed compensation where owner liability is established.',
      'Because Venuza does not hold funds in custody, refund orders establish verified owner settlement obligations tracked through Venuza’s refund and compensation ledger rather than promising automatic platform-funded payouts.',
    ],
  },
  {
    number: '07',
    title: 'Centre Owner Plans, Free Trial & Billing',
    summary:
      'Newly onboarded Centre Owners receive an introductory trial before transitioning to Standard monthly billing or the Super Package.',
    clauses: [
      'Every new Centre Owner account begins on the Standard Trial plan, providing 14 days of free trial listing access.',
      'Following the trial period, the Standard Plan carries a monthly platform fee equal to 10% of the venue’s listed booking charge.',
      'Centre Owners may opt into the Super Package, which covers 15 months upfront at the 10% monthly rate with an upfront 10% package discount and priority featured placement.',
    ],
  },
  {
    number: '08',
    title: 'Verified Reviews & Acceptable Content',
    summary:
      'Ratings and written venue reviews are restricted exclusively to Bookers with confirmed bookings at that venue.',
    clauses: [
      'Only authenticated Bookers holding a Confirmed booking record for a given venue may submit a star rating (1 to 5) and review for that venue.',
      'Reviews must reflect genuine first-hand event experience and must not contain defamatory, abusive, discriminatory, or misleading statements.',
    ],
  },
  {
    number: '09',
    title: 'Transactional Notifications & Privacy',
    summary:
      'Venuza processes account, booking, and verification data solely to operate bookings, fraud prevention, and transactional alerts.',
    clauses: [
      'Account credentials, booking records, and uploaded payment proofs are stored using access-controlled database and private storage policies.',
      'By using Venuza, you consent to receive essential transactional notifications (in-app alerts, confirmation emails, and optional SMS alerts where enabled) regarding booking requests, payment confirmations, and listing approvals.',
    ],
  },
  {
    number: '10',
    title: 'Owner Accountability, Limitation of Liability & Updates to Terms',
    summary:
      'Event Centre Owners remain independent venue operators directly accountable for honoring confirmed paid reservations, hospitality, safety, and event execution.',
    clauses: [
      'Venuza provides software infrastructure for venue discovery, schedule locking, non-custodial payment verification, check-in evidence, and dispute adjudication. Venuza does not own listed venues or hold booking funds in escrow custody.',
      'Confirmed policy violations, deliberate double-bookings, or bad-faith refusal of paid bookings incur violation strikes and may result in temporary booking restrictions or permanent account suspension.',
      'To the fullest extent permitted by applicable law, Venuza’s aggregate platform liability is limited to the platform fees received by Venuza for the specific transaction giving rise to the claim.',
      'We may update these Terms & Conditions as platform safeguards expand. Continued use of the Venuza website or app after an updated effective date constitutes acceptance of the revised terms.',
    ],
  },
];

interface TermsContentProps {
  onClose: () => void;
  closeLabel?: string;
  onAccept?: () => void;
  acceptLabel?: string;
}

const TermsBody: React.FC<TermsContentProps> = ({
  onClose,
  closeLabel = 'Back to Venuza',
  onAccept,
  acceptLabel = 'I Agree & Close',
}) => {
  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-8 py-8 pb-20">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="text-xs font-medium text-[#f5c04a]">
            Venuza Legal · Effective {TERMS_EFFECTIVE_DATE} · Website & App
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1.5 text-balance">
            Terms & Conditions
          </h1>
          <p className="mt-2 text-sm text-[#c5cae3] max-w-2xl leading-relaxed">
            Rules governing venue discovery, double-booking calendar protection, Paystack and Mobile Money
            payments, owner verification, and platform accounts across Venuza.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="vz-btn-secondary min-h-[42px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{closeLabel}</span>
        </button>
      </div>

      {/* Quick Section Index */}
      <nav
        aria-label="Terms sections"
        className="mb-8 rounded-2xl border border-white/10 bg-[#111827]/85 p-4 sm:p-5"
      >
        <p className="text-xs font-semibold text-white mb-3">Contents</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
          {VENUZA_TERMS_SECTIONS.map((sec) => (
            <a
              key={sec.number}
              href={`#vz-terms-${sec.number}`}
              className="text-[#c5cae3] hover:text-[#f5c04a] transition-colors truncate"
            >
              <span className="font-mono-num text-[#f5c04a] mr-2">{sec.number}.</span>
              {sec.title}
            </a>
          ))}
        </div>
      </nav>

      {/* Sections */}
      <div className="space-y-6">
        {VENUZA_TERMS_SECTIONS.map((sec) => (
          <article
            key={sec.number}
            id={`vz-terms-${sec.number}`}
            className="rounded-2xl border border-white/10 bg-[#111827] p-5 sm:p-7 space-y-3"
          >
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              <span className="font-mono-num text-[#f5c04a] mr-2.5 text-lg">{sec.number}.</span>
              {sec.title}
            </h2>
            <p className="text-sm font-medium text-[#e2e6f5] leading-relaxed">{sec.summary}</p>
            <ul className="space-y-2.5 pt-2 border-t border-white/10 text-sm text-[#c5cae3] leading-relaxed list-disc pl-5">
              {sec.clauses.map((clause, idx) => (
                <li key={idx}>{clause}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      <div className="mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#f5c04a]/30 bg-[#f5c04a]/10 p-5">
        <p className="text-xs sm:text-sm text-[#e7d8ac]">
          Questions about bookings, verification, or these Terms & Conditions can be raised through your Venuza
          workspace notifications or venue planning contact desk.
        </p>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onAccept ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="vz-btn-secondary min-h-[44px] rounded-xl px-4 py-2.5 text-xs whitespace-nowrap"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  onAccept();
                  onClose();
                }}
                className="vz-btn-primary min-h-[44px] rounded-xl px-5 py-2.5 text-xs whitespace-nowrap"
              >
                {acceptLabel}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="vz-btn-primary min-h-[44px] rounded-xl px-5 py-2.5 text-xs whitespace-nowrap"
            >
              Done Reading
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface TermsModalProps {
  open: boolean;
  onClose: () => void;
  onAccept?: () => void;
  acceptLabel?: string;
}

export const TermsModal: React.FC<TermsModalProps> = ({
  open,
  onClose,
  onAccept,
  acceptLabel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Venuza Terms and Conditions"
      className="fixed inset-0 z-50 overflow-y-auto bg-[#0a0b1e]/95 backdrop-blur-md"
    >
      <div className="sticky top-0 z-10 border-b border-white/10 bg-[#0a0b1e]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 sm:px-8 h-14">
          <span className="font-display text-base font-bold tracking-[0.2em] text-white">
            VENUZA
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Terms and Conditions"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-white/15 text-[#c5cae3] hover:text-white hover:border-[#f5c04a] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <TermsBody
        onClose={onClose}
        closeLabel="Close"
        onAccept={onAccept}
        acceptLabel={acceptLabel}
      />
    </div>
  );
};

export const TermsPage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  return (
    <div className="min-h-screen bg-[#0a0b1e] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0a0b1e]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 sm:px-8 h-14">
          <button
            type="button"
            onClick={onBack}
            className="font-display text-lg font-bold tracking-[0.2em] text-white hover:text-[#f5c04a] transition-colors"
          >
            VENUZA
          </button>
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] rounded-xl bg-[#f5c04a] px-4 py-2 text-xs font-semibold text-[#0a0b1e] hover:bg-[#ffd166] transition-colors whitespace-nowrap shrink-0"
          >
            Return to App
          </button>
        </div>
      </header>
      <TermsBody onClose={onBack} closeLabel="Return to App" />
    </div>
  );
};
