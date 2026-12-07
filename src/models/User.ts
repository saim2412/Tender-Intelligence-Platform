import mongoose, { Schema } from "mongoose";

const UserSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["admin", "user"], default: "user", required: true },
  createdAt: { type: Date, default: Date.now, required: true },
  lastLoginAt: { type: Date, default: Date.now, required: true },
}, { collection: "users", versionKey: false });

export const User = mongoose.models.User || mongoose.model("User", UserSchema);
