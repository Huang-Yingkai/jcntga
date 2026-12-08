import { createClient } from "@supabase/supabase-js";
import { renderReceipt, type ReceiptSnapshot } from "./receipt-pdf.ts";

type ReceiptRecord = Omit<ReceiptSnapshot, "payer_name"> & {
  payer_name: string | null;
  renewal_id: string;
  user_id: string;
  storage_path: string;
  created_at: string;
  ready_at: string | null;
};

const bucket = "official-receipts";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function json(payload: object, status = 200) {
  return Response.json(payload, { headers, status });
}

function receiptError(stage: string, error: unknown) {
  // Avoid logging payer details, storage paths, session tokens, or raw API errors.
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  console.error("Official receipt generation failed", { stage, code });
  return json({ error: "Unable to publish the receipt. Please try again." }, 500);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers, status: 204 });
  if (request.method !== "POST") return json({ error: "Use POST to generate a receipt." }, 405);

  const token = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return json({ error: "Sign in to generate a receipt." }, 401);

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return json({ error: "Sign in to generate a receipt." }, 401);

    const body = await request.json().catch(() => null);
    if (
      typeof body?.renewal_id !== "string" || !uuid.test(body.renewal_id) ||
      (body.regenerate !== undefined && typeof body.regenerate !== "boolean")
    ) {
      return json({ error: "Provide a valid renewal ID and optional regenerate flag." }, 400);
    }

    const { data: receipt, error: prepareError } = await supabase
      .rpc("prepare_official_receipt", { p_renewal_id: body.renewal_id, p_actor_id: user.id })
      .single<ReceiptRecord>();

    if (prepareError) {
      switch (prepareError.code) {
        case "P0002":
          return json({ error: "Renewal not found." }, 404);
        case "22023":
          return json({ error: "A receipt is available after the renewal is approved." }, 409);
        case "23514":
          return json({ error: "Ask an administrator to verify the approval date for this renewal." }, 409);
        default:
          return receiptError("prepare", prepareError);
      }
    }

    const { payer_name, renewal_id, receipt_number, storage_path, user_id, created_at, ready_at } = receipt;
    if (!payer_name) {
      return json({ error: "Add the member's full name to their profile, then try again." }, 409);
    }

    if (!ready_at || body.regenerate) {
      const pdf = await renderReceipt({ ...receipt, payer_name });
      const { error: uploadError } = await supabase.storage.from(bucket).upload(storage_path, pdf, {
        cacheControl: "0",
        contentType: "application/pdf",
        upsert: true,
      });
      if (uploadError) return receiptError("upload", uploadError);

      if (!ready_at) {
        const { error: publishError } = await supabase.from("receipts")
          .update({ ready_at: new Date().toISOString() })
          .eq("renewal_id", renewal_id)
          .is("ready_at", null);
        if (publishError) return receiptError("publish", publishError);
      }
    }

    return json({ renewal_id, receipt_number, storage_path, user_id, created_at });
  } catch (error) {
    return receiptError("request", error);
  }
});
