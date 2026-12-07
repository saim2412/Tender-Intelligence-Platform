"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { selectTender } from "@/lib/workspace-store";
import { useWorkspaceSettings, useSavedTenders } from "./workspace-data";

type Notice = { id: string; tenderId: string; title: string; detail: string; level: "Urgent" | "Attention" | "Information"; date: string };
const DISMISSED_KEY = "tenderguide-dismissed-notifications-v1";
function subscribeToDismissals(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function readDismissals() {
  try { return localStorage.getItem(DISMISSED_KEY) ?? "[]"; } catch { return "[]"; }
}

function parseDismissals(snapshot: string): string[] {
  try {
    const ids: unknown = JSON.parse(snapshot);
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch { return []; }
}

function buildNotices(tenders: ReturnType<typeof useSavedTenders>, deadlinesOn: boolean, risksOn: boolean): Notice[] {
  const notices: Notice[] = [];
  for (const tender of tenders) {
    const analysis = tender.extraction?.aiAnalysis;
    const deadline = analysis?.tender_metadata.submission_deadline;
    if (deadlinesOn && deadline && !/not found|not specified/i.test(deadline)) {
      const time = Date.parse(deadline);
      if (Number.isFinite(time)) {
        const daysLeft = Math.ceil((time - Date.now()) / 86_400_000);
        if (daysLeft < 0) notices.push({ id: `${tender.id}:deadline`, tenderId: tender.id, title: "Submission deadline may have passed", detail: `${deadline} · verify the official notice for any updates.`, level: "Urgent", date: deadline });
        else if (daysLeft <= 14) notices.push({ id: `${tender.id}:deadline`, tenderId: tender.id, title: `Submission deadline in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`, detail: `${deadline} · confirm the time zone and submission method in the source tender.`, level: daysLeft <= 3 ? "Urgent" : "Attention", date: deadline });
      }
    }
    if (risksOn) for (const risk of (analysis?.risk_analysis ?? []).filter((item) => item.severity === "High")) {
      notices.push({ id: `${tender.id}:risk:${risk.clause_reference}:${risk.risk_title}`, tenderId: tender.id, title: `High risk: ${risk.risk_title}`, detail: `${risk.clause_reference} · ${risk.mitigation_advice}`, level: "Urgent", date: tender.uploadedAt });
    }
    if (tender.proposalEvaluation?.missing_documents.length) notices.push({ id: `${tender.id}:missing`, tenderId: tender.id, title: "Proposal comparison found possible missing documents", detail: tender.proposalEvaluation.missing_documents.join("; "), level: "Attention", date: tender.uploadedAt });
    if (tender.extraction && !tender.reviewComplete) notices.push({ id: `${tender.id}:review`, tenderId: tender.id, title: "Tender review is unfinished", detail: `${tender.originalName} still has checklist items to review.`, level: "Information", date: tender.uploadedAt });
  }
  return notices.sort((a, b) => (a.level === "Urgent" ? -1 : 0) - (b.level === "Urgent" ? -1 : 0) || Date.parse(b.date) - Date.parse(a.date));
}

export default function NotificationsPage() {
  const tenders = useSavedTenders();
  const router = useRouter();
  const dismissedSnapshot = useSyncExternalStore(subscribeToDismissals, readDismissals, () => "[]");
  const [localDismissals, setDismissed] = useState<string[]>([]);
  const dismissed = [...parseDismissals(dismissedSnapshot), ...localDismissals];
  const [filter, setFilter] = useState("All alerts");
  const settings = useWorkspaceSettings();
  const notices = useMemo(() => buildNotices(tenders, settings.deadlineAlerts, settings.riskAlerts), [tenders, settings.deadlineAlerts, settings.riskAlerts]);
  const visible = notices.filter((notice) => !dismissed.includes(notice.id)).filter((notice) => filter === "All alerts" || (filter === "Urgent" ? notice.level === "Urgent" : notice.level !== "Information"));
  function dismiss(id: string) {
    const next = [...dismissed, id]; setDismissed(next);
    try { localStorage.setItem(DISMISSED_KEY, JSON.stringify(next)); } catch { /* dismissal is optional */ }
  }
  function openTender(id: string) { selectTender(id); router.push("/"); }
  return <div className="workspace-section-page">
    <header className="section-page-heading" data-reveal><div><span className="eyebrow">FOLLOW-UP</span><h1>Notifications</h1><p>Alerts built from your tender deadlines, risk analysis, and review progress.</p></div><span className="workspace-total-count">{visible.length} open</span></header>
    <div className="workspace-filter-bar" data-reveal><label className="workspace-filter"><span>Show</span><select value={filter} onChange={(event) => setFilter(event.target.value)}><option>All alerts</option><option>Urgent</option><option>Needs attention</option></select></label><p className="workspace-result-count">Dismissed alerts stay hidden in this browser.</p></div>
    {visible.length ? <section className="workspace-notice-list">{visible.map((notice) => <article key={notice.id} className="workspace-notice-card" data-reveal><span className={`notice-level notice-${notice.level.toLowerCase()}`}>{notice.level}</span><div className="workspace-notice-copy"><h2>{notice.title}</h2><p>{notice.detail}</p></div><div className="workspace-card-actions"><button type="button" className="secondary-action" onClick={() => openTender(notice.tenderId)}>Open tender</button><button type="button" className="quiet-action" onClick={() => dismiss(notice.id)}>Dismiss</button></div></article>)}</section> : <section className="workspace-empty-state" data-reveal><span className="empty-state-icon">✓</span><h2>{notices.length ? "You are caught up" : "No alerts to show"}</h2><p>{notices.length ? "All current alerts have been dismissed." : "Upload and analyze tenders to see deadline and review reminders here."}</p>{!notices.length && <Link href="/discovery" className="primary-action">View tenders</Link>}</section>}
  </div>;
}
