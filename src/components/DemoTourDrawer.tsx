import React from 'react';
import {
  ArrowRight,
  Bot,
  CalendarCheck,
  CheckCircle2,
  Compass,
  DoorOpen,
  FileCheck,
  Images,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { DemoScenarioId } from '../types/venuza';

interface DemoScenario {
  id: DemoScenarioId;
  index: string;
  roleLabel: string;
  title: string;
  summary: string;
  tryHint: string;
  icon: React.ReactNode;
}

const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'booker_slideshow',
    index: '01',
    roleLabel: 'Booker Experience',
    title: 'Multi-Photo Slideshow & Venue Tour',
    summary:
      'Inspect Aurum Grand Dome with its formally animated gallery, Interior/Exterior/Surroundings tabs, map pin, and verified reviews.',
    tryHint: 'Switch perspective tabs, drag slides, or open the fullscreen gallery.',
    icon: <Images className="h-4 w-4 text-[#f5c04a]" />,
  },
  {
    id: 'booker_checkout',
    index: '02',
    roleLabel: 'Booker Checkout',
    title: 'Availability Calendar & Payment Proof',
    summary:
      'Pick a selectable green date, view MoMo & bank settlement details, attach a sample receipt, and submit a live booking.',
    tryHint: 'Click "Attach sample receipt" and submit to test double-booking protection.',
    icon: <CalendarCheck className="h-4 w-4 text-emerald-400" />,
  },
  {
    id: 'owner_register_bot',
    index: '03',
    roleLabel: 'Centre Owner',
    title: '4-Step Listing & Verification Bot',
    summary:
      'Register a new centre with 1+ uploaded pictures, map coordinates, and watch the automated VENUZA Verification Bot run 4 live checks.',
    tryHint: 'Use "Prefill Sample Venue" on Step 1 to test the entire flow in seconds.',
    icon: <Bot className="h-4 w-4 text-[#f5c04a]" />,
  },
  {
    id: 'owner_proofs_calendar',
    index: '04',
    roleLabel: 'Centre Owner',
    title: 'Confirm Receipts & Lock Calendar Dates',
    summary:
      'Review incoming Mobile Money payment evidence from bookers, confirm receipt to lock the calendar date, or adjust daily rates.',
    tryHint: 'Confirm a pending receipt or open Calendar to toggle open/booked dates.',
    icon: <FileCheck className="h-4 w-4 text-[#f5c04a]" />,
  },
  {
    id: 'admin_moderation',
    index: '05',
    roleLabel: 'Website Admin',
    title: 'Admin Approvals, Disputes & Audit Log',
    summary:
      'Inspect Verification Bot scores on pending centres, approve or request changes, resolve payment disputes, and view the audit log.',
    tryHint: 'Approve the pending Kumasi listing to publish it straight to the Booker feed.',
    icon: <ShieldCheck className="h-4 w-4 text-[#f5c04a]" />,
  },
  {
    id: 'welcome_3d',
    index: '06',
    roleLabel: '3D Entrance',
    title: '3D Event Hall Entrance & Auth Gate',
    summary:
      'Return to the evening 3D architectural event hall entrance with mouse parallax, swinging doors, and account sign-in/registration.',
    tryHint: 'Hover over Sign In to watch the golden doors swing open and test Role Gate.',
    icon: <DoorOpen className="h-4 w-4 text-[#f5c04a]" />,
  },
];

interface DemoTourDrawerProps {
  open: boolean;
  activeScenario: DemoScenarioId | null;
  visitedScenarios: DemoScenarioId[];
  resetting: boolean;
  resetNotice: string;
  onClose: () => void;
  onSelectScenario: (id: DemoScenarioId) => void;
  onResetDemoData: () => void;
}

export const DemoTourDrawer: React.FC<DemoTourDrawerProps> = ({
  open,
  activeScenario,
  visitedScenarios,
  resetting,
  resetNotice,
  onClose,
  onSelectScenario,
  onResetDemoData,
}) => {
  if (!open) return null;

  const exploredCount = visitedScenarios.length;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 sm:px-8 pt-4">
      <section
        aria-label="Interactive feature demo explorer"
        className="vz-glass-panel rounded-2xl border-[#f5c04a]/40 p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#f5c04a]">
              <Compass className="h-3.5 w-3.5" />
              <span>Interactive Feature Demo</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num text-[#c5cae3]">
                {exploredCount}/{DEMO_SCENARIOS.length} explored
              </span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              Try Every Feature of VENUZA in One Click
            </h2>
            <p className="text-xs sm:text-sm text-[#c5cae3]">
              Jump directly to any live workflow below. Changes persist to the server so you can test bookings, bot checks, and approvals end-to-end.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={resetting}
              onClick={onResetDemoData}
              className="vz-btn-secondary min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RotateCcw className={`h-3.5 w-3.5 text-[#f5c04a] ${resetting ? 'animate-spin' : ''}`} />
              <span>{resetting ? 'Resetting...' : 'Reset Demo Data'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close feature demo panel"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-white/15 bg-[#0a0b1e] text-[#c5cae3] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {resetNotice && (
          <p className="rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-medium text-emerald-300">
            {resetNotice}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {DEMO_SCENARIOS.map((item) => {
            const isActive = activeScenario === item.id;
            const isVisited = visitedScenarios.includes(item.id);
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                  isActive
                    ? 'border-[#f5c04a] bg-[#0a0b1e]'
                    : 'border-white/10 bg-[#0d0f27] hover:border-white/25'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#c5cae3]">
                      {item.icon}
                      <span className="font-mono-num text-[#f5c04a]">{item.index}.</span>
                      <span>{item.roleLabel}</span>
                    </span>
                    {isVisited && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Tried</span>
                      </span>
                    )}
                  </div>

                  <h3 className="font-display text-base font-bold text-white">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#c5cae3] leading-relaxed">{item.summary}</p>
                  <p className="text-[11px] font-medium text-[#f5c04a]">{item.tryHint}</p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectScenario(item.id)}
                  className={`min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#f5c04a] text-[#0a0b1e] hover:bg-[#ffd269]'
                      : 'border border-white/15 bg-[#111827] text-white hover:border-[#f5c04a] hover:text-[#f5c04a]'
                  }`}
                >
                  <span>{isActive ? 'Re-open Feature' : 'Try Feature'}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
