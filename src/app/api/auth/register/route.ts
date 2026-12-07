import { hash } from "bcryptjs";
import { connectMongoose } from "@/lib/mongoose";
import { User } from "@/models/User";
import { createSession } from "@/lib/auth";

export async function POST(request: Request) {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    return Response.json({ error: "Account setup is not configured yet. Set SESSION_SECRET to a random value of at least 32 characters." }, { status: 503 });
  }

  let body: { name?: unknown; email?: unknown; password?: unknown; adminSetupCode?: unknown };
  try { body = await request.json(); } catch { return Response.json({ error: "Please submit the form again." }, { status: 400 }); }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const adminSetupCode = typeof body.adminSetupCode === "string" ? body.adminSetupCode : "";
  if (name.length < 2 || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return Response.json({ error: "Enter a name and a valid email address." }, { status: 400 });
  }
  const passwordBytes = new TextEncoder().encode(password).length;
  if (password.length < 10 || passwordBytes > 72) {
    return Response.json({ error: "Use at least 10 characters and keep the password under 72 bytes." }, { status: 400 });
  }

  try {
    await connectMongoose();
    const now = new Date();
    const isAdmin = Boolean(process.env.ADMIN_SETUP_KEY && adminSetupCode && adminSetupCode === process.env.ADMIN_SETUP_KEY);
    const user = await User.create({ name, email, passwordHash: await hash(password, 12), role: isAdmin ? "admin" : "user", createdAt: now, lastLoginAt: now });
    await createSession(user._id.toString());
    return Response.json({ message: "Account created." }, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      return Response.json({ error: "An account with this email already exists. Please sign in." }, { status: 409 });
    }
    const failure = error as { name?: string; code?: number | string };
    console.error("Account registration failed.", { name: failure.name, code: failure.code });
    if (failure.code === "ETIMEDOUT" || failure.code === "ETIMEOUT" || failure.name === "MongoServerSelectionError" || failure.name === "MongooseServerSelectionError") {
      return Response.json({ error: "The app timed out while reaching MongoDB. The current network may block MongoDB connections, or Atlas may not allow this connection yet." }, { status: 503 });
    }
    return Response.json({ error: "Account setup is unavailable. Check the MongoDB settings and try again." }, { status: 503 });
  }
}
