import type { LetterDocument } from "../core/letters";

/** The built-in PDF fonts have no naira sign or dotted Yoruba and Igbo letters, so those are written another way. */
export const pdfText = (text: string) => text.replace(/₦/g, "NGN ").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').normalize("NFC").replace(/[^\x00-\xff]/g, (c) => c.normalize("NFD").replace(/[^\x00-\xff]/g, ""));

const LEFT = 22, RIGHT = 188, BOTTOM = 272;

/** Builds a real A4 PDF with selectable text. The library loads only when someone asks for a file. */
export async function letterPdf(d: LetterDocument) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  let y = 20;
  const write = (text: string, { size = 11, bold = false, gap = 3, color = 40 } = {}) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(color);
    const step = size * 0.5;
    for (const line of pdf.splitTextToSize(pdfText(text), RIGHT - LEFT) as string[]) {
      if (y > BOTTOM) { pdf.addPage(); y = 24; }
      pdf.text(line, LEFT, y);
      y += step;
    }
    y += gap;
  };
  pdf.setFillColor(104, 75, 193).roundedRect(LEFT, 14, 14, 14, 2.5, 2.5, "F");
  pdf.setFont("helvetica", "bold").setFontSize(12).setTextColor(255).text(pdfText(d.company.initials), LEFT + 7, 22.4, { align: "center" });
  pdf.setTextColor(40).setFontSize(15).text(pdfText(d.company.name), LEFT + 19, 20);
  pdf.setFont("helvetica", "normal").setFontSize(9).setTextColor(100).text(pdfText(d.company.details), LEFT + 19, 25.5);
  pdf.setDrawColor(104, 75, 193).setLineWidth(0.6).line(LEFT, 32, RIGHT, 32);
  y = 42;
  write(`Date: ${d.date}`, { gap: 0.5 });
  write(`Reference: ${d.reference}`, { gap: 6 });
  d.to.forEach((line, index) => write(line, { bold: index === 0, gap: index === d.to.length - 1 ? 7 : 0 }));
  write(d.greeting, { gap: 4 });
  write(d.title, { size: 13, bold: true, gap: 4 });
  d.body.forEach((paragraph) => write(paragraph));
  // Keep the signature together instead of leaving it alone across a page break.
  if (y > BOTTOM - 28) { pdf.addPage(); y = 24; }
  y += 3;
  write("Yours sincerely,", { gap: 10 });
  write(d.signedBy, { bold: true, gap: 0 });
  write(`For ${d.company.name}`, { gap: 6 });
  if (d.response) { write("Employee's response", { bold: true, gap: 1 }); write(d.response); }
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page).setFont("helvetica", "normal").setFontSize(8).setTextColor(120);
    pdf.text(pdfText(`${d.company.name} | Private and confidential`), LEFT, 287);
    pdf.text(`Page ${page} of ${pages}`, RIGHT, 287, { align: "right" });
  }
  return pdf;
}

export async function downloadLetter(d: LetterDocument): Promise<string> {
  try {
    const name = `${pdfText(`${d.to[0]} ${d.title}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.pdf`;
    (await letterPdf(d)).save(name);
    return `Saved ${name}`;
  } catch {
    return "The PDF couldn't be made. Try again, or use Print.";
  }
}
