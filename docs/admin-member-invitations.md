# Member invitation rollout

1. Deploy the portal with the public `/accept-invite` route. Set Supabase Auth Site URL to the portal origin, without a trailing slash. For production this is `https://jcntga.vercel.app`.
2. In Supabase Auth email templates, apply the **Invite user** HTML from `supabase/templates/invite.html`. The link passes the token hash in the fragment. Keep the recovery template separate. Check SMTP delivery settings.
3. Deploy `supabase functions deploy invite-member` against the intended project. The function verifies the bearer token with Auth and reads the caller's profile through RLS before using the server-only admin API. No service key belongs in Vite.
4. In staging, confirm unsigned requests receive 401 and ordinary members receive 403. Invite a controlled email through Member Directory. Confirm the new profile has the member role and pending status, the invitation opens password setup, the link cannot be reused, and the original admin session remains signed in.
5. Verify the profile edit, filtered CSV download, and a scheduled announcement using a separate member session. Confirm the post appears at publication and disappears at expiry. Times are Malaysia time.

The existing Auth trigger creates the profile. No database migration is required. If delivery is uncertain, check Auth users and the directory before retrying. The directory editor deliberately leaves sign-in email and role unchanged.
