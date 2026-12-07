import { connectMongoose } from "@/lib/mongoose";
import { getTenderWorkspace } from "@/lib/tender-workspace";
import { Tender } from "@/models/Tender";

export const runtime = "nodejs";

export async function GET() {
  const workspaceOwner = await getTenderWorkspace();
  if (!workspaceOwner) return Response.json({ tenders: [] });
  try {
    await connectMongoose();
    const tenders = await Tender.find({ ownerId: workspaceOwner }).sort({ uploadedAt: -1 }).select("originalName size uploadedAt extraction reviews reviewComplete reportReady isSaved proposalEvaluation proposal.originalName").lean();
    return Response.json({ tenders: tenders.map((tender) => ({ id: String(tender._id), originalName: tender.originalName, size: tender.size, uploadedAt: tender.uploadedAt, extraction: tender.extraction ?? null, reviews: tender.reviews ?? {}, reviewComplete: tender.reviewComplete === true, reportReady: tender.reportReady === true, isSaved: tender.isSaved === true, proposalEvaluation: tender.proposalEvaluation ?? null, proposalName: tender.proposal?.originalName })) });
  } catch {
    return Response.json({ error: "Could not load tenders from MongoDB." }, { status: 503 });
  }
}
