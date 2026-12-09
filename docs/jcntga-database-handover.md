# JCNTGA database, privacy and handover

JCNTGA's website runs on Vercel. The database is PostgreSQL, hosted by Supabase. Supabase Auth manages sign-in, and Supabase Storage keeps uploaded files and generated receipts. This document describes the repository configuration, including migration 010.

## What we store and who can see it

| Where | What it contains | Access through the website |
| --- | --- | --- |
| `auth.users` | Sign-in account and email | Supabase Auth manages accounts. Members sign in using their own credentials. |
| `profiles` | Contact details, identity number, emergency contact, languages, membership status and expiry, and guide licence number | A member can see their own profile and edit permitted fields. Authorized admins can view member profiles and maintain licence numbers. |
| `renewals` | The member's renewal period, amount, review result and file references | The member can see their own renewal history. Authorized admins review requests. |
| `receipts` | Approved renewal reference, receipt number, payer name, licence number, fee, publication status and file reference | Published official receipts are available to their owner and authorized admins. |
| `courses` | Course title, start time, capacity and booked seat count | Course details are readable without signing in. Authorized admins can create courses. |
| `course_registrations` | Course reference, guest form details and registration time | The booking service accepts registrations. The registration table has no direct read access through member, guest, or app-admin accounts. |
| `member_bank_details` | Optional bank name and last four digits of the account number | Only the account owner can read or change their entry through the website. The member directory has no access. These details are for reference and cannot be used to make payments. |

Each sign-in account has one profile. A profile can have multiple renewals and one optional bank entry. A renewal can have one official receipt. A course can have multiple guest registrations.

| Private storage | Content and access |
| --- | --- |
| `payment-proofs` | Uploaded renewal payment proofs. The owner and authorized admins can read them. The admin preview link expires after 60 seconds. |
| `receipts` and `official-receipts` | Legacy and official receipt PDFs. The owner and authorized admins can read permitted files. |
| `member-avatars` | One profile picture per account. The member can view, change or remove their own picture. |

Database rules check the active account on each request. Supabase project owners and privileged operators have broader infrastructure access. Confirm which JCNTGA accounts should own the project and which staff should have an app-admin role. Share this schema using fictional examples. Keep project credentials and member data in approved private channels.

## Privacy demonstration

Use a staging project with fictional test accounts. Show that Member A can open their own profile, picture, bank entry and renewal. Verify that Member A's session cannot read or change Member B's data. Show that an authorized admin can review renewal proofs while the app-admin account cannot view another member's photo or bank entry. The SQL tests cover these permission boundaries.

## Recovery and rollout

1. Apply the database migrations through `010_member_profile_privacy.sql` in staging before deploying the matching frontend. Verify permissions with two member accounts and an app-admin account.
2. In Supabase Auth, allow the website's exact `/reset-password` redirect URL. Set the Reset Password email template to [recovery.html](../supabase/templates/recovery.html) and configure the association's email delivery provider. Set VITE_ENABLE_PASSWORD_RECOVERY=true on a staging build and verify a reset with a test email inbox. Check an expired link, a successful reset and sign-in with the new password. Enable the same variable in production and rebuild after the email setup passes.
3. For database recovery, confirm the backup schedule, retention, responsible owner and recovery targets. Database backups contain file references. Back up the private Storage files separately and test restoring both the database and the files into an isolated environment.
4. Replace the existing JCNTGA wordmark shown on the sign-in page with the official association artwork when the secretary supplies it.

## Costs and payment to confirm with JCNTGA

| Item | Decision needed |
| --- | --- |
| Project development and handover | Confirm the one-time fee, if any, and what work and handover it covers. |
| Website and database hosting | Confirm which JCNTGA account owns and pays for Vercel, Supabase, the domain and reset-email delivery. Choose plans based on expected usage and recovery needs. See [Vercel plans](https://vercel.com/pricing) and [Supabase plans](https://supabase.com/pricing). |
| Association payments | Confirm whether the payment question also covers collecting renewal fees through the website. The existing flow records proof uploads for review. Confirm any online payments and the purpose of member bank fields before collecting more financial information. |

[Supabase database backup guidance](https://supabase.com/docs/guides/platform/backups) · [SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp) · [Auth redirect setup](https://supabase.com/docs/guides/auth/redirect-urls)
