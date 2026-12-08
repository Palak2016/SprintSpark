import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AnimatePresence,
  motion,
  useInView,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from 'motion/react';
import {
  IconLandingActivity,
  IconLandingArrowDownRight,
  IconLandingArrowRight,
  IconLandingCheckCircle2,
  IconLandingChevronDown,
  IconLandingExampleRecovery,
  IconLandingMoveUpRight,
  IconLandingPreviewRisk,
  IconLandingTrustAccess,
  IconLandingTrustSignals,
  IconLandingTrustValidation,
  IconLandingUsers,
  IconLandingGauge,
  IconLandingClipboardCheck,
  IconAlertCircle,
} from '../icons';
import { Navbar } from '../components/common/Navbar';
import { Footer } from '../components/common/Footer';
import { Logo } from '../components/common/Logo';
import { InstallAppButton } from '../components/common/InstallAppButton';
import { useAuth } from '../context/AuthContext';

/*
 * Motion rules for this page: things move only to show a change of state
 * (a task getting blocked, a score moving, a plan being approved), or to
 * bring a section in once. No blur, no looping decoration.
 * Previews mirror real app screens: Overview, Tasks Board, Risk
 * Intelligence, Recovery Plans and Team & Capacity.
 */

/* ------------------------------------------------------------------ */
/* Shared                                                              */
/* ------------------------------------------------------------------ */

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.5, delay, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  return (
    <Reveal className="max-w-2xl">
      <p className="font-mono text-xs font-medium text-[var(--ui-accent)]">{eyebrow}</p>
      <h2 className="mt-2 text-2xl font-medium leading-[1.15] tracking-[-0.02em] text-[var(--ui-text)] sm:text-[2rem]">
        {title}
      </h2>
      {description && (
        <p className="mt-3 text-sm leading-6 text-[var(--ui-muted)] sm:text-base sm:leading-7">{description}</p>
      )}
    </Reveal>
  );
}

/** Counts towards a number so changes read as movement, not a swap */
function useTweenedNumber(target: number, disabled: boolean | null, duration = 650) {
  const [value, setValue] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    if (disabled) {
      current.current = target;
      setValue(target);
      return;
    }
    const from = current.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const next = Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3)));
      current.current = next;
      setValue(next);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, disabled, duration]);

  return value;
}


/** Runs a phase loop while the element is on screen and not hovered */
function usePhaseLoop(count: number, durations: number[]) {
  const reduceMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.25 });
  const [phase, setPhase] = useState(0);
  const [paused, setPaused] = useState(false);
  const [manual, setManual] = useState(false);
  const running = !reduceMotion && inView && !paused && !manual;
  const durationsRef = useRef(durations);
  durationsRef.current = durations;

  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(
      () => setPhase((p) => (p + 1) % count),
      durationsRef.current[phase] ?? 4000,
    );
    return () => window.clearTimeout(id);
  }, [running, phase, count]);

  return {
    ref,
    phase,
    running,
    setPhase: (p: number) => {
      setManual(true);
      setPhase(p);
    },
    hoverProps: {
      onMouseEnter: () => setPaused(true),
      onMouseLeave: () => setPaused(false),
    },
  };
}



/* ------------------------------------------------------------------ */
/* Hero: project card playing one blocker through to recovery          */
/* ------------------------------------------------------------------ */

type HeroTone = 'success' | 'danger' | 'warning' | 'accent';

const toneText: Record<HeroTone, string> = {
  success: 'text-[var(--ui-success)]',
  danger: 'text-[var(--ui-danger)]',
  warning: 'text-[var(--ui-warning)]',
  accent: 'text-[var(--ui-accent-ink)]',
};
const toneBg: Record<HeroTone, string> = {
  success: 'bg-[var(--ui-success-bg)]',
  danger: 'bg-[var(--ui-danger-bg)]',
  warning: 'bg-[var(--ui-warning-bg)]',
  accent: 'bg-[var(--ui-accent-soft)]',
};
const toneDot: Record<HeroTone, string> = {
  success: 'bg-[var(--ui-success)]',
  danger: 'bg-[var(--ui-danger)]',
  warning: 'bg-[var(--ui-warning)]',
  accent: 'bg-[var(--ui-accent)]',
};

