import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getSessionUserId } from "@/lib/auth";

const guestCookie = "tenderguide_guest_workspace";

export async function getTenderWorkspace(createGuest = false): Promise<string | null> {
  const userId = await getSessionUserId();
  if (userId) return userId;

  // Preserve the existing local demo while keeping hosted documents per browser.
  if (process.env.NODE_ENV === "development" && !process.env.VERCEL) return "public-workspace";

  const jar = await cookies();
  const guest = jar.get(guestCookie)?.value;
  if (guest && /^[a-f0-9]{64}$/.test(guest)) return `guest:${guest}`;
  if (!createGuest) return null;

  const token = randomBytes(32).toString("hex");
  jar.set(guestCookie, token, {
    httpOnly: true,
    secure: Boolean(process.env.VERCEL),
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return `guest:${token}`;
}
