import mammoth from "mammoth";
import { createWorker } from "tesseract.js";
import { getTenderWorkspace } from "@/lib/tender-workspace";
import { connectMongoose } from "@/lib/mongoose";
import { Tender } from "@/models/Tender";
import { analyzeTender, geminiErrorResponse } from "@/lib/ai/tender-agent";
import { hasPdfHeader, readPdfPreview } from "@/lib/pdf-preview";
import type { TenderAIAnalysis, TenderRequirement } from "@/lib/workspace-store";

export const runtime = "nodejs";
export const maxDuration = 60;
type RouteContext = { params: Promise<{ id: string }> };
const MAX_DOCUMENT_TEXT_LENGTH = 1_000_000;
const MAX_PARAGRAPH_LENGTH = 2_000;

async function readDocumentText(extension: string, buffer: Buffer) {
  let text = "";
  const warnings: string[] = [];
  if (extension === ".docx") {
    const result = await mammoth.extractRawText({ buffer });
    text = result.value;
    warnings.push(...result.messages.map((message) => message.message));
  } else if (extension === ".txt") {
    text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
  } else if (extension === ".rtf") {
    text = new TextDecoder("utf-8", { fatal: false }).decode(buffer).replace(/\\'[0-9a-f]{2}/gi, " ").replace(/\\par[d]?\b/g, "\n").replace(/\\'[a-z]+-?\d* ?/gi, " ").replace(/\\[{}\\]/g, " ").replace(/\{\\\*[^{}]*\}/g, " ").replace(/[{}]/g, " ");
  } else {
    const worker = await createWorker("eng");
    try {
      const result = await worker.recognize(buffer);
      text = result.data.text;
      if (result.data.confidence < 55) warnings.push("Image text recognition confidence is low. Compare it with the original image.");
    } finally { await worker.terminate(); }
  }
  return { text, warnings };
}

function makeRequirements(analysis: TenderAIAnalysis): TenderRequirement[] {
  const groups: Array<[string, string[]]> = [
    ["Eligibility", analysis.dynamic_requirements.eligibility_criteria],
    ["Technical", analysis.dynamic_requirements.technical_specifications],
    ["Financial", analysis.dynamic_requirements.financial_conditions],
    ["Documents and compliance", analysis.dynamic_requirements.mandatory_documents_list],
  ];
  return groups.flatMap(([category, entries]) => entries.map((raw, index) => ({
    paragraphIndex: index + 1,
    reference: `${category} item ${index + 1}`,
    text: raw.length > MAX_PARAGRAPH_LENGTH ? `${raw.slice(0, MAX_PARAGRAPH_LENGTH)}…` : raw,
    categories: [{ category, matchedTerms: ["Gemini extracted"] }],
  })));
}

export async function POST(_request: Request, context: RouteContext) {
  const workspaceOwner = await getTenderWorkspace();
  if (!workspaceOwner) return Response.json({ error: "This tender is not in your current workspace." }, { status: 404 });
  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id)) return Response.json({ error: "This tender ID is invalid." }, { status: 400 });
  if (!process.env.GEMINI_API_KEY?.trim()) return Response.json({ error: "Gemini is not configured. Set GEMINI_API_KEY in your local or Vercel environment." }, { status: 503 });
  try {
    await connectMongoose();
    const tender = await Tender.findOne({ _id: id, ownerId: workspaceOwner }).select("+fileData +rawText");
    if (!tender) return Response.json({ error: "Tender not found in your account. Upload it again if needed." }, { status: 404 });
    const extension = tender.originalName.toLowerCase().match(/\.[^.]+$/)?.[0] ?? "";
    if (!Buffer.isBuffer(tender.fileData) || !tender.fileData.length) {
      return Response.json({ error: "This tender has no stored document. Upload the original again." }, { status: 422 });
    }
    const bytes = tender.fileData;
    const isPdf = tender.mimeType === "application/pdf" || extension === ".pdf";
    if (isPdf && !hasPdfHeader(bytes)) {
      return Response.json({ error: "The stored file is missing a PDF header. Upload a valid PDF." }, { status: 422 });
    }
    let parsed: Awaited<ReturnType<typeof readDocumentText>>;
    try { parsed = isPdf ? await readPdfPreview(bytes) : await readDocumentText(extension, bytes); }
    catch { return Response.json({ error: `Could not read this ${extension.slice(1).toUpperCase()} file. Save a fresh copy and upload it again.` }, { status: 422 }); }
    if (!parsed.text.trim() && !isPdf) return Response.json({ error: "No readable text was found. Use a clearer image or a text-based document." }, { status: 422 });
    const truncated = parsed.text.length > MAX_DOCUMENT_TEXT_LENGTH;
    const text = parsed.text.slice(0, MAX_DOCUMENT_TEXT_LENGTH);
    const paragraphs = text.split(/\n+/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
    const result = await analyzeTender(isPdf ? { text: "", pdf: bytes } : { text })
      .catch((error: unknown) => geminiErrorResponse(error, isPdf));
    if (result instanceof Response) {
      const { error } = await result.json() as { error: string };
      return Response.json({ error, rawTextPreview: text.slice(0, 2_000) }, { status: result.status, headers: result.headers });
    }
    const { analysis, model } = result;
    const metadata = analysis.tender_metadata;
    const extraction = {
      method: `Gemini analysis (${model})`, paragraphsRead: paragraphs.length, rawTextPreview: text.slice(0, 2_000),
      tenderDetails: [
        ["Tender / project name", metadata.title], ["Tender / reference number", metadata.reference_no], ["Department / section", metadata.issuing_authority],
        ["Category", metadata.category], ["Submission deadline", metadata.submission_deadline], ["Estimated budget / security", metadata.estimated_budget_or_security],
      ].map(([name, value]) => ({ name: name as string, value: ["Not found", "Not specified"].includes(value as string) ? null : value as string, paragraphIndex: null, sourceText: null })),
      requirements: makeRequirements(analysis), aiAnalysis: analysis, truncated,
      warnings: [...parsed.warnings, ...(truncated ? ["Extracted text was shortened to fit safe processing limits."] : []), ...(isPdf && !text.trim() && !parsed.warnings.length ? ["No selectable text was found in the preview. Gemini analyzed the original PDF."] : []), "Check AI findings against the original tender before making a bid decision."],
    };
    tender.rawText = text;
    tender.extraction = extraction;
    tender.reviews = {};
    tender.reviewComplete = false;
    tender.reportReady = false;
    await tender.save();
    return Response.json(extraction);
  } catch (error) {
    console.error("Could not load or update tender.", { name: error instanceof Error ? error.name : "UnknownError" });
    return Response.json({ error: "Could not load or save this analysis in MongoDB. Check the database connection and try again." }, { status: 503 });
  }
}
