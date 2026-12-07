import { compare } from "bcryptjs";
import { connectMongoose } from "@/lib/mongoose";
import { User } from "@/models/User";
import { createSession } from "@/lib/auth";

export async function POST(request: Request) {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    return Response.json({ error: "Sign-in is not configured yet. Set SESSION_SECRET to a random value of at least 32 characters." }, { status: 503 });
  }

  let body: { email?: unknown; password?: unknown };
  try { body = await request.json(); } catch { return Response.json({ error: "Please submit the form again." }, { status: 400 }); }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const passwordBytes = new TextEncoder().encode(password).length;
  if (!email || !password || passwordBytes > 72) return Response.json({ error: "Enter your email and a valid password." }, { status: 400 });

  try {
    await connectMongoose();
    const account = await User.findOne({ email }).select("+passwordHash");
    if (!account || !(await compare(password, account.passwordHash))) {
      return Response.json({ error: "Email or password is incorrect." }, { status: 401 });
    }
    account.lastLoginAt = new Date();
    await account.save();
    await createSession(account._id.toString());
    return Response.json({ message: "Signed in." });
  } catch {
    return Response.json({ error: "Sign-in is unavailable. Check the MongoDB settings and try again." }, { status: 503 });
  }
}
