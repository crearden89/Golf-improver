import { lazy, Suspense } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db/db';
import Onboarding from './screens/Onboarding';
import Today from './screens/Today';
import RoundLog from './screens/RoundLog';
import RoundView from './screens/RoundView';
import Practice from './screens/Practice';
import Drills from './screens/Drills';
import Swing from './screens/Swing';
import SwingNew from './screens/SwingNew';
import SwingClipView from './screens/SwingClipView';
import SwingCompare from './screens/SwingCompare';
import Progress from './screens/Progress';
import Settings from './screens/Settings';
import Handicap, { PastScoreForm } from './screens/Handicap';
import Courses from './screens/Courses';
import Bag from './screens/Bag';
import { IconBook, IconClub, IconFlag, IconLadder, IconScorecard } from './components/icons';

// Deep analysis loads when it's opened, so the rest of the app stays small (like the coach review's import).
const SwingAnalysis = lazy(() => import('./screens/SwingAnalysis'));
const SwingReport = lazy(() => import('./screens/SwingReport'));
const loading = <div className="p-8 text-center text-pencil">Loading…</div>;

const NAV = [
  { to: '/', label: 'Today', Icon: IconBook },
  { to: '/round', label: 'Round', Icon: IconScorecard },
  { to: '/drills', label: 'Practice', Icon: IconFlag },
  { to: '/swing', label: 'Swing', Icon: IconClub },
  { to: '/progress', label: 'Progress', Icon: IconLadder },
];

export default function App() {
  const profile = useLiveQuery(() => db.profile.get('me').then((p) => p ?? null));
  if (profile === undefined) return <div className="p-8 text-center text-pencil">Loading…</div>;
  if (profile === null)
    return (
      <div className="min-h-full safe-top">
        <div className="status-strip" aria-hidden />
        <Onboarding />
      </div>
    );

  return (
    <div className="min-h-full safe-top">
      <div className="status-strip print:hidden" aria-hidden />
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/round" element={<RoundLog />} />
        <Route path="/round/:id" element={<RoundView />} />
        <Route path="/drills" element={<Drills />} />
        <Route path="/practice/session/:key" element={<Practice />} />
        <Route path="/practice/drill/:drillId" element={<Practice />} />
        <Route path="/swing" element={<Swing />} />
        <Route path="/swing/new" element={<SwingNew />} />
        <Route path="/swing/compare" element={<SwingCompare />} />
        <Route path="/swing/:id" element={<SwingClipView />} />
        <Route
          path="/swing/:id/analysis"
          element={
            <Suspense fallback={loading}>
              <SwingAnalysis />
            </Suspense>
          }
        />
        <Route
          path="/swing/:id/analysis/report"
          element={
            <Suspense fallback={loading}>
              <SwingReport />
            </Suspense>
          }
        />
        <Route path="/progress" element={<Progress />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/handicap" element={<Handicap />} />
        <Route path="/handicap/add" element={<PastScoreForm />} />
        <Route path="/courses" element={<Courses />} />
        <Route path="/courses/:id" element={<Courses />} />
        <Route path="/bag" element={<Bag />} />
        <Route path="*" element={<Today />} />
      </Routes>
      {/* Notebook tabs along the bottom edge of the page; the open tab joins the page. */}
      <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t-[1.5px] border-ink bg-paper-deep print:hidden">
        <ul className="mx-auto grid max-w-xl grid-cols-5 gap-1 px-1.5 pb-1.5">
          {NAV.map(({ to, label, Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `caps flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-b-[6px] border-x-[1.5px] border-b-[1.5px] text-[0.8rem] ${
                    isActive ? '-mt-[1.5px] border-ink bg-paper pt-[1.5px] text-ink' : 'border-ink/25 text-pencil active:bg-paper/60'
                  }`
                }
              >
                <Icon className="text-[1.5rem]" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
