import { redirect } from "next/navigation";
import Link from "next/link";
import mongoose from "mongoose";
import { getSessionUserId } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { User } from "@/models/User";

export const dynamic = "force-dynamic";

export default async function AccountsPage() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");
  if (!mongoose.isValidObjectId(userId)) redirect("/");
  await connectMongoose();
  const admin = await User.findOne({ _id: userId, role: "admin" }).select("_id");
  if (!admin) redirect("/");
  const accounts = await User.find().select("name email role createdAt lastLoginAt").sort({ createdAt: -1 }).limit(200).lean();

  return <main className="min-h-screen bg-[#f5f7fb] px-5 py-10 text-slate-900 sm:px-8">
    <div className="mx-auto max-w-4xl">
      <Link href="/" className="text-sm text-blue-700 hover:underline">← Back to TenderGuide</Link>
      <h1 className="mt-5 text-3xl font-bold tracking-tight">Registered accounts</h1>
      <p className="mt-2 text-sm text-slate-600">Account name, email, registration time, and last sign-in. Passwords are never shown or stored as plain text.</p>
      <div className="mt-7 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Name</th><th className="px-5 py-3">Email</th><th className="px-5 py-3">Role</th><th className="px-5 py-3">Registered</th><th className="px-5 py-3">Last sign-in</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{accounts.map((account) => <tr key={account._id.toString()}><td className="px-5 py-4 font-medium">{account.name}</td><td className="px-5 py-4">{account.email}</td><td className="px-5 py-4 text-slate-600">{account.role}</td><td className="px-5 py-4 text-slate-600">{account.createdAt.toLocaleString()}</td><td className="px-5 py-4 text-slate-600">{account.lastLoginAt.toLocaleString()}</td></tr>)}</tbody>
        </table></div>
        {accounts.length === 0 && <p className="p-6 text-sm text-slate-500">No accounts yet.</p>}
      </div>
    </div>
  </main>;
}
