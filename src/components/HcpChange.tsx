import { IconArrowRight } from './icons';

/** A drawn arrow and the change: down in green when the handicap fell, up in red when it rose. */
export function HcpChange({ change, className = '' }: { change: number | null; className?: string }) {
  if (change === null) return null;
  if (change === 0) return <span className={`text-sm text-pencil ${className}`}>no change</span>;
  const down = change < 0;
  return (
    <span className={`inline-flex items-center font-display text-lg font-semibold tabular-nums ${down ? 'text-course' : 'text-mark'} ${className}`}>
      <IconArrowRight className={down ? 'rotate-90' : '-rotate-90'} />
      <span className="sr-only">{down ? 'down' : 'up'}</span>
      {Math.abs(change).toFixed(1)}
    </span>
  );
}
