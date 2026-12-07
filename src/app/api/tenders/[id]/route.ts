import { getTenderWorkspace } from "@/lib/tender-workspace";
import { connectMongoose } from "@/lib/mongoose";
import { Tender } from "@/models/Tender";
type RouteContext = { params: Promise<{ id: string }> };
export const runtime = "nodejs";

export async function PATCH(request: Request, context: RouteContext) {
  const workspaceOwner = await getTenderWorkspace();
  if (!workspaceOwner) return Response.json({ error: "This tender is not in your current workspace." }, { status: 404 });
  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id)) return Response.json({ error: "This tender ID is invalid." }, { status: 400 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid update." }, { status: 400 }); }
  const update: Record<string, unknown> = {};
  if (body.reset === true) Object.assign(update, { extraction: null, reviews: {}, reviewComplete: false, reportReady: false, proposalEvaluation: null, proposal: null });
  else {
    if (body.reviews !== undefined) {
      if (!body.reviews || typeof body.reviews !== "object" || Array.isArray(body.reviews) || Object.keys(body.reviews).length > 500 || Object.entries(body.reviews as Record<string, unknown>).some(([key, value]) => key.length > 500 || typeof value !== "string" || value.length > 100)) return Response.json({ error: "Review data is invalid." }, { status: 400 });
      update.reviews = body.reviews;
    }
    if (typeof body.reviewComplete === "boolean") update.reviewComplete = body.reviewComplete;
    if (typeof body.reportReady === "boolean") update.reportReady = body.reportReady;
    if (typeof body.isSaved === "boolean") update.isSaved = body.isSaved;
  }
  if (!Object.keys(update).length) return Response.json({ error: "There are no supported changes to save." }, { status: 400 });
  try {
    await connectMongoose();
    const result = await Tender.updateOne({ _id: id, ownerId: workspaceOwner }, { $set: update });
    if (!result.matchedCount) return Response.json({ error: "Tender not found in your account." }, { status: 404 });
    return Response.json({ message: "Tender updates saved." });
  } catch { return Response.json({ error: "Could not save this update to MongoDB." }, { status: 503 }); }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const workspaceOwner = await getTenderWorkspace();
  if (!workspaceOwner) return Response.json({ error: "This tender is not in your current workspace." }, { status: 404 });
  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id)) return Response.json({ error: "This tender ID is invalid." }, { status: 400 });
  try {
    await connectMongoose();
    const result = await Tender.deleteOne({ _id: id, ownerId: workspaceOwner });
    if (!result.deletedCount) return Response.json({ error: "Tender not found in your account." }, { status: 404 });
    return Response.json({ message: "Tender and its saved analysis were removed." });
  } catch { return Response.json({ error: "Could not remove this tender from MongoDB." }, { status: 503 }); }
}
