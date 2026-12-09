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

const NAV = [
  { to: '/', label: 'Today', icon: '◎' },
  { to: '/round', label: 'Round', icon: '⛳' },
  { to: '/drills', label: 'Practice', icon: '◷' },
  { to: '/swing', label: 'Swing', icon: '▶' },
  { to: '/progress', label: 'Progress', icon: '↗' },
];

export default function App() {
  const profile = useLiveQuery(() => db.profile.get('me').then((p) => p ?? null));
  if (profile === undefined) return <div className="p-8 text-center text-stone-500">Loading…</div>;
  if (profile === null) return <Onboarding />;

  return (
    <div className="min-h-full safe-top">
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
        <Route path="/progress" element={<Progress />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Today />} />
      </Routes>
      <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 backdrop-blur">
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {NAV.map((n) => (
            <li key={n.to}>
              <NavLink
                to={n.to}
                end={n.to === '/'}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center text-xs font-semibold ${isActive ? 'text-fairway-800' : 'text-stone-500'}`
                }
              >
                <span aria-hidden className="text-lg leading-none">{n.icon}</span>
                {n.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
