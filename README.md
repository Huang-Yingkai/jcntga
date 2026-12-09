# JCNTGA Guide Management System – Backend Setup (Sprint 1)

Supabase backend for US01–US03: database schema, login roles, Row-Level Security, payment-proof storage and environment variables.

| Story | Task | Files |
|---|---|---|
| US01 | Supabase Auth, user schema, environment variables | `supabase/migrations/001_schema.sql`, `src/lib/supabase.js`, `.env.example` |
| US02 | RLS policies to protect profile data | `supabase/migrations/002_rls.sql` |
| US03 | Storage bucket for payment proofs | `supabase/migrations/003_storage.sql` |
| US03 | Approve / reject functions (optional helper) | `supabase/migrations/004_review_functions.sql` |
| – | Security hardening | `supabase/migrations/005_security_hardening.sql` |

The Sprint 1 migrations (`001` through `005`) are already applied to the team's Supabase project. Apply `009_official_receipts.sql` after the Digital Vault migration (`008`) when rolling out official receipts.

## Getting started (teammates)

1. Clone the repo and install packages:
   ```bash
   git clone https://github.com/Huang-Yingkai/jcntga.git
   cd jcntga
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in the project URL and anon key (ask Yingkai for the values).
   **Never commit `.env`.** Never use the `service_role` key in the frontend.
3. Test accounts (fictional data only): `admin@test.jcntga.dev` and `member@test.jcntga.dev`. Ask Yingkai for the passwords.

## How to use it in your code

```js
import { supabase, getCurrentProfile, proofPath, PROOF_BUCKET } from './lib/supabase';

// Login and route by role (US01)
await supabase.auth.signInWithPassword({ email, password });
const profile = await getCurrentProfile();
if (profile?.role === 'admin') { /* go to admin dashboard */ } else { /* go to member portal */ }

// Update own profile (US02)
await supabase.from('profiles').update({ phone, home_address }).eq('id', profile.id);

// Upload payment proof and submit a renewal (US03)
const path = proofPath(profile.id, file.name);   // always use proofPath()
await supabase.storage.from(PROOF_BUCKET).upload(path, file);
await supabase.from('renewals').insert({ member_id: profile.id, years: 2, proof_path: path });

// Admin: approve or reject (US03)
await supabase.rpc('approve_renewal', { p_renewal_id: id });
await supabase.rpc('reject_renewal',  { p_renewal_id: id, p_reason: 'Screenshot is blurry' });

