import assert from "node:assert/strict";
import { renderReceipt } from "./receipt-pdf.ts";

const snapshot = {
  receipt_number: "JCNTGA-RCP-20261209-0001",
  payer_name: "Chan Mei Ling",
  guide_license_no: "TG-012345",
  years: 2,
  amount_rm: 200,
  approved_at: "2026-12-08T16:30:00Z",
};

Deno.test("renders the official receipt PDF with built-in Helvetica", async () => {
  const pdf = await renderReceipt(snapshot);
  assert.equal(pdf.type, "application/pdf");
  assert.ok(pdf.size > 1000 && pdf.size < 5 * 1024 * 1024);
  const contents = await pdf.text();
  assert.match(contents, /^%PDF-[\d.]+/);
  assert.match(contents, /\/BaseFont \/Helvetica\b/);
  assert.doesNotMatch(contents, /\/FontFile\d?\b/);
});

Deno.test("wraps a long payer name and accepts a missing guide license", async () => {
  const pdf = await renderReceipt({
    ...snapshot,
    payer_name: "Alicia Noor ".repeat(20).trim(),
    guide_license_no: null,
  });
  const contents = await pdf.text();
  assert.match(contents, /\/Count 1\b/);
  assert.match(contents, /%%EOF\s*$/);
});
