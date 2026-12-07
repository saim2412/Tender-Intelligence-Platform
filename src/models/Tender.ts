import mongoose, { Schema } from "mongoose";

const TenderSchema = new Schema({
  ownerId: { type: String, required: true, index: true },
  originalName: { type: String, required: true, maxlength: 255 },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  fileData: { type: Buffer, required: true, select: false },
  rawText: { type: String, default: "", select: false },
  extraction: { type: Schema.Types.Mixed, default: null },
  reviews: { type: Schema.Types.Mixed, default: {} },
  reviewComplete: { type: Boolean, default: false },
  reportReady: { type: Boolean, default: false },
  isSaved: { type: Boolean, default: false },
  proposal: {
    originalName: String,
    mimeType: String,
    size: Number,
    fileData: { type: Buffer, select: false },
  },
  proposalEvaluation: { type: Schema.Types.Mixed, default: null },
}, { timestamps: { createdAt: "uploadedAt", updatedAt: true }, minimize: false });

TenderSchema.index({ ownerId: 1, uploadedAt: -1 });

export const Tender = mongoose.models.Tender || mongoose.model("Tender", TenderSchema);
