import "server-only";

export function hasPdfHeader(bytes: Buffer) {
  return bytes.subarray(0, 1024).includes("%PDF-");
}

export async function readPdfPreview(bytes: Buffer): Promise<{ text: string; warnings: string[] }> {
  let text = "";
  try {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = getDocument({ data: Uint8Array.from(bytes), useSystemFonts: true });
    try {
      const pdf = await task.promise;
      const previewPages = Math.min(pdf.numPages, 12);
      for (let number = 1; number <= previewPages && text.length < 8_000; number++) {
        const page = await pdf.getPage(number);
        try {
          const content = await page.getTextContent();
          text += content.items.map((item) => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("") + "\n";
        } finally {
          page.cleanup();
        }
      }
    } finally {
      await task.destroy();
    }
    return { text: text.slice(0, 8_000), warnings: [] };
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.warn("PDF text preview unavailable.", { name });
    const warning = name === "PasswordException"
      ? "The PDF may be password protected. If analysis fails, upload an unlocked copy."
      : "The local text preview could not be generated. Gemini received the original PDF for analysis.";
    return { text: text.slice(0, 8_000), warnings: [warning] };
  }
}