const heroPhases: {
  pill: string;
  pillTone: HeroTone;
  completion: number;
  open: number;
  blockers: number;
  alert: { tone: HeroTone; title: string; text: string };
  badge: string;
  proposal: string;
  footer: string;
  insight: string;
}[] = [
  {
    pill: 'On track',
    pillTone: 'success',
    completion: 62,
    open: 6,
    blockers: 0,
    alert: { tone: 'success', title: 'Delivery on schedule', text: 'All tasks are reporting progress against plan.' },
    badge: 'Idle',
    proposal: 'No recovery needed. WorkPilot keeps checking daily updates for new risk.',
    footer: 'Nothing to review',
    insight: 'No blockers reported',
  },
  {
    pill: 'High risk',
    pillTone: 'danger',
    completion: 64,
    open: 5,
    blockers: 1,
    alert: { tone: 'danger', title: 'Delivery risk detected', text: 'A blocked prerequisite may delay a critical downstream task.' },
    badge: 'Drafting',
    proposal: 'Comparing team capacity, dependencies and milestone dates…',
    footer: 'Risk score 14 → 58',
    insight: 'Blocker identified',
  },
  {
    pill: 'High risk',
    pillTone: 'danger',
    completion: 64,
    open: 5,
    blockers: 1,
    alert: { tone: 'danger', title: 'Delivery risk detected', text: 'A blocked prerequisite may delay a critical downstream task.' },
    badge: 'Draft',
    proposal: 'Resolve the upstream blocker, assess available capacity, and review milestone impact.',
    footer: 'Manager approval required',
    insight: '3 recovery actions ready',
  },
  {
    pill: 'Recovering',
    pillTone: 'warning',
    completion: 68,
    open: 5,
    blockers: 1,
    alert: { tone: 'accent', title: 'Recovery plan applied', text: 'TASK-5 reassigned to Elena · TASK-4 due date moved to 20 Dec.' },
    badge: 'Approved',
    proposal: 'Resolve the upstream blocker, assess available capacity, and review milestone impact.',
    footer: 'Approved by Ava Patel',
    insight: 'Risk down to 34/100',
  },
];

function SparkMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
      <path d="M8 1.5 9.3 6.7 14.5 8 9.3 9.3 8 14.5 6.7 9.3 1.5 8 6.7 6.7Z" />
      <path d="M13 1.5 13.5 3.5 15.5 4 13.5 4.5 13 6.5 12.5 4.5 10.5 4 12.5 3.5Z" opacity=".6" />
    </svg>
  );
}

function MetricCard({
  label,
  value,
  pad = 2,
  suffix = '',
  fill,
  barTone,
  delay,
}: {
  label: string;
  value: number;
  pad?: number;
  suffix?: string;
  fill: number;
  barTone: string;
  delay: number;
}) {
  const reduceMotion = useReducedMotion();
  const shown = useTweenedNumber(value, reduceMotion);
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: EASE }}
      className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-raised)] p-3 sm:p-4"
    >
      <p className="truncate text-[9px] font-medium uppercase tracking-[0.06em] text-[var(--ui-muted)] sm:text-[10px]">{label}</p>
      <p className="mt-1.5 text-2xl font-medium tabular-nums tracking-[-0.02em] text-[var(--ui-text)] sm:text-[1.75rem]">
        {suffix ? shown : String(shown).padStart(pad, '0')}
        {suffix}
      </p>
      <div className="mt-2 h-1 w-3/4 overflow-hidden rounded-full bg-[var(--ui-surface-sunken)]">
        <motion.div
          className={`h-full w-full origin-left rounded-full ${barTone}`}
          initial={reduceMotion ? false : { scaleX: 0 }}
          animate={{ scaleX: fill }}
          transition={{ duration: 0.6, ease: EASE }}
        />
      </div>
    </motion.div>
  );
}

function FloatingChip({
  icon,
  title,
  text,
  className,
  delay,
  drift,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  className: string;
  delay: number;
  drift: number;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.96 }}
      animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: [0, drift, 0], scale: 1 }}
      transition={{
        opacity: { duration: 0.4, delay },
        scale: { duration: 0.4, delay, ease: EASE },
        y: { duration: 6, delay: delay + 0.4, repeat: Infinity, ease: 'easeInOut' },
      }}
      className={`absolute z-10 hidden items-center gap-2.5 rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] py-2.5 pl-3 pr-4 shadow-[var(--shadow-popover)] sm:flex ${className}`}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--ui-surface-raised)] text-[var(--ui-muted)]">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-medium text-[var(--ui-text)]">{title}</span>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={text}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
            className="block whitespace-nowrap text-[11px] text-[var(--ui-muted)]"
          >
            {text}
          </motion.span>
        </AnimatePresence>
      </span>
    </motion.div>
  );
}

