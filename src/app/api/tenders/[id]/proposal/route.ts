import { getTenderWorkspace } from "@/lib/tender-workspace";
import { connectMongoose } from "@/lib/mongoose";
import { Tender } from "@/models/Tender";
import { evaluateProposal, geminiErrorResponse } from "@/lib/ai/tender-agent";
import { hasPdfHeader } from "@/lib/pdf-preview";
import type { TenderAIAnalysis } from "@/lib/workspace-store";

export const runtime = "nodejs";
export const maxDuration = 60;
type RouteContext = { params: Promise<{ id: string }> };
const MAX_PROPOSAL_SIZE = 4 * 1024 * 1024;

export async function POST(request: Request, context: RouteContext) {
  const workspaceOwner = await getTenderWorkspace();
  if (!workspaceOwner) return Response.json({ error: "This tender is not in your current workspace." }, { status: 404 });
  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id)) return Response.json({ error: "This tender ID is invalid." }, { status: 400 });
  if (!process.env.GEMINI_API_KEY?.trim()) return Response.json({ error: "Gemini is not configured. Set GEMINI_API_KEY in your local or Vercel environment." }, { status: 503 });
  let form: FormData;
  try { form = await request.formData(); } catch { return Response.json({ error: "Could not read the proposal upload." }, { status: 400 }); }
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return Response.json({ error: "Choose a proposal PDF to compare." }, { status: 400 });
  if (!file.name.toLowerCase().endsWith(".pdf")) return Response.json({ error: "Proposal comparison currently accepts PDF files." }, { status: 415 });
  if (file.size > MAX_PROPOSAL_SIZE) return Response.json({ error: "The proposal PDF must be 4 MB or smaller." }, { status: 413 });
  const buffer = Buffer.from(await file.arrayBuffer());
  if (!hasPdfHeader(buffer)) return Response.json({ error: "The file is missing a PDF header." }, { status: 415 });
  try {
    await connectMongoose();
    const tender = await Tender.findOne({ _id: id, ownerId: workspaceOwner }).select("extraction");
    const analysis = tender?.extraction && typeof tender.extraction === "object" ? (tender.extraction as { aiAnalysis?: TenderAIAnalysis }).aiAnalysis : null;
    if (!tender || !analysis) return Response.json({ error: "Extract tender requirements before checking a proposal." }, { status: 409 });
    const evaluation = await evaluateProposal({ tender: analysis, proposalText: "", pdf: buffer })
      .catch((error: unknown) => geminiErrorResponse(error, true));
    if (evaluation instanceof Response) return evaluation;
    tender.set({ proposal: { originalName: file.name.replace(/[\\/\x00-\x1f]/g, "_").slice(0, 255), mimeType: "application/pdf", size: file.size, fileData: buffer }, proposalEvaluation: evaluation, reportReady: false });
    await tender.save();
    return Response.json({ evaluation });
  } catch (error) {
    console.error("Could not load tender or save comparison.", { name: error instanceof Error ? error.name : "UnknownError" });
    return Response.json({ error: "Could not load or save the comparison in MongoDB. Check the database connection and try again." }, { status: 503 });
  }
}
