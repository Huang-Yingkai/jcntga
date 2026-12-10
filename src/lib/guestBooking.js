// src/lib/guestBooking.js
// AP-9 / US04: Five-field guest checkout.
// Validates the 5 guest fields and books a seat with Kai's
// public.book_course_seat(p_course_id, p_registration_id, p_guest_details).
import { supabase } from './supabase.js';

// The five required guest fields. These keys are sent as the JSON field
// names in p_guest_details, so the admin side will see exactly these names.
// ⚠️ Confirm the 5th field (licence_number) against the AP-9 story in Jira.
export const GUEST_FIELDS = [
  { key: 'full_name', label: 'Full name', type: 'text', placeholder: 'As on your IC', autoComplete: 'name' },
  { key: 'email', label: 'Email', type: 'email', placeholder: 'name@example.com', autoComplete: 'email' },
  { key: 'phone', label: 'Phone number', type: 'tel', placeholder: '012-345 6789', autoComplete: 'tel' },
  { key: 'ic_number', label: 'IC / Passport number', type: 'text', placeholder: '990101-14-1234', autoComplete: 'off' },
  { key: 'licence_number', label: 'Tourist guide licence no.', type: 'text', placeholder: 'As on your licence card', autoComplete: 'off' },
];

export const EMPTY_GUEST = Object.fromEntries(GUEST_FIELDS.map((f) => [f.key, '']));

// Returns { fieldKey: 'error message' }. Empty object = valid.
export function validateGuest(form, courseId) {
  const errors = {};

  const name = form.full_name.trim();
  if (!name) errors.full_name = 'Please enter your full name.';
  else if (name.length < 3) errors.full_name = 'Name must be at least 3 characters.';

  const email = form.email.trim();
  if (!email) errors.email = 'Please enter your email.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Please enter a valid email, e.g. name@example.com.';
  }

  const phone = form.phone.replace(/[\s-]/g, '');
  if (!phone) errors.phone = 'Please enter your phone number.';
  else if (!/^\+?\d{9,15}$/.test(phone)) {
    errors.phone = 'Please enter a valid phone number, e.g. 012-345 6789.';
  }

  const ic = form.ic_number.replace(/[\s-]/g, '');
  if (!ic) errors.ic_number = 'Please enter your IC or passport number.';
  else if (!/^\d{12}$/.test(ic) && !/^[A-Za-z0-9]{6,9}$/.test(ic)) {
    errors.ic_number = 'Enter a 12-digit IC (e.g. 990101-14-1234) or a passport number.';
  }

  const licence = form.licence_number.trim();
  if (!licence) errors.licence_number = 'Please enter your licence number.';
  else if (licence.length < 3 || licence.length > 30) {
    errors.licence_number = 'Licence number must be 3 to 30 characters.';
  }

  if (!courseId) errors.course_id = 'Please choose a course.';

  return errors;
}

// Tidy values before sending. Kai's function needs exactly 5 non-blank strings.
function cleanGuest(form) {
  return {
    full_name: form.full_name.trim().replace(/\s+/g, ' '),
    email: form.email.trim().toLowerCase(),
    phone: form.phone.replace(/[\s-]/g, ''),
    ic_number: form.ic_number.replace(/[\s-]/g, '').toUpperCase(),
    licence_number: form.licence_number.trim().toUpperCase(),
  };
}

// Upcoming courses for the dropdown (guests are allowed to read courses).
export async function loadCourses() {
  const { data, error } = await supabase
    .from('courses')
    .select('id, title, starts_at, seat_limit, booked_seats')
    .gte('starts_at', new Date().toISOString())
    .order('starts_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export function seatsLeft(course) {
  return Math.max(0, course.seat_limit - course.booked_seats);
}

export function formatCourseDate(iso) {
  return new Date(iso).toLocaleString('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// One id per booking attempt. Kai's function treats a repeat of the same id
// with the same details as the same booking, so double-clicks and retries
// never take two seats.
export function newRegistrationId() {
  return crypto.randomUUID();
}

// Always returns { ok, reason, message } so the page knows what to show.
export async function bookCourseSeat(courseId, registrationId, form) {
  const { data, error } = await supabase.rpc('book_course_seat', {
    p_course_id: courseId,
    p_registration_id: registrationId,
    p_guest_details: cleanGuest(form),
  });

  if (!error) {
    return { ok: true, reason: null, message: 'Booking confirmed!', registrationId: data };
  }

  const text = `${error.message || ''} ${error.code || ''}`;

  if (text.includes('COURSE_FULL')) {
    return { ok: false, reason: 'full', message: 'Sorry, this course is full. Please choose another course.' };
  }
  if (text.includes('COURSE_NOT_FOUND')) {
    return { ok: false, reason: 'not_found', message: 'This course is no longer available. Please choose another course.' };
  }
  if (text.includes('INVALID_REGISTRATION')) {
    return { ok: false, reason: 'invalid', message: 'Some details are missing or invalid. Please check the form and try again.' };
  }
  if (text.includes('REGISTRATION_ID_CONFLICT')) {
    return { ok: false, reason: 'conflict', message: 'Please press Book now again.' };
  }
  // Function missing or not allowed for guests (e.g. registration switched off)
  if (text.includes('PGRST202') || text.includes('42501') || text.includes('42883')) {
    return { ok: false, reason: 'closed', message: 'Course registration is not open right now. Please try again later.' };
  }

  console.error('Guest booking failed:', error);
  return { ok: false, reason: 'error', message: 'Something went wrong. Please try again in a moment.' };
}