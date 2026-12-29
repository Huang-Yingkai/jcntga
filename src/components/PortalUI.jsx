import { useEffect, useRef } from 'react';
import { Link, NavLink } from 'react-router-dom';
import AssociationLogo from './AssociationLogo.jsx';

const icons = [
  'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
  'M20 5v6h-6M20 11a8 8 0 1 0-1 6',
  'M3 6h7l2 3h9v11H3Z',
  'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
  'M4 4h16v16H4ZM8 9h8M8 14h5',
  'M3 10v5h4l13 5V4L7 10ZM7 15l2 6',
];

export function PortalHeader({ title, signOut }) {
  return <header className="portal-header sticky z-30 mb-5 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 shadow-sm">
    <div className="shrink-0 [&>img]:mb-0 [&>img]:w-10"><AssociationLogo /></div>
    <div className="min-w-0 flex-1">
      <p className="text-[10px] font-black tracking-[.22em] text-emerald-800">JCNTGA</p>
      <h1 className="text-lg font-extrabold leading-tight text-blue-950">{title}</h1>
    </div>
    {signOut ? <button onClick={signOut} className="min-h-11 rounded-xl bg-blue-950 px-3 text-sm font-bold text-white">Sign Out</button>
      : <Link to="/dashboard" className="py-3 text-sm font-bold">← Home</Link>}
  </header>;
}

export function PortalNav({ tabs, active, select }) {
  const labels = tabs ? ['Overview', 'Renewals', 'Members', 'News'] : ['Home', 'Renew', 'Vault', 'Profile'];
  const paths = ['/dashboard', '/renew', '/vault', '/profile'];
  const style = 'flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-xs font-bold';
  const current = ' bg-blue-950 text-white';
  return <nav aria-label={tabs ? 'Admin navigation' : 'Member navigation'}
    className={'fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white px-4 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)] text-slate-600 shadow-lg ' + (tabs ? 'lg:hidden' : '')}>
    <div className="mx-auto grid max-w-lg grid-cols-4 gap-1">
      {labels.map((label, i) => {
        const content = <><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" className="size-5">
          <path d={icons[tabs ? [0, 4, 3, 5][i] : i]} />
        </svg>{label}</>;
        return tabs ? <button key={label} aria-label={tabs[i]} aria-pressed={active === tabs[i]}
          className={style + (active === tabs[i] ? current : '')} onClick={() => select(tabs[i])}>{content}</button>
          : <NavLink key={label} to={paths[i]} className={({ isActive }) => style + (isActive ? current : '')}>{content}</NavLink>;
      })}
    </div>
  </nav>;
}

export function Modal({ title, close, busy, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); if (!busy) close(); }}
    className="m-auto max-h-[85dvh] w-[92vw] max-w-lg rounded-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/70">
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-xl font-extrabold text-blue-950">{title}</h2>
      <button disabled={busy} className="min-h-11 rounded-xl bg-slate-100 px-3 font-bold" onClick={close}>Close</button>
    </div>
    {children}
  </dialog>;
}
