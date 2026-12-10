import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import AssociationLogo from '../components/AssociationLogo';
import { getCurrentProfile, supabase } from '../lib/supabase';

const signInLink = 'inline-flex min-h-12 items-center justify-center rounded-xl border-2 border-blue-800 bg-blue-100 px-4 py-2 text-center font-bold text-blue-900 transition hover:bg-blue-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-800';

const overview = [
  {
    title: 'Membership Renewal & Digital Vault',
    description: 'Renew your annual membership online, track expiry dates, and download official PDF receipts (JCNTGA-RCP).',
  },
  {
    title: 'MOTAC & CTRE Compliance',
    description: 'JCNTGA supports approximately 206 Johor guides with CTRE tracking. Nature guides need 2 CTRE per year and City guides need 3 CTRE per year.',
    accent: 'border-t-2 border-t-green-400',
  },
  {
    title: 'Committee 2025–2027',
    description: 'Led by Pengerusi En. Ajmal Ahmad bin Shahrom and Setiausaha Cik Radhiah binti Esa.',
  },
];

export default function Home() {
  const [entry, setEntry] = useState('loading');

  useEffect(() => {
    let active = true;

    async function resolveEntry() {
      try {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (!active) return;
        if (error) throw error;

        const profile = session ? await getCurrentProfile() : null;
        if (active) setEntry(profile?.role ?? 'public');
      } catch {
        if (active) setEntry('unavailable');
      }
    }

    resolveEntry();
    return () => { active = false; };
  }, []);

  if (entry === 'admin') return <Navigate to="/admin" replace />;
  if (entry === 'member') return <Navigate to="/dashboard" replace />;
  if (entry === 'loading') {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f6f1e8] px-4 text-slate-700">
        <p role="status">Checking your session…</p>
      </main>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f6f1e8] text-slate-900">
      <header className="border-b border-slate-300 bg-white">
        <nav aria-label="Main navigation" className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="w-[72px] shrink-0 lg:w-24 [&>img]:mb-0 [&>img]:w-full">
            <AssociationLogo />
          </div>
          <Link to="/login" className={`${signInLink} shrink-0`}>Sign In</Link>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <section className="rounded-[28px] border border-slate-300 bg-white bg-linear-to-br from-blue-50 via-white to-green-50 px-4 py-8 text-center shadow-sm sm:px-8 sm:py-12 lg:py-16" aria-labelledby="home-title">
          <h1 id="home-title" className="mx-auto max-w-3xl text-balance text-3xl font-extrabold leading-tight tracking-tight text-blue-950 sm:text-4xl lg:text-5xl">
            Johor City and Nature Tourist Guide Association (JCNTGA)
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-pretty text-base text-slate-700 sm:text-lg">
            Official Member Portal for MOTAC-Licensed Johor City and Nature Tourist Guides
          </p>
          <Link to="/login" className={`${signInLink} mt-6 w-full text-sm sm:w-auto sm:text-base`}>
            Access Member &amp; Admin Portal
          </Link>
          {entry === 'unavailable' && (
            <p role="status" className="mt-3 text-sm text-slate-700">
              We couldn’t verify your session. You can sign in to continue.
            </p>
          )}
        </section>

        <section aria-label="Association overview" className="mt-5 grid grid-cols-1 gap-4 lg:mt-6 lg:grid-cols-3">
          {overview.map(({ title, description, accent = '' }) => (
            <article key={title} className={`rounded-2xl border border-slate-300 bg-white p-5 shadow-sm sm:p-6 ${accent}`}>
              <h2 className="text-lg font-bold text-slate-900">{title}</h2>
              <p className="mt-2 text-slate-700">{description}</p>
            </article>
          ))}
        </section>
      </main>

      <footer className="border-t border-slate-300 bg-white">
        <dl className="mx-auto grid max-w-6xl gap-4 px-4 py-6 text-sm sm:grid-cols-2 sm:px-6 lg:grid-cols-[1fr_1.4fr_1.4fr_auto] lg:gap-6 lg:px-8">
          <div>
            <dt className="font-bold">Registration</dt>
            <dd className="mt-1 text-slate-700">PPM-042-01-26012012 (0269-12-JHR)</dd>
          </div>
          <div>
            <dt className="font-bold">Correspondence</dt>
            <dd className="mt-1 text-slate-700">01-04, Blok F, Jalan Molek 3/19, Taman Molek, 81100 Johor Bahru, Johor</dd>
          </div>
          <div>
            <dt className="font-bold">Registered address</dt>
            <dd className="mt-1 text-slate-700">No. 88, Jalan Timah 2, Taman Sri Putri, 81300 Skudai, Johor</dd>
          </div>
          <div>
            <dt className="font-bold">Email</dt>
            <dd className="mt-1">
              <a href="mailto:jcntga@gmail.com" className="rounded-sm font-semibold text-blue-900 underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-800">jcntga@gmail.com</a>
            </dd>
          </div>
        </dl>
      </footer>
    </div>
  );
}
