import { useEffect, useState } from 'react';

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * Today's date. It is read again when the app comes back on screen and when the clock
 * passes midnight, because iOS often resumes a home-screen app without reloading it:
 * opened on Sunday night and again on Monday morning, it should show the new week.
 * The Date only changes when the day does, so it is safe in effect and memo deps.
 */
export function useToday(): Date {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const check = () =>
      setToday((prev) => {
        const now = new Date();
        return sameDay(prev, now) ? prev : now;
      });
    const onShow = () => {
      if (document.visibilityState === 'visible') check();
    };
    const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const timer = window.setTimeout(check, midnight.getTime() - Date.now() + 1000);
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', check);
    };
  }, [today]);
  return today;
}
