# Sprint 3 rollout

Apply migrations 014 and 015 after 013 before deploying the dashboard. Run tests/run_local.sh on disposable PostgreSQL only.

## AP-14

Query member_expiry with the signed-in user's client. The view uses profiles RLS and the existing phone column. Filter expiry_status by expired, expiring_soon (0–30 days inclusive), valid or unknown. Days are measured in Kuala Lumpur. The directory keeps pending and deceased labels and includes expiring members in the active filter.

## AP-17

Admins insert title and body into announcements. Leave published_at null for drafts. Set published_at to publish or schedule, and optionally set expires_at. Signed-in readers see only published, unexpired rows. Use the private announcements bucket with paths starting with the announcement UUID followed by a slash and filename. PDF, JPEG and PNG up to 5 MiB are accepted. Download with the authenticated client. Remove attachments through Storage before deleting a post. Orphaned files remain accessible to admins for cleanup.

## AP-21

Use a verified sender with link tracking disabled. SMTP changes affect all Auth email. Record existing settings and keep previous provider credentials available for rollback. Check the [Supabase Auth configuration API](https://supabase.com/docs/reference/api/v1-update-auth-service-config).

1. Inject SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN (Auth config read/write), PORTAL_ORIGIN (HTTPS, no trailing slash), SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM into a trusted administrative shell. Never use VITE_ for secrets.
2. Run node scripts/configure-recovery.mjs for read-only checks. Verify the target project and sender. Run node scripts/configure-recovery.mjs --apply to set SMTP, add the exact reset redirect and install the recovery template. The script preserves existing redirects. Check the Supabase dashboard after applying.
3. Follow the [staging and production activation checklist](jcntga-database-handover.md). Repeat configuration for the production origin if staging uses a different origin. Verify email delivery, expired and reused links, password change and sign-in on each target. If delivery fails, disable VITE_ENABLE_PASSWORD_RECOVERY and rebuild, then restore the prior Auth settings.
4. Run node --test tests/recovery.test.mjs for mocked configuration checks. These do not send email.
