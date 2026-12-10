// src/pages/GuestCheckout.jsx
// AP-9 / US04: Public page. A guest books a course seat WITHOUT logging in.
import AssociationLogo from '../components/AssociationLogo.jsx';
import { useEffect, useRef, useState } from 'react';
import {
  EMPTY_GUEST,
  GUEST_FIELDS,
  bookCourseSeat,
  formatCourseDate,
  loadCourses,
  newRegistrationId,
  seatsLeft,
  validateGuest,
} from '../lib/guestBooking.js';

// ---------- Pop-up message ----------
const POPUP_TONES = {
  success: { icon: '✓', border: 'border-emerald-300', badge: 'bg-emerald-100 text-emerald-800', title: 'text-emerald-800' },
  warning: { icon: '!', border: 'border-amber-300', badge: 'bg-amber-100 text-amber-800', title: 'text-amber-900' },
  error: { icon: '✕', border: 'border-red-300', badge: 'bg-red-100 text-red-700', title: 'text-red-700' },
};

const RESULT_TITLES = {
  form: 'Please check your details',
  invalid: 'Please check your details',
  full: 'Course full',
  not_found: 'Course unavailable',
  closed: 'Registration closed',
  conflict: 'Please try again',
  error: 'Something went wrong',
};

function Popup({ tone, title, children, actionLabel, onClose }) {
  const buttonRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    buttonRef.current?.focus(); // keyboard users land on the button
    const onKey = (event) => {
      if (event.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const t = POPUP_TONES[tone] ?? POPUP_TONES.error;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={() => closeRef.current()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="popup-title"
        aria-describedby="popup-body"
        onClick={(event) => event.stopPropagation()}
        className={`w-full max-w-sm rounded-2xl border-2 bg-white p-6 shadow-xl ${t.border}`}
      >
        <div
          aria-hidden="true"
          className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full text-2xl font-black ${t.badge}`}
        >
          {t.icon}
        </div>
        <h2 id="popup-title" className={`mt-3 text-center text-xl font-extrabold ${t.title}`}>
          {title}
        </h2>
        <div id="popup-body" className="mt-2 text-center text-base text-slate-700">
          {children}
        </div>
        <button
          ref={buttonRef}
          type="button"
          onClick={() => closeRef.current()}
          className="mt-5 flex min-h-[48px] w-full items-center justify-center rounded-2xl border-2 border-blue-800 bg-blue-100 px-4 text-base font-bold text-blue-900 hover:bg-blue-200"
        >
          {actionLabel}
        </button>
      </div>
    </div>
  );
}

export default function GuestCheckout() {
  // A link like /book?course=<id> pre-selects that course
  const courseFromLink = new URLSearchParams(window.location.search).get('course') || '';

  const [form, setForm] = useState(EMPTY_GUEST);
  const [courseId, setCourseId] = useState(courseFromLink);
  const [courses, setCourses] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [coursesError, setCoursesError] = useState('');
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({}); // fields the guest has typed in or left
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null); // { ok, reason, message }
  const [booked, setBooked] = useState(null); // { course, reference }

  // Same id is reused if the guest presses Book again without changing anything
  const registrationId = useRef(newRegistrationId());

  async function refreshCourses() {
    try {
      setCoursesError('');
      setCourses(await loadCourses());
    } catch (err) {
      setCoursesError('Could not load courses. Please refresh the page.');
    } finally {
      setLoadingCourses(false);
    }
  }

  useEffect(() => {
    refreshCourses();
  }, []);

  function detailsChanged() {
    registrationId.current = newRegistrationId(); // new details = new booking attempt
    setResult(null);
  }

  // Live validation: only show errors for fields the guest has touched
  function liveCheck(nextForm, nextCourseId, nextTouched) {
    const all = validateGuest(nextForm, nextCourseId);
    setErrors(Object.fromEntries(Object.entries(all).filter(([key]) => nextTouched[key])));
  }

  function handleChange(event) {
    const { name, value } = event.target;
    const nextForm = { ...form, [name]: value };
    const nextTouched = { ...touched, [name]: true };
    setForm(nextForm);
    setTouched(nextTouched);
    liveCheck(nextForm, courseId, nextTouched); // check while typing
    detailsChanged();
  }

  function handleBlur(event) {
    const nextTouched = { ...touched, [event.target.name]: true };
    setTouched(nextTouched);
    liveCheck(form, courseId, nextTouched); // empty field shows error when you leave it
  }

  function handleCourseChange(event) {
    const nextCourseId = event.target.value;
    const nextTouched = { ...touched, course_id: true };
    setCourseId(nextCourseId);
    setTouched(nextTouched);
    liveCheck(form, nextCourseId, nextTouched);
    detailsChanged();
  }

  // Border colour: red = error, green = filled in correctly, grey = not touched yet
  function fieldClass(key) {
    if (errors[key]) return 'border-red-400 bg-red-50';
    if (touched[key]) return 'border-emerald-500 bg-white';
    return 'border-slate-300 bg-slate-50';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return; // stops double-clicks

    const found = validateGuest(form, courseId);
    setErrors(found);
    setTouched(Object.fromEntries([...GUEST_FIELDS.map((f) => [f.key, true]), ['course_id', true]]));
    const problemCount = Object.keys(found).length;
    if (problemCount > 0) {
      // don't send; tell the guest in a pop-up
      const labels = { course_id: 'Course', ...Object.fromEntries(GUEST_FIELDS.map((f) => [f.key, f.label])) };
      setResult({
        ok: false,
        reason: 'form',
        message: `Please fix ${problemCount === 1 ? 'this' : 'these'} before booking:`,
        problems: Object.entries(found).map(([key, text]) => ({ key, label: labels[key], text })),
      });
      return;
    }

    setSubmitting(true);
    setResult(null);

    const res = await bookCourseSeat(courseId, registrationId.current, form);

    if (res.ok) {
      setBooked({
        name: form.full_name.trim(),
        course: courses.find((c) => c.id === courseId),
        reference: String(res.registrationId).slice(0, 8).toUpperCase(),
      });
    } else {
      if (res.reason === 'conflict') registrationId.current = newRegistrationId();
      if (res.reason === 'full' || res.reason === 'not_found') refreshCourses();
      setResult(res);
    }
    setSubmitting(false);
  }

  function bookAnother() {
    setForm(EMPTY_GUEST);
    setCourseId('');
    setErrors({});
    setTouched({});
    setResult(null);
    setBooked(null);
    registrationId.current = newRegistrationId();
    refreshCourses();
  }

  // ---------- Checkout form ----------
  return (
    <main className="min-h-screen bg-[#f8f3ea] text-slate-900">
      <div className="mx-auto max-w-md px-4 pb-10 pt-6">
        <header className="mb-5">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-700">JCNTGA</p>
          <AssociationLogo />
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Book a Course</h1>
          <p className="mt-1 text-sm text-slate-600">No account needed. All fields are required.</p>
        </header>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <section className="rounded-2xl border-2 border-slate-300 bg-white p-4 shadow-sm">
            <label htmlFor="course_id" className="mb-2 block text-sm font-semibold text-slate-900">
              Course
            </label>
            <select
              id="course_id"
              name="course_id"
              value={courseId}
              onChange={handleCourseChange}
              onBlur={handleBlur}
              disabled={loadingCourses}
              aria-invalid={Boolean(errors.course_id)}
              aria-describedby={errors.course_id ? 'course_id-error' : undefined}
              className={`block min-h-[48px] w-full rounded-xl border-2 px-3 text-base ${fieldClass('course_id')}`}
            >
              <option value="">{loadingCourses ? 'Loading courses…' : 'Choose a course…'}</option>
              {courses.map((course) => {
                const left = seatsLeft(course);
                return (
                  <option key={course.id} value={course.id} disabled={left === 0}>
                    {`${course.title} · ${formatCourseDate(course.starts_at)} · ${
                      left === 0 ? 'Full' : `${left} seat${left === 1 ? '' : 's'} left`
                    }`}
                  </option>
                );
              })}
            </select>
            {!loadingCourses && !coursesError && courses.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">There are no upcoming courses right now.</p>
            ) : null}
            {errors.course_id ? (
              <p id="course_id-error" className="mt-2 text-sm font-medium text-red-700">{errors.course_id}</p>
            ) : null}
            {coursesError ? <p className="mt-2 text-sm font-medium text-red-700">{coursesError}</p> : null}
          </section>

          <section className="space-y-4 rounded-2xl border-2 border-slate-300 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Your details</p>
            {GUEST_FIELDS.map((field) => (
              <div key={field.key}>
                <label htmlFor={field.key} className="mb-2 block text-sm font-semibold text-slate-900">
                  {field.label}
                </label>
                <input
                  id={field.key}
                  name={field.key}
                  type={field.type}
                  value={form[field.key]}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  placeholder={field.placeholder}
                  autoComplete={field.autoComplete}
                  aria-invalid={Boolean(errors[field.key])}
                  aria-describedby={errors[field.key] ? `${field.key}-error` : undefined}
                  className={`block min-h-[48px] w-full rounded-xl border-2 px-3 text-base ${fieldClass(field.key)}`}
                />
                {errors[field.key] ? (
                  <p id={`${field.key}-error`} className="mt-2 text-sm font-medium text-red-700">
                    {errors[field.key]}
                  </p>
                ) : null}
              </div>
            ))}
          </section>


          <button
            type="submit"
            disabled={submitting || loadingCourses}
            className="flex min-h-[52px] w-full items-center justify-center rounded-2xl border-2 border-blue-800 bg-blue-100 px-4 py-3 text-base font-bold text-blue-900 transition hover:bg-blue-200 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {submitting ? 'Booking...' : 'Book now'}
          </button>
        </form>
      </div>

      {/* ---------- Pop-up: booking confirmed ---------- */}
      {booked ? (
        <Popup tone="success" title="You're booked!" actionLabel="Done" onClose={bookAnother}>
          <p>
            Thank you, <strong>{booked.name}</strong>. Your seat is reserved.
          </p>
          {booked.course ? (
            <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-left">
              <p className="font-bold text-slate-900">{booked.course.title}</p>
              <p className="mt-1 text-sm font-semibold text-amber-900">{formatCourseDate(booked.course.starts_at)}</p>
            </div>
          ) : null}
          <p className="mt-4 text-sm">
            Booking reference: <strong className="font-mono">{booked.reference}</strong>
          </p>
          <p className="mt-1 text-sm text-slate-600">Please keep this reference for your records.</p>
        </Popup>
      ) : null}

      {/* ---------- Pop-up: problem (form errors, course full, closed...) ---------- */}
      {result && !result.ok ? (
        <Popup
          tone={result.reason === 'full' || result.reason === 'form' ? 'warning' : 'error'}
          title={RESULT_TITLES[result.reason] ?? 'Something went wrong'}
          actionLabel={result.reason === 'form' ? 'Fix my details' : result.reason === 'full' || result.reason === 'not_found' ? 'Choose another course' : 'OK'}
          onClose={() => {
            const first = result.problems?.[0]?.key;
            setResult(null);
            if (first) document.getElementById(first)?.focus(); // jump to the first field to fix
          }}
        >
          <p>{result.message}</p>
          {result.problems ? (
            <ul className="mt-3 space-y-2 text-left">
              {result.problems.map((problem) => (
                <li key={problem.key} className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm">
                  <span className="font-bold text-red-800">{problem.label}:</span>{' '}
                  <span className="text-red-700">{problem.text}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Popup>
      ) : null}
    </main>
  );
}