// Admin: preview a proof (private bucket, so use a temporary link)
const { data } = await supabase.storage.from(PROOF_BUCKET).createSignedUrl(path, 60);
```

## Database fields

**profiles** – `id`, `role` (member / admin), `full_name`, `email`, `ic_number`, `phone`, `languages` (text array), `emergency_contact_name`, `emergency_contact_phone`, `home_address`, `membership_status` (pending / active / inactive / deceased), `membership_expiry`

**renewals** – `id`, `member_id`, `years` (1–3), `amount_rm` (auto: RM100 × years), `proof_path`, `status` (pending / approved / rejected), `reject_reason`, `reviewed_by`, `reviewed_at`, `created_at`

Please use these exact field names in forms and API calls.

## Access rules (RLS)

- **Logged out:** no access to any data.
- **Member:** can read and update only their own profile and renewals. Cannot change their own role, membership status or expiry date.
- **Payment proofs:** a member can upload only into their own folder (`<user id>/...`), cannot see other members' files, and cannot replace or delete a submitted file.
- **Admin (Secretary):** can read all profiles and proofs, and approve or reject renewals. A reason is required to reject.
- **Approve:** sets the member to Active and extends the expiry date by the selected number of years (from the current expiry date, or from today if it has already expired).

## JCNTGA handover

[Database structure, confidentiality, recovery and costs](docs/jcntga-database-handover.md)

## Tests

- `scripts/check-connection.js` – logs in as the test member and admin on the live project and checks what each can see. Run with `node scripts/check-connection.js` (it asks for the passwords; they are not saved).
- `tests/run_local.sh` – runs the migrations and 27 RLS checks on a local PostgreSQL.
- `tests/supabase_mock.sql` is for local testing only. **Do not run it on the real Supabase project.**

## Sprint 2 course creation and booking

Apply `007_courses_and_seat_capping.sql` after the base Supabase migrations. Sign in as the secretary and open **Admin → Courses** to create a course. Start times are entered in Malaysia time.

Guest checkout can read `id`, `title`, `starts_at`, `seat_limit` and `booked_seats` from `courses`. Availability shown on the page is a snapshot. Submit the booking through the RPC so PostgreSQL enforces the limit:

```js
const { data: registrationId, error } = await supabase.rpc('book_course_seat', {
  p_course_id: courseId,
  p_registration_id: requestId,
  p_guest_details: guestDetails,
});
```

Generate `requestId` with `crypto.randomUUID()` once per submission and reuse it, with the same course and details, when retrying an uncertain result. `guestDetails` must contain five nonblank string fields. Checkout owns the field names and field-specific validation. Use `error.message` to distinguish `COURSE_FULL`, `COURSE_NOT_FOUND`, `INVALID_REGISTRATION` and `REGISTRATION_ID_CONFLICT`.

`bash tests/run_local.sh` also checks course creation permissions, registration privacy, booking retries and two simultaneous attempts to book the last seat.

## Setting up a new Supabase project (only if we ever need to start over)

1. supabase.com → New project (Region: Singapore).
2. SQL Editor → run the files in `supabase/migrations/` in order.
3. Authentication → Users → add the two test accounts (tick Auto Confirm User), then run `supabase/seed.sql`.
4. Project Settings → API → copy the Project URL and anon key into `.env`.

## Deployment (Vercel) – not set up yet

1. vercel.com → Add New → Project → select this repo.
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under Environment Variables.
3. Deploy. Every push to `main` deploys automatically; pull requests get a preview link (staging).
4. In Supabase → Authentication → URL Configuration, add the Vercel URL to Site URL / Redirect URLs.

## Official renewal receipts

Approving a renewal through the admin dashboard reserves a receipt and attempts to publish its PDF. If publication fails, use **Retry receipt** in the approval screen. Members can also generate or regenerate an approved renewal's PDF from **Official receipts** on their dashboard. Older approvals are issued on demand using their recorded approval date. If that date is missing, verify it against the original review record before correcting the renewal.

The transaction date on the PDF is the date of approval in Malaysia. Admins can enter a guide license number under **Member Directory → View Details**. A missing number prints as **Not on file**. Receipt details are captured at approval or at first generation for older renewals. If the account has no payer name, the member must fill in their profile before the receipt can be issued. Regeneration uses the saved details and retains the same receipt number and file path.

### Digital Vault (US06)

The Digital Vault shows both existing PDFs backed by `renewals.receipt_path` in the private `receipts` bucket and published US05 PDFs backed by `public.receipts` in the private `official-receipts` bucket. Use the signed-in member's Supabase client to list or download either kind of PDF. For US05, `created_at` is the reservation timestamp and `ready_at` is the first successful publication timestamp.

```js
const { data: receipts, error } = await supabase.from('receipts')
  .select('renewal_id, storage_path, receipt_number, user_id, created_at')
  .eq('user_id', user.id)
  .not('ready_at', 'is', null)
  .order('created_at', { ascending: false });
if (error) throw error;

// Use the receipt selected in the vault. Save the Blob as receipt_number + '.pdf'.
const { data: pdf, error: downloadError } = await supabase.storage
  .from('official-receipts')
  .download(receipt.storage_path);
if (downloadError) throw downloadError;
```

### Verification and rollout

1. Run the existing SQL checks with `bash tests/run_local.sh`. Run the PDF tests from the repo root with `deno test --allow-read --config supabase/functions/generate-receipt/deno.json supabase/functions/generate-receipt/receipt-pdf_test.ts`.
2. In a staging Supabase project with migrations through `008` applied, apply `009_official_receipts.sql` and deploy the Edge Function with `supabase functions deploy generate-receipt --project-ref <staging-project-ref>`. Deploy a frontend build connected to that project.
3. Approve a fictional renewal, then sign in as the member to download and regenerate it. Confirm the guide license, amount, date, and receipt number. Confirm that a second member cannot query the row or download the file.
4. After staging passes, roll out in the same order on the target project. The Edge Function uses Supabase's server-provided environment variables. The frontend continues to use its existing public Supabase configuration.

The bundled font is a static regular-weight instance of [Noto Sans SC](https://github.com/notofonts/noto-cjk/blob/main/Sans/Variable/TTF/Subset/NotoSansSC-VF.ttf) with the [SIL Open Font License](supabase/functions/generate-receipt/fonts/OFL.txt).