function DeliveryRoomDemo() {
  const reduceMotion = useReducedMotion();
  const { ref, phase, setPhase, hoverProps } = usePhaseLoop(heroPhases.length, [3200, 3400, 3200, 3800]);
  const state = heroPhases[phase];

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: 0.15, ease: EASE }}
      className="relative mx-auto w-full min-w-0 max-w-[560px] sm:px-6"
    >
      <FloatingChip
        icon={<SparkMark className="h-3.5 w-3.5" />}
        title="AI insight"
        text={state.insight}
        className="-left-1 top-14 xl:-left-8"
        delay={0.6}
        drift={-5}
      />
      <FloatingChip
        icon={<IconLandingGauge className="h-3.5 w-3.5" strokeWidth={1.75} />}
        title="Project health"
        text={phase === 0 ? 'Monitoring signals' : phase === 3 ? 'Recovering' : 'Needs attention'}
        className="-right-1 bottom-24 xl:-right-6"
        delay={0.8}
        drift={5}
      />

      {/* Outer frame */}
      <div
        ref={ref}
        {...hoverProps}
        className="rounded-[22px] border border-[var(--ui-border)] bg-[var(--ui-canvas)] p-1.5 shadow-[var(--shadow-card)] sm:p-2"
      >
        <div className="overflow-hidden rounded-2xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)]">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-[var(--ui-border)] px-4 py-4 sm:px-5">
            <div className="min-w-0">
              <Logo size="md" />
              <p className="mt-1 pl-[42px] text-[11px] text-[var(--ui-subtle)]">Project intelligence</p>
            </div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={state.pill}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.25, ease: EASE }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.04em] ${toneBg[state.pillTone]} ${toneText[state.pillTone]}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${toneDot[state.pillTone]}`} />
                {state.pill}
              </motion.span>
            </AnimatePresence>
          </div>

          <div className="space-y-3 p-3 sm:space-y-4 sm:p-5">
            {/* Metrics */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <MetricCard label="Completion" value={state.completion} suffix="%" fill={state.completion / 100} barTone="bg-[var(--ui-border-strong)]" delay={0.25} />
              <MetricCard label="Open tasks" value={state.open} fill={state.open / 10} barTone="bg-[var(--ui-accent)]" delay={0.32} />
              <MetricCard
                label="Blockers"
                value={state.blockers}
                fill={state.blockers ? 0.5 : 0.04}
                barTone="bg-[var(--ui-danger)]"
                delay={0.39}
              />
            </div>

            {/* Alert */}
            <motion.div
              layout={!reduceMotion}
              className={`rounded-xl border px-3.5 py-3 transition-colors duration-500 sm:px-4 sm:py-3.5 ${toneBg[state.alert.tone]} ${
                state.alert.tone === 'danger' ? 'border-[var(--ui-danger-border)]' : 'border-[var(--ui-border)]'
              }`}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={state.alert.title}
                  initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.25, ease: EASE }}
                  className="flex items-start gap-3"
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ui-surface)] ${toneText[state.alert.tone]}`}
                  >
                    {state.alert.tone === 'danger' ? (
                      <IconAlertCircle className="h-4 w-4" strokeWidth={1.75} />
                    ) : (
                      <IconLandingCheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ui-text)]">{state.alert.title}</p>
                    <p className="mt-0.5 text-xs leading-5 text-[var(--ui-muted)]">{state.alert.text}</p>
                  </div>
                </motion.div>
              </AnimatePresence>
            </motion.div>

            {/* Recovery proposal */}
            <div className="relative rounded-xl border border-[var(--ui-border)] px-3.5 py-3.5 sm:px-4 sm:py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <IconLandingClipboardCheck className="h-4 w-4 text-[var(--ui-muted)]" strokeWidth={1.75} />
                  <p className="text-sm font-medium text-[var(--ui-text)]">AI recovery proposal</p>
                </div>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={state.badge}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] ${
                      state.badge === 'Approved'
                        ? 'border-[var(--ui-success-border)] text-[var(--ui-success)]'
                        : 'border-[var(--ui-border-strong)] text-[var(--ui-muted)]'
                    }`}
                  >
                    {state.badge}
                  </motion.span>
                </AnimatePresence>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.p
                  key={state.proposal}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className="mt-2 min-h-[40px] text-xs leading-5 text-[var(--ui-muted)]"
                >
                  {state.proposal}
                </motion.p>
              </AnimatePresence>
              {phase === 1 && !reduceMotion && (
                <div className="mt-1 h-0.5 overflow-hidden rounded-full bg-[var(--ui-surface-sunken)]">
                  <motion.div
                    className="h-full w-1/3 rounded-full bg-[var(--ui-accent)]"
                    initial={{ x: '-100%' }}
                    animate={{ x: '300%' }}
                    transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                  />
                </div>
              )}
              <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--ui-border)] pt-3">
                <p className="text-[11px] text-[var(--ui-muted)]">{state.footer}</p>
                <motion.span
                  animate={phase === 2 && !reduceMotion ? { scale: [1, 1, 0.94, 1] } : { scale: 1 }}
                  transition={{ duration: 0.35, delay: phase === 2 ? 1.9 : 0, times: [0, 0.3, 0.6, 1] }}
                  className={`inline-flex h-8 shrink-0 items-center rounded-lg px-3 text-xs font-medium transition-colors duration-300 ${
                    phase === 2
                      ? 'bg-[var(--ui-accent-strong)] text-[var(--ui-accent-fg)]'
                      : phase === 3
                        ? 'bg-[var(--ui-success-bg)] text-[var(--ui-success)]'
                        : 'bg-[var(--ui-surface-raised)] text-[var(--ui-subtle)]'
                  }`}
                >
                  {phase === 3 ? 'Approved' : 'Review proposal'}
                </motion.span>
              </div>

              {/* Cursor that walks to the button and clicks */}
              <AnimatePresence>
                {phase === 2 && !reduceMotion && (
                  <motion.svg
                    key="cursor"
                    viewBox="0 0 16 20"
                    className="pointer-events-none absolute h-5 w-4 drop-shadow-sm"
                    style={{ right: 36, bottom: 10 }}
                    initial={{ opacity: 0, x: -140, y: -40 }}
                    animate={{ opacity: 1, x: 0, y: 0, scale: [1, 1, 0.85, 1] }}
                    exit={{ opacity: 0 }}
                    transition={{
                      opacity: { duration: 0.2, delay: 0.6 },
                      x: { duration: 1.1, delay: 0.6, ease: EASE },
                      y: { duration: 1.1, delay: 0.6, ease: EASE },
                      scale: { duration: 0.35, delay: 1.9, times: [0, 0.3, 0.6, 1] },
                    }}
                    aria-hidden="true"
                  >
                    <path
                      d="M1 1 L1 16 L5 12 L8 19 L10.5 18 L7.5 11 L13 11 Z"
                      fill="var(--ui-text)"
                      stroke="var(--ui-surface)"
                      strokeWidth="1.2"
                      strokeLinejoin="round"
                    />
                  </motion.svg>
                )}
              </AnimatePresence>
            </div>
          </div>

          <p className="border-t border-[var(--ui-border)] px-4 py-3 text-center text-[11px] text-[var(--ui-subtle)]">
            Illustrative sample data · Not live project metrics
          </p>
        </div>
      </div>

      {/* Step picker */}
      <div className="mt-3 flex justify-center gap-1.5" role="tablist" aria-label="Demo steps">
        {['On track', 'Blocker found', 'Plan drafted', 'Approved'].map((label, i) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={phase === i}
            aria-label={label}
            title={label}
            onClick={() => setPhase(i)}
            className="flex h-6 items-center px-0.5 focus-visible:outline-2 focus-visible:outline-[var(--ui-accent)]"
          >
            <span
              className={`block h-1.5 rounded-full transition-all duration-300 ${
                phase === i ? 'w-5 bg-[var(--ui-accent)]' : 'w-1.5 bg-[var(--ui-border-strong)] hover:bg-[var(--ui-subtle)]'
              }`}
            />
          </button>
        ))}
      </div>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/* Challenge: one small diagram per problem                            */
/* ------------------------------------------------------------------ */

function ScatteredDiagram({ play }: { play: boolean }) {
  const offsets = [28, -18, 40];
  return (
    <div className="flex h-12 flex-col justify-center gap-1.5" aria-hidden="true">
      {offsets.map((x, i) => (
        <motion.span
          key={i}
          className="block h-1.5 rounded-full bg-[var(--ui-border-strong)]"
          style={{ width: 64 - i * 10 }}
          initial={{ x, opacity: 0.5 }}
          animate={play ? { x: 0, opacity: 1, backgroundColor: 'var(--ui-accent)' } : { x, opacity: 0.5 }}
          transition={{ duration: 0.7, delay: 0.3 + i * 0.12, ease: EASE }}
        />
      ))}
    </div>
  );
}

function RiskDiagram({ play }: { play: boolean }) {
  return (
    <div className="relative flex h-12 items-center" aria-hidden="true">
      <span className="block h-1.5 w-full rounded-full bg-[var(--ui-surface-sunken)]" />
      <motion.span
        className="absolute left-0 h-1.5 rounded-full"
        initial={{ width: '0%', backgroundColor: 'var(--ui-accent)' }}
        animate={play ? { width: '86%', backgroundColor: ['var(--ui-accent)', 'var(--ui-accent)', 'var(--ui-danger)'] } : { width: '0%' }}
        transition={{ duration: 1.4, delay: 0.3, ease: 'easeInOut', backgroundColor: { duration: 1.4, delay: 0.3, times: [0, 0.75, 0.85] } }}
      />
      <span className="absolute left-[66%] top-2 h-8 w-px bg-[var(--ui-text)] opacity-40" />
      <span className="absolute left-[66%] top-0 -translate-x-1/2 font-mono text-[9px] text-[var(--ui-subtle)]">due</span>
    </div>
  );
}

function RebalanceDiagram({ play }: { play: boolean }) {
  return (
    <div className="flex h-12 flex-col justify-center gap-2" aria-hidden="true">
      {[
        ['MC', '92%', '62%'],
        ['ER', '34%', '58%'],
      ].map(([who, from, to], i) => (
        <div key={who} className="flex items-center gap-2">
          <span className="w-4 font-mono text-[9px] text-[var(--ui-subtle)]">{who}</span>
          <span className="relative h-1.5 flex-1 rounded-full bg-[var(--ui-surface-sunken)]">
            <motion.span
              className="absolute inset-y-0 left-0 rounded-full"
              initial={{ width: from, backgroundColor: i === 0 ? 'var(--ui-danger)' : 'var(--ui-accent)' }}
              animate={play ? { width: to, backgroundColor: 'var(--ui-accent)' } : { width: from }}
              transition={{ duration: 0.9, delay: 0.5, ease: EASE }}
            />
          </span>
        </div>
      ))}
    </div>
  );
}

const challenges = [
  {
    number: '01',
    title: 'Scattered updates',
    text: 'Bring progress, blockers and ownership into one view.',
    Diagram: ScatteredDiagram,
  },
  {
    number: '02',
    title: 'Hidden delivery risk',
    text: 'See schedule pressure and dependencies before they slip.',
    Diagram: RiskDiagram,
  },
  {
    number: '03',
    title: 'Slow recovery',
    text: 'Compare practical next steps with team capacity.',
    Diagram: RebalanceDiagram,
  },
];

function ChallengeItem({ item, index }: { item: (typeof challenges)[number]; index: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const { Diagram } = item;
  return (
    <Reveal delay={index * 0.08} className="w-[78%] shrink-0 snap-start sm:w-auto">
      <div ref={ref} className="border-t border-[var(--ui-border-strong)] pt-4">
        <Diagram play={inView || !!reduceMotion} />
        <p className="mt-4 font-mono text-[10px] text-[var(--ui-subtle)]">{item.number}</p>
        <h3 className="mt-1 text-sm font-medium text-[var(--ui-text)]">{item.title}</h3>
        <p className="mt-1.5 text-sm leading-6 text-[var(--ui-muted)]">{item.text}</p>
      </div>
    </Reveal>
  );
}

/* ------------------------------------------------------------------ */
/* Workflow: a line that draws through four app pages                  */
/* ------------------------------------------------------------------ */

const workflowSteps = [
  { page: 'Daily Updates', title: 'Capture updates', text: 'Tasks, blockers and availability.' },
  { page: 'Risk Intelligence', title: 'Surface risks', text: 'Signals with evidence to inspect.' },
  { page: 'Recovery Plans', title: 'Explore options', text: 'Review trade-offs and impact.' },
  { page: 'Activity History', title: 'Approve changes', text: 'Managers stay in control.' },
];

function WorkflowLine() {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const inView = useInView(ref, { once: true, amount: 0.3 });
  const play = inView || !!reduceMotion;
  const STEP = 0.35;

  return (
    <div ref={ref} className="relative mt-8">
      {/* Track: horizontal on large screens, vertical on phones */}
      <span className="absolute left-[5px] top-1.5 h-[calc(100%-12px)] w-px bg-[var(--ui-border)] lg:left-0 lg:top-[5px] lg:h-px lg:w-full" />
      <motion.span
        className="absolute left-[5px] top-1.5 hidden h-px w-full origin-left bg-[var(--ui-accent)] lg:top-[5px] lg:left-0 lg:block"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: play ? 1 : 0 }}
        transition={{ duration: STEP * 4, ease: 'linear', delay: 0.2 }}
      />
      <motion.span
        className="absolute left-[5px] top-1.5 h-[calc(100%-12px)] w-px origin-top bg-[var(--ui-accent)] lg:hidden"
        initial={{ scaleY: 0 }}
        animate={{ scaleY: play ? 1 : 0 }}
        transition={{ duration: STEP * 4, ease: 'linear', delay: 0.2 }}
      />

      <ol className="relative grid gap-6 lg:grid-cols-4 lg:gap-8">
        {workflowSteps.map((step, i) => (
          <li key={step.title} className="flex gap-4 lg:block">
            <motion.span
              className="relative mt-0.5 block h-[11px] w-[11px] shrink-0 rounded-full border-2 border-[var(--ui-border-strong)] bg-[var(--ui-canvas)]"
              animate={play ? { borderColor: 'var(--ui-accent)', backgroundColor: 'var(--ui-accent)' } : {}}
              transition={{ duration: 0.2, delay: 0.2 + STEP * i }}
            />
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={play ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.4, delay: 0.25 + STEP * i, ease: EASE }}
              className="lg:mt-4"
            >
              <p className="font-mono text-[10px] text-[var(--ui-subtle)]">{step.page}</p>
              <h3 className="mt-1 text-sm font-medium text-[var(--ui-text)]">{step.title}</h3>
              <p className="mt-1 text-sm leading-6 text-[var(--ui-muted)]">{step.text}</p>
            </motion.div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Capabilities: a list that drives a live preview                     */
/* ------------------------------------------------------------------ */

const capabilities = [
  {
    icon: IconLandingActivity,
    title: 'Project workspace',
    text: 'Tasks, milestones and ownership.',
    page: 'Tasks Board',
  },
  {
    icon: IconLandingPreviewRisk,
    title: 'Risk signals',
    text: 'Blockers, dependencies and schedule.',
    page: 'Risk Intelligence',
  },
  {
    icon: IconLandingExampleRecovery,
    title: 'Recovery planning',
    text: 'Suggested actions with clear impact.',
    page: 'Recovery Plans',
  },
  {
    icon: IconLandingUsers,
    title: 'Team capacity',
    text: 'Availability and leave-aware planning.',
    page: 'Team & Capacity',
  },
];

/* Capabilities: tiles sweep in, and scrolling moves the highlight */

const capabilityDetails = [
  ['Tasks, owners and due dates on one board', 'Dependencies link work that blocks other work', 'Daily updates move progress forward'],
  ['Five weighted factors, scored out of 100', 'Every rule names the tasks behind it', 'Missing data is flagged, never guessed'],
  ['Reassign, reschedule or escalate a blocker', 'Current and proposed schedule side by side', 'Nothing changes until a manager approves'],
  ['Approved leave reduces available hours', 'Overloaded people are easy to spot', 'Leave conflicts feed the risk score'],
];

function useIsWide() {
  const [wide, setWide] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1280px)').matches : false,
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1280px)');
    const onChange = () => setWide(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return wide;
}

function CapabilityTile({
  index,
  active,
  onActivate,
}: {
  index: number;
  active: boolean;
  onActivate: (i: number) => void;
}) {
  const reduceMotion = useReducedMotion();
  const cap = capabilities[index];
  const Icon = cap.icon;

  return (
    <motion.button
      type="button"
      onClick={() => onActivate(index)}
      aria-pressed={active}
      initial={reduceMotion ? false : { opacity: 0, x: index % 2 === 0 ? -48 : 48, y: 24, rotate: index % 2 === 0 ? -2 : 2 }}
      whileInView={{ opacity: 1, x: 0, y: 0, rotate: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ type: 'spring', stiffness: 90, damping: 16, mass: 0.8, delay: index * 0.09 }}
      className="group relative block w-full pt-5 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ui-accent)]"
    >
      {/* Top rule fills when this capability is the active one */}
      <span className="absolute inset-x-0 top-0 h-px bg-[var(--ui-border-strong)]" />
      <motion.span
        className="absolute inset-x-0 top-0 h-0.5 origin-left bg-[var(--ui-accent)]"
        initial={false}
        animate={{ scaleX: active ? 1 : 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.5, ease: EASE }}
      />

      <motion.div
        initial={false}
        animate={{ opacity: active ? 1 : 0.55 }}
        transition={{ duration: 0.3 }}
        className="group-hover:!opacity-100"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2.5">
            <span className="font-mono text-[11px] tabular-nums text-[var(--ui-subtle)]">0{index + 1}</span>
            <Icon
              className={`h-4 w-4 transition-colors duration-300 ${active ? 'text-[var(--ui-accent)]' : 'text-[var(--ui-subtle)]'}`}
              strokeWidth={1.75}
            />
          </span>
          <span className="font-mono text-[10px] text-[var(--ui-subtle)]">{cap.page}</span>
        </div>
        <h3 className="mt-3 text-base font-medium text-[var(--ui-text)]">{cap.title}</h3>
        <p className="mt-1 text-sm leading-6 text-[var(--ui-muted)]">{cap.text}</p>

        <AnimatePresence initial={false}>
          {active && (
            <motion.ul
              initial={reduceMotion ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
              transition={{ duration: 0.35, ease: EASE }}
              className="overflow-hidden"
            >
              {capabilityDetails[index].map((line, i) => (
                <motion.li
                  key={line}
                  initial={reduceMotion ? false : { opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.3, delay: 0.1 + i * 0.07, ease: EASE }}
                  className="flex gap-2 pt-2.5 text-sm leading-5 text-[var(--ui-text)] first:pt-4"
                >
                  <IconLandingCheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ui-accent)]" strokeWidth={1.75} />
                  {line}
                </motion.li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.button>
  );
}

function CapabilitySection() {
  const wide = useIsWide();
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: trackRef, offset: ['start start', 'end end'] });
  const { scrollYProgress: gridProgress } = useScroll({ target: gridRef, offset: ['start 0.8', 'end 0.45'] });
  const step = (p: number) => Math.min(capabilities.length - 1, Math.max(0, Math.floor(p * capabilities.length)));

  /* Wide screens: the section pins and scrolling steps through the four.
     Narrower screens: the highlight follows scroll progress through the grid. */
  useMotionValueEvent(scrollYProgress, 'change', (p) => {
    if (wide) setActive(step(p));
  });
  useMotionValueEvent(gridProgress, 'change', (p) => {
    if (!wide) setActive(step(p));
  });

  return (
    <div ref={trackRef} className="xl:h-[220vh]">
      <div className="xl:sticky xl:top-16 xl:flex xl:min-h-[calc(100vh-4rem)] xl:items-center">
        <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <SectionHeading
              eyebrow="Platform capabilities"
              title="Built for project delivery."
              description="A focused set of tools for planning, risk and follow-through."
            />
            {/* Progress through the four, wide screens only */}
            <div className="hidden items-center gap-3 xl:flex" aria-hidden="true">
              <span className="font-mono text-xs tabular-nums text-[var(--ui-subtle)]">
                0{active + 1} / 0{capabilities.length}
              </span>
              <span className="relative block h-0.5 w-32 overflow-hidden rounded-full bg-[var(--ui-surface-sunken)]">
                <motion.span
                  className="absolute inset-0 origin-left bg-[var(--ui-accent)]"
                  style={{ scaleX: scrollYProgress }}
                />
              </span>
            </div>
          </div>

          <div ref={gridRef} className="mt-10 grid grid-cols-1 gap-x-10 gap-y-8 sm:grid-cols-2 xl:grid-cols-4 xl:items-start">
            {capabilities.map((cap, i) => (
              <CapabilityTile
                key={cap.title}
                index={i}
                active={active === i}
                onActivate={setActive}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Content                                                             */
/* ------------------------------------------------------------------ */

const trust = [
  {
    icon: IconLandingTrustAccess,
    title: 'Access and approval',
    text: 'Server-checked permissions. Managers approve consequential changes.',
  },
  {
    icon: IconLandingTrustSignals,
    title: 'Transparent signals',
    text: 'Uses reported updates and work context, not device surveillance.',
  },
  {
    icon: IconLandingTrustValidation,
    title: 'Validated suggestions',
    text: 'Checks proposed changes and flags missing data instead of guessing.',
  },
];

const faqs = [
  {
    question: 'How does project risk detection work?',
    answer:
      'It scores schedule variance, blockers, dependencies and update freshness, then shows the tasks behind each signal.',
  },
  {
    question: 'What does the AI recovery planner do?',
    answer: 'It suggests and validates recovery actions, then shows a manager the schedule impact for review.',
  },
  {
    question: 'Can AI change a task without permission?',
    answer: 'No. Consequential changes require manager approval and are validated by the server.',
  },
  {
    question: 'Is my work being monitored?',
    answer: 'No. It uses reported updates and work context, not device surveillance.',
  },
];

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export const LandingPage = () => {
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const reduceMotion = useReducedMotion();
  const { user, homePath } = useAuth();
  const workspacePath = homePath;

  return (
    <main className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-text)]">
      <Navbar />

      {/* HERO */}
      <section className="border-b border-[var(--ui-border)]">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-5 pb-12 pt-10 sm:px-8 sm:pb-16 sm:pt-16 lg:pb-20 lg:pt-20 xl:grid-cols-[0.8fr_1.2fr] xl:gap-14">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE }}
            className="min-w-0"
          >
            <p className="font-mono text-xs font-medium text-[var(--ui-accent)]">Plan · detect · recover</p>
            <h1 className="mt-3 text-[2.25rem] font-medium leading-[1.06] tracking-[-0.03em] text-[var(--ui-text)] sm:text-5xl lg:text-[3.25rem]">
              See project risks before delays hit
            </h1>
            <p className="mt-4 max-w-lg text-base leading-7 text-[var(--ui-muted)]">
              Track progress, understand delivery risks, and review recovery plans in one workspace.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link to={user ? workspacePath : '/signup'} className="ui-btn-primary group h-11 whitespace-nowrap px-5">
                <span>{user ? 'Go to workspace' : 'Get started'}</span>
                <IconLandingArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" strokeWidth={1.75} />
              </Link>
              <a href="#features" className="ui-btn-secondary h-11 whitespace-nowrap px-5">
                Explore the platform
                <IconLandingArrowDownRight className="h-4 w-4 text-[var(--ui-subtle)]" strokeWidth={1.75} />
              </a>
              <InstallAppButton />
            </div>
          </motion.div>

          <DeliveryRoomDemo />
        </div>
      </section>

      {/* THE CHALLENGE */}
      <section className="border-b border-[var(--ui-border)] bg-[var(--ui-surface)] py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <SectionHeading
            eyebrow="The delivery challenge"
            title="Project delays rarely happen without warning."
            description="Bring updates, blockers and team capacity together before small issues become delivery delays."
          />
          <div className="-mx-5 mt-8 flex snap-x snap-mandatory scroll-px-5 gap-6 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-10 sm:overflow-visible sm:px-0">
            {challenges.map((item, index) => (
              <ChallengeItem key={item.number} item={item} index={index} />
            ))}
          </div>
        </div>
      </section>

      {/* WORKFLOW */}
      <section className="border-b border-[var(--ui-border)] py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <SectionHeading
            eyebrow="The workflow"
            title="From updates to clear decisions."
            description="Structured project signals, explainable risks and manager-reviewed actions."
          />
          <WorkflowLine />
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="scroll-mt-20 overflow-x-clip border-b border-[var(--ui-border)] bg-[var(--ui-surface)] py-12 sm:py-16">
        <span id="preview" className="block scroll-mt-20" aria-hidden="true" />
        <CapabilitySection />
      </section>

      {/* RESPONSIBLE AI */}
      <section id="security" className="scroll-mt-20 border-b border-[var(--ui-border)] py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <SectionHeading eyebrow="Built for trust" title="Useful AI. Human decisions." />
          <div className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-3">
            {trust.map((item, i) => {
              const Icon = item.icon;
              return (
                <Reveal key={item.title} delay={i * 0.08}>
                  <div className="group flex items-start gap-3">
                    <Icon
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ui-subtle)] transition-colors group-hover:text-[var(--ui-accent)]"
                      strokeWidth={1.75}
                    />
                    <div>
                      <h3 className="text-sm font-medium text-[var(--ui-text)]">{item.title}</h3>
                      <p className="mt-1 text-sm leading-6 text-[var(--ui-muted)]">{item.text}</p>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 border-b border-[var(--ui-border)] bg-[var(--ui-surface)] py-12 sm:py-16">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-5 sm:px-8 lg:grid-cols-[0.75fr_1.25fr] lg:gap-12">
          <SectionHeading eyebrow="FAQ" title="A few things to know" />
          <div className="divide-y divide-[var(--ui-border)] border-y border-[var(--ui-border)]">
            {faqs.map((faq, i) => {
              const isOpen = openFaq === i;
              const answerId = `faq-answer-${i}`;
              return (
                <div key={faq.question}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : i)}
                    aria-expanded={isOpen}
                    aria-controls={answerId}
                    className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-medium text-[var(--ui-text)] transition-colors hover:text-[var(--ui-accent-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)] sm:text-base"
                  >
                    <span>{faq.question}</span>
                    <IconLandingChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--ui-subtle)] transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                      strokeWidth={1.75}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        id={answerId}
                        initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={reduceMotion ? undefined : { height: 0, opacity: 0 }}
                        transition={{ duration: 0.2, ease: EASE }}
                        className="overflow-hidden"
                      >
                        <p className="pb-4 pr-8 text-sm leading-6 text-[var(--ui-muted)]">{faq.answer}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="py-12 sm:py-16">
        <Reveal className="mx-auto flex max-w-7xl flex-col gap-6 px-5 sm:px-8 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-2xl font-medium tracking-[-0.02em] text-[var(--ui-text)] sm:text-3xl">
              Plan smarter. Detect risks earlier. Recover faster.
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[var(--ui-muted)] sm:text-base">
              Bring your team’s work into one clear view.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link to={user ? workspacePath : '/signup'} className="ui-btn-primary group h-11 px-6">
              {user ? 'Go to workspace' : 'Get started'}
              <IconLandingArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" strokeWidth={1.75} />
            </Link>
            {!user && (
              <Link to="/login" className="ui-btn-secondary h-11 px-6">
                Sign in
                <IconLandingMoveUpRight className="h-4 w-4 text-[var(--ui-subtle)]" strokeWidth={1.75} />
              </Link>
            )}
          </div>
        </Reveal>
      </section>

      <Footer />
    </main>
  );
};

export default LandingPage;
