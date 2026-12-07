import path from "node:path";
import { connectMongoose } from "@/lib/mongoose";
import { getTenderWorkspace } from "@/lib/tender-workspace";
import { Tender } from "@/models/Tender";
import { hasPdfHeader } from "@/lib/pdf-preview";

export const runtime = "nodejs";
const MAX_FILE_SIZE = 4 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([".pdf", ".docx", ".txt", ".rtf", ".jpg", ".jpeg", ".png"]);

function matchesFileSignature(ext: string, bytes: Uint8Array) {
  if (ext === ".docx") return bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (ext === ".png") return bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b);
  if (ext === ".jpg" || ext === ".jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (ext === ".rtf") return new TextDecoder().decode(bytes.slice(0, 5)).startsWith("{\\rtf");
  return true;
}

export async function POST(request: Request) {
  const workspaceOwner = await getTenderWorkspace(true);
  if (!workspaceOwner) return Response.json({ error: "This tender is not in your current workspace." }, { status: 404 });
  let data: FormData;
  try { data = await request.formData(); } catch { return Response.json({ error: "The upload request could not be read." }, { status: 400 }); }
  const file = data.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose a document to upload." }, { status: 400 });
  const extension = path.extname(file.name).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(extension)) return Response.json({ error: "Choose a PDF, DOCX, TXT, RTF, JPG, JPEG, or PNG file." }, { status: 415 });
  if (!file.size) return Response.json({ error: "The selected file is empty." }, { status: 400 });
  if (file.size > MAX_FILE_SIZE) return Response.json({ error: "For reliable Vercel uploads, files must be 4 MB or smaller." }, { status: 413 });
  const buffer = Buffer.from(await file.arrayBuffer());
  const validSignature = extension === ".pdf" ? hasPdfHeader(buffer) : matchesFileSignature(extension, buffer.subarray(0, 8));
  if (!validSignature) return Response.json({ error: "The file contents do not match its extension." }, { status: 415 });
  const mimeType = extension === ".pdf" ? "application/pdf" : extension === ".docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : extension === ".png" ? "image/png" : extension === ".jpg" || extension === ".jpeg" ? "image/jpeg" : extension === ".rtf" ? "application/rtf" : "text/plain";
  try {
    await connectMongoose();
    const tender = await Tender.create({ ownerId: workspaceOwner, originalName: file.name.replace(/[\\/\x00-\x1f]/g, "_").slice(0, 255), mimeType, size: file.size, fileData: buffer });
    return Response.json({ message: "Tender saved to your MongoDB workspace.", file: { id: tender._id.toString(), originalName: tender.originalName, size: tender.size, uploadedAt: tender.uploadedAt } }, { status: 201 });
  } catch (error) {
    console.error("Tender upload failed.", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "Could not save this tender to MongoDB. Check your MongoDB settings and try again." }, { status: 503 });
  }
}
