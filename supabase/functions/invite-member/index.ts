import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

Deno.serve(async (request) => {
  const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return fail(405, "POST required.");
  const token = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return fail(401, "Sign in again.");
  try {
    const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error } = await client.auth.getUser(token);
    if (error || !user) return fail(401, "Sign in again.");
    const scoped = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: caller } = await scoped.from("profiles").select("role").eq("id", user.id).single();
    if (caller?.role !== "admin") return fail(403, "Admin access required.");
    const input = await request.json().catch(() => null);
    const name = typeof input?.full_name === "string" ? input.full_name.trim() : "";
    const email = typeof input?.email === "string" ? input.email.trim() : "";
    if (!name || name.length > 150 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return fail(400, "Enter a name and valid email address.");
    }
    const { data, error: inviteError } = await client.auth.admin.inviteUserByEmail(email, {
      data: { full_name: name },
    });
    if (inviteError) return fail(400, "Invitation failed. Check for an existing account or email delivery limits.");
    return Response.json({ id: data.user.id }, { headers });
  } catch {
    return fail(500, "Could not confirm the invitation. Check the directory before retrying.");
  }
});
