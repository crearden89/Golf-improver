import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  // Default to a white card unless the caller sets its own background or ring.
  const bg = /(^|\s)bg-/.test(className) ? '' : 'bg-white';
  const ring = /(^|\s)ring-/.test(className) ? '' : 'ring-1 ring-stone-200';
  return <section className={`rounded-2xl p-4 shadow-sm ${bg} ${ring} ${className}`}>{children}</section>;
}

export function H2({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 text-lg font-semibold text-stone-900">{children}</h2>;
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-fairway-800 text-white active:bg-fairway-900 disabled:bg-stone-300',
  secondary: 'bg-fairway-100 text-fairway-900 active:bg-fairway-50 disabled:text-stone-400',
  ghost: 'bg-transparent text-fairway-800 underline-offset-2 active:underline',
  danger: 'bg-red-50 text-red-700 ring-1 ring-red-200 active:bg-red-100',
};

export function Button({
  variant = 'primary',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`min-h-12 rounded-xl px-4 py-2 font-semibold transition-colors disabled:cursor-not-allowed ${VARIANT[variant]} ${className}`}
      {...rest}
    />
  );
}

export function LinkButton({ to, variant = 'primary', className = '', children }: { to: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={`flex min-h-12 items-center justify-center rounded-xl px-4 py-2 text-center font-semibold transition-colors ${VARIANT[variant]} ${className}`}>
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
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-1">
      <span className="text-stone-700">{label}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`${label}: one less`}
          className="h-12 w-12 rounded-xl bg-stone-100 text-2xl font-bold active:bg-stone-200 disabled:opacity-40"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
        >
          −
        </button>
        <output aria-live="polite" className="w-10 text-center text-2xl font-bold tabular-nums">
          {value}
        </output>
        <button
          type="button"
          aria-label={`${label}: one more`}
          className="h-12 w-12 rounded-xl bg-stone-100 text-2xl font-bold active:bg-stone-200 disabled:opacity-40"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
        >
          +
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
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  cols?: number;
}) {
  return (
    <fieldset className="py-1">
      {label && <legend className="mb-1 text-stone-700">{label}</legend>}
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`min-h-12 rounded-xl px-2 text-sm font-semibold ring-1 ${
              value === o.value ? 'bg-fairway-800 text-white ring-fairway-800' : 'bg-white text-stone-800 ring-stone-300'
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
    <label className="block py-1">
      <span className="mb-1 block text-stone-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-stone-500">{hint}</span>}
    </label>
  );
}

export const inputClass = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-3 focus:border-fairway-700 focus:outline-none';

export function Pill({ children, tone = 'stone' }: { children: ReactNode; tone?: 'stone' | 'green' | 'amber' | 'red' }) {
  const t = {
    stone: 'bg-stone-100 text-stone-700',
    green: 'bg-fairway-100 text-fairway-900',
    amber: 'bg-amber-100 text-amber-900',
    red: 'bg-red-100 text-red-800',
  }[tone];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${t}`}>{children}</span>;
}

export function Page({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 pb-28 pt-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-fairway-900">{title}</h1>
        {action}
      </div>
      {children}
    </div>
  );
}
