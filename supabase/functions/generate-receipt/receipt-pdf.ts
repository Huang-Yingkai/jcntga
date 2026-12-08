import { jsPDF } from "jspdf";
import { Buffer } from "node:buffer";

export interface ReceiptSnapshot {
  receipt_number: string;
  payer_name: string;
  guide_license_no: string | null;
  years: number;
  amount_rm: number;
  approved_at: string;
}

const fontFile = "NotoSansSC-Regular.ttf";
const fontUrl = new URL(`./fonts/${fontFile}`, import.meta.url);
const associationName = "Persatuan Pemandu Pelancong Bandar dan Alam Semula Jadi Johor (JCNTGA)";
const approvalDateFormat = new Intl.DateTimeFormat("en-MY", {
  day: "2-digit",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Kuala_Lumpur",
});

let fontData: string | undefined;

export async function renderReceipt(snapshot: ReceiptSnapshot): Promise<Blob> {
  fontData ??= Buffer.from(await Deno.readFile(fontUrl)).toString("base64");
  const doc = new jsPDF({ format: "a4", compress: true, putOnlyUsedFonts: true });
  doc.addFileToVFS(fontFile, fontData);
  doc.addFont(fontFile, "NotoSansSC", "normal");
  doc.setProperties({
    title: "JCNTGA Official PDF Receipt",
    subject: snapshot.receipt_number,
    author: associationName,
  });

  const fields = [
    ["Receipt Reference No.", snapshot.receipt_number],
    ["Member / Payer Name", snapshot.payer_name],
    ["Guide License No.", snapshot.guide_license_no ?? "Not on file"],
    ["Transaction Description", `${snapshot.years}-Year Membership Renewal`],
    ["Transaction Date (Approval Date)", approvalDateFormat.format(new Date(snapshot.approved_at))],
    ["Amount Paid (RM)", `RM ${Number(snapshot.amount_rm).toFixed(2)}`],
    ["Status", "Verified / Approved"],
  ];

  function drawHeader() {
    doc.setFillColor("#0f172a");
    doc.roundedRect(18, 18, 174, 46, 3, 3, "F");
    doc.setFillColor("#f59e0b");
    doc.rect(25, 26, 11, 1, "F");
    doc.setTextColor("#fcd34d").setFont("helvetica", "bold").setFontSize(11);
    doc.text(associationName, 25, 36);
    doc.setTextColor("#ffffff").setFontSize(24);
    doc.text("Official PDF Receipt", 25, 49);
    doc.setTextColor("#e2e8f0").setFont("helvetica", "normal").setFontSize(10);
    doc.text("Registration PPM-042-01-26012012", 25, 57);
  }

  drawHeader();
  let y = 82;
  for (const [label, value] of fields) {
    doc.setFont("NotoSansSC", "normal").setFontSize(12);
    const lines: string[] = doc.splitTextToSize(value, 100);
    for (const [index, line] of lines.entries()) {
      if (y > 263) {
        doc.addPage();
        drawHeader();
        y = 82;
      }

      if (index === 0) {
        doc.setTextColor("#475569").setFont("helvetica", "bold").setFontSize(10);
        doc.text(label, 25, y);
      }
      doc.setTextColor(label === "Status" ? "#166534" : "#0f172a");
      doc.setFont("NotoSansSC", "normal").setFontSize(12);
      doc.text(line, 85, y);
      y += 7;
    }

    doc.setDrawColor("#e2e8f0");
    doc.line(25, y, 185, y);
    y += 9;
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setTextColor("#475569").setFont("helvetica", "normal").setFontSize(9);
    doc.text("01-04, Blok F, Jalan Molek 3/19, Taman Molek, 81100 Johor Bahru, Johor | jcntga@gmail.com", 25, 275);
    doc.text("MOTAC license renewal and CTRE courses | Nature 2 CTRE/yr | City 3 CTRE/yr", 25, 279);
    doc.text(`${page} / ${pages}`, 185, 279, { align: "right" });
  }

  return new Blob([doc.output("arraybuffer")], { type: "application/pdf" });
}
