import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { IconMinus, IconPlus } from './icons';
import { RunningHead } from './RunningHead';

/*
  Shared pieces in the yardage-book style: ruled sections on cream paper, printed capitals for
  labels and numbers, squarer corners, no shadows.
*/

type CardTone = 'rule' | 'box' | 'next' | 'cover';

/**
 * A section of the page.
 * - rule: a ruled-off section (the default)
 * - box: a ruled box, for forms and notes
 * - next: the one thing to do next (with a highlighted heading)
 * - cover: green, like the book's cover, for the stage and the honour board
 */
export function Card({ children, className = '', tone = 'rule' }: { children: ReactNode; className?: string; tone?: CardTone }) {
  if (tone === 'cover') {
    return (
      <section className={`rounded-[4px] bg-course p-1.5 text-paper ${className}`}>
        <div className="rounded-[2px] border border-gold/60 p-3">{children}</div>
      </section>
    );
  }
  const look = {
    rule: 'border-t-[1.5px] border-ink pt-3',
    box: 'rounded-[4px] border-[1.5px] border-ink bg-paper-light/70 p-3',
    next: 'rounded-[4px] border-2 border-ink bg-paper-light/70 p-3',
  }[tone];
  return <section className={`${look} ${className}`}>{children}</section>;
}

export function H2({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <h2 className={`mb-2 font-display text-xl font-bold uppercase leading-tight tracking-wide text-ink ${className}`}>{children}</h2>;
}

/** Small printed capitals above a value or a list. */
export function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`caps text-[0.8rem] text-pencil ${className}`}>{children}</p>;
}

/** A label, a dotted leader and a value: "Putting ······ 4.2 (aim 2)". */
export function Leader({ label, value, note, className = '' }: { label: ReactNode; value: ReactNode; note?: ReactNode; className?: string }) {
  return (
    <div className={`flex items-baseline gap-2 py-1 ${className}`}>
      <span className="min-w-0">{label}</span>
      <span aria-hidden className="leader" />
      <span className="shrink-0 font-display text-lg font-semibold tabular-nums">{value}</span>
      {note && <span className="shrink-0 text-sm text-pencil">{note}</span>}
    </div>
  );
}

/** Yellow highlighter: kept for "do this next". */
export function Highlight({ children }: { children: ReactNode }) {
  return <mark className="highlighter bg-transparent text-ink">{children}</mark>;
}

/** A handwritten pencil note. */
export function Hand({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`font-hand text-[1.4em] leading-none ${className}`}>{children}</span>;
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANT: Record<Variant, string> = {
  primary: 'border-course bg-course text-paper active:bg-course-dark disabled:border-rule disabled:bg-rule disabled:text-pencil',
  secondary: 'border-ink bg-transparent text-ink active:bg-paper-deep disabled:border-rule-strong disabled:text-pencil',
  ghost: 'border-transparent bg-transparent text-course underline decoration-1 underline-offset-4 active:bg-paper-deep',
  danger: 'border-mark bg-transparent text-mark active:bg-mark/10',
};
const BUTTON =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-[4px] border-[1.5px] px-4 py-2 text-center font-display text-lg font-semibold uppercase leading-tight tracking-[0.06em] transition-colors disabled:cursor-not-allowed';

function buttonClass(variant: Variant) {
  return `${BUTTON} ${VARIANT[variant]}`;
}
/** The button look, for a file picker's label: it acts as a button but can't be one. */
export const primaryButtonClass = `${BUTTON} ${VARIANT.primary}`;
export const secondaryButtonClass = `${BUTTON} ${VARIANT.secondary}`;

export function Button({
  variant = 'primary',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={`${buttonClass(variant)} ${className}`} {...rest} />;
}

export function LinkButton({ to, variant = 'primary', className = '', children }: { to: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={`${buttonClass(variant)} ${className}`}>
      {children}
    </Link>
  );
}

export function Stepper({
  label,
  value,
  onChange,
  min = 0,
  max = 20,
  size = 'md',
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  size?: 'md' | 'lg';
}) {
  const box = size === 'lg' ? 'h-16 w-16' : 'h-12 w-12';
  const out = size === 'lg' ? 'h-16 w-20 text-5xl' : 'h-12 w-14 text-3xl';
  // Printed − and + at a size you can hit with a gloved thumb.
  const glyph = size === 'lg' ? 30 : 22;
  const btn = `${box} flex items-center justify-center border-[1.5px] border-ink bg-paper-light/70 text-ink active:bg-paper-deep disabled:border-rule-strong disabled:text-rule-strong`;
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className={size === 'lg' ? 'font-display text-2xl font-bold uppercase tracking-wide' : 'text-ink'}>{label}</span>
      <div className="flex items-center">
        <button
          type="button"
          aria-label={`${label}: one less`}
          className={`${btn} rounded-l-[4px]`}
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
        >
          <IconMinus width={glyph} height={glyph} />
        </button>
        <output
          aria-live="polite"
          className={`${out} flex items-center justify-center border-y-[1.5px] border-ink font-display font-bold leading-none tabular-nums`}
        >
          {value}
        </output>
        <button
          type="button"
          aria-label={`${label}: one more`}
          className={`${btn} rounded-r-[4px]`}
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
        >
          <IconPlus width={glyph} height={glyph} />
        </button>
      </div>
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  cols = 3,
}: {
  label?: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  cols?: number;
}) {
  return (
    <fieldset className="py-1.5">
      {label && <legend className="mb-1 text-ink">{label}</legend>}
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`inline-flex min-h-12 items-center justify-center gap-1 rounded-[4px] border-[1.5px] px-2 font-display text-base font-semibold uppercase tracking-wide ${
              value === o.value ? 'border-ink bg-ink text-paper' : 'border-rule-strong bg-paper-light/60 text-ink active:bg-paper-deep'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block py-1.5">
      <span className="caps mb-1 block text-[0.8rem] text-pencil">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-pencil">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'w-full rounded-[4px] border-[1.5px] border-rule-strong bg-paper-light px-3 py-3 text-ink placeholder:text-pencil/80 focus:border-course focus:outline-none focus:ring-2 focus:ring-course/25';

/** A small printed stamp: tags such as "Home · 20 min", or "Unofficial". */
export function Pill({ children, tone = 'ink', tilt = false }: { children: ReactNode; tone?: 'ink' | 'course' | 'mark'; tilt?: boolean }) {
  const t = { ink: 'border-ink/70 text-ink', course: 'border-course text-course', mark: 'border-mark text-mark' }[tone];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[3px] border-[1.5px] px-1.5 py-px font-display text-[0.8rem] font-bold uppercase leading-snug tracking-[0.08em] ${t} ${
        tilt ? '-rotate-3' : ''
      }`}
    >
      {children}
    </span>
  );
}

export function Page({
  title,
  children,
  action,
  hand = false,
}: {
  title: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  /** Write the title by hand, in pencil (the greeting on Today). */
  hand?: boolean;
}) {
  return (
    <div className="mx-auto max-w-xl px-4 pb-32 pt-2">
      <RunningHead />
      <header className="mt-3 flex items-end justify-between gap-2 border-b-2 border-ink pb-1.5">
        <h1
          className={
            hand
              ? 'font-hand text-5xl leading-none text-ink'
              : 'font-display text-[2.5rem] font-bold uppercase leading-[0.95] tracking-tight text-ink'
          }
        >
          {title}
        </h1>
        {action}
      </header>
      <div className="mt-5 space-y-7">{children}</div>
    </div>
  );
}
