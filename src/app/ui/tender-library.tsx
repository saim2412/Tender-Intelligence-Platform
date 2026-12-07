"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { persistTenderState, selectTender, updateTender, type SavedTender } from "@/lib/workspace-store";
import { useWorkflow } from "./workspace-shell";
import { toggleTenderSaved, useSavedTenders } from "./workspace-data";

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function TendersPageContent() {
  const tenders = useSavedTenders();
  const router = useRouter();
  const workflow = useWorkflow();

  function openTender(tender: SavedTender) {
    selectTender(tender.id);
    workflow.restore({ upload: true, extract: Boolean(tender.extraction), review: Boolean(tender.extraction && tender.reviewComplete), report: Boolean(tender.extraction && tender.reviewComplete && tender.reportReady) });
    router.push("/");
  }

  return (
    <div className="library-page">
      <header className="page-heading">
        <div><span className="eyebrow">DOCUMENT LIBRARY</span><h1>My tenders</h1><p>Open uploaded documents and track their review status.</p></div>
        <Link href="/" className="primary-action">+ Upload a tender</Link>
      </header>
      {tenders.length === 0 ? (
        <section className="empty-state"><span className="empty-state-icon">▤</span><h2>No tenders yet</h2><p>Upload a supported tender file from Overview to start your workspace.</p><Link href="/" className="secondary-action">Go to Overview</Link></section>
      ) : (
        <div className="tender-list">
          {tenders.map((tender) => (
            <article className="tender-list-card" key={tender.id}>
              <div className="tender-list-details"><h2>{tender.originalName}</h2><p>Uploaded {formatDate(tender.uploadedAt)} · {Math.max(1, Math.round(tender.size / 1024))} KB</p></div>
              <span className={`status-pill${tender.legacyLocalOnly ? " is-review" : tender.reviewComplete ? " is-ready" : tender.extraction ? " is-review" : ""}`}>{tender.legacyLocalOnly ? "Earlier browser copy" : tender.reviewComplete ? "Review complete" : tender.extraction ? "Ready for review" : "Uploaded"}</span>
              <button className="secondary-action" onClick={() => openTender(tender)}>Open workspace</button>
              <button className="quiet-action" onClick={() => void toggleTenderSaved(tender).catch(() => window.alert("Could not save your bookmark. Try again."))}>{tender.isSaved ? "★ Saved" : "☆ Save"}</button>
            </article>
          ))}
        </div>
      )}
      <p className="storage-hint">Re-upload the original document to analyze an earlier browser copy.</p>
    </div>
  );
}

function reportText(tender: SavedTender) {
  const extraction = tender.extraction;
  const statusLabels: Record<string, string> = { meets: "Meets", "does-not-meet": "Does not meet", "not-sure": "Not sure", "can-meet": "Can meet", "cannot-meet": "Cannot meet", provided: "Provided", missing: "Missing" };
  const categoryKeys: Record<string, string> = { Eligibility: "eligibility", Technical: "technical", Financial: "financial", "Documents and compliance": "compliance" };
  const proposalChecks = [
    ["technical-response", "Technical response addresses tender scope and specifications"],
    ["financial-bid", "Financial bid and price schedule are complete and checked"],
    ["submission-pack", "Proposal forms, declarations, and supporting documents are included"],
  ];
  const scoredCategories = new Set(["Eligibility", "Technical", "Financial", "Documents and compliance"]);
  const scoreStats = { notMeet: 0, missing: 0, uncertain: 0, unchecked: 0, proposalNeedsWork: 0, proposalNotAssessed: 0 };
  for (const requirement of extraction?.requirements ?? []) {
    for (const category of requirement.categories) {
      if (!scoredCategories.has(category.category)) continue;
      const key = categoryKeys[category.category];
      const decision = tender.reviews[`${key}:${requirement.paragraphIndex}-${requirement.text}`];
      if (!decision) scoreStats.unchecked += 1;
      else if (decision === "does-not-meet" || decision === "cannot-meet") scoreStats.notMeet += 1;
      else if (decision === "missing") scoreStats.missing += 1;
      else if (decision === "not-sure") scoreStats.uncertain += 1;
    }
  }
  for (const [key] of proposalChecks) {
    const decision = tender.reviews[`proposal:${key}`];
    if (decision === "needs-work") scoreStats.proposalNeedsWork += 1;
    else if (decision === "not-assessed") scoreStats.proposalNotAssessed += 1;
    else if (decision !== "ready") scoreStats.unchecked += 1;
  }
  const checklistScore = Math.max(0, Math.round(100 - scoreStats.notMeet * 15 - scoreStats.missing * 10 - scoreStats.proposalNeedsWork * 10 - (scoreStats.uncertain + scoreStats.unchecked + scoreStats.proposalNotAssessed) * 4));
  const bidScore = tender.proposalEvaluation ? Math.round((checklistScore + tender.proposalEvaluation.readiness_score) / 2) : checklistScore;
  const riskLevel = bidScore >= 80 ? "Lower observed risk" : bidScore >= 55 ? "Needs attention" : "High observed risk";
  const lines = [
    "TENDER REVIEW SUMMARY",
    `Document: ${tender.originalName}`,
    `Uploaded: ${formatDate(tender.uploadedAt)}`,
    `Report created: ${formatDate(new Date().toISOString())}`,
    "",
    "TENDER DETAILS",
    ...(extraction?.tenderDetails ?? []).map((detail) => `${detail.name}: ${detail.value ?? "Not found"}${detail.paragraphIndex ? ` (paragraph ${detail.paragraphIndex})` : ""}`),
    "",
    ...(extraction?.aiAnalysis ? [
      "AI COMPLIANCE MATRIX",
      ...extraction.aiAnalysis.compliance_matrix.map((item) => `[${item.clause_id || "Clause not specified"}] ${item.priority}: ${item.requirement}\n  Verification: ${item.verification_method}`),
      "",
      "AI RISK ANALYSIS",
      ...extraction.aiAnalysis.risk_analysis.map((item) => `[${item.severity}] ${item.risk_title} (${item.clause_reference})\n  Mitigation: ${item.mitigation_advice}`),
      "",
    ] : []),
    "PRELIMINARY BID READINESS (manual-response estimate, not an award prediction)",
    `Score: ${bidScore}/100 · ${riskLevel}`,
    `Manual review estimate: ${checklistScore}/100${tender.proposalEvaluation ? ` · AI proposal evidence estimate: ${tender.proposalEvaluation.readiness_score}/100` : ""}`,
    `Capability concerns marked: ${scoreStats.notMeet} · Documents marked missing: ${scoreStats.missing} · Proposal items needing work: ${scoreStats.proposalNeedsWork} · Uncertain or unchecked items: ${scoreStats.uncertain + scoreStats.unchecked + scoreStats.proposalNotAssessed}`,
    "",
    "MANUAL PROPOSAL CHECKLIST",
    ...proposalChecks.map(([key, label]) => `${label}: ${tender.reviews[`proposal:${key}`] ?? "Not reviewed"}`),
    ...(tender.proposalEvaluation ? [
      "AI PROPOSAL COMPARISON (verify against both complete source files)",
      `Proposal: ${tender.proposalName ?? "PDF"}`,
      `AI readiness estimate: ${tender.proposalEvaluation.readiness_score}/100`,
      tender.proposalEvaluation.summary,
      ...tender.proposalEvaluation.matched_requirements.map((item) => `[${item.status}] ${item.clause_id}: ${item.requirement}\n  Evidence: ${item.evidence}`),
      `Potentially missing documents: ${tender.proposalEvaluation.missing_documents.join("; ") || "None identified"}`,
      ...tender.proposalEvaluation.risks.map((risk) => `[${risk.severity}] ${risk.risk}\n  Advice: ${risk.advice}`),
    ] : ["No separate proposal file has been analyzed yet."]),
    "",
    `POSSIBLE REQUIREMENTS (${extraction?.requirements?.length ?? 0})`,
    ...(extraction?.requirements ?? []).map((requirement) => {
      const decisions = requirement.categories.flatMap((category) => {
        const key = categoryKeys[category.category];
        if (!key) return [];
        const decision = tender.reviews[`${key}:${requirement.paragraphIndex}-${requirement.text}`];
        return [`${category.category} review: ${decision ? statusLabels[decision] ?? decision : "No decision recorded"}`];
      });
      return `[${requirement.reference ?? `Item ${requirement.paragraphIndex}`}] ${requirement.categories.map((category) => category.category).join(", ")}: ${requirement.text}${decisions.length ? `\n  ${decisions.join("; ")}` : ""}`;
    }),
    "",
    extraction?.aiAnalysis ? "AI-assisted analysis. Verify every extracted requirement, compliance row, metadata field, and risk against the original tender document." : "Verify each item against the original tender document.",
  ];
  return lines.join("\n");
}

export function ReportsPageContent() {
  const tenders = useSavedTenders();
  const workflow = useWorkflow();
  const router = useRouter();

  function downloadReport(tender: SavedTender) {
    if (!tender.reviewComplete || !tender.extraction) return;
    const blob = new Blob([reportText(tender)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const safeBaseName = tender.originalName.replace(/\.[^.]+$/, "").replace(/[<>:"/\\|?*\x00-\x1F]/g, "-").trim().slice(0, 100) || "tender";
    link.download = `${safeBaseName}-review-report.txt`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    updateTender(tender.id, { reportReady: true });
    void persistTenderState(tender.id).catch(() => undefined);
    selectTender(tender.id);
    workflow.restore({ upload: true, extract: true, review: true, report: true });
  }

  function printReport(tender: SavedTender) {
    if (!tender.reviewComplete || !tender.extraction) return;
    const popup = window.open("", "_blank", "width=900,height=750");
    if (!popup) return;
    popup.opener = null;
    const safeReport = reportText(tender).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
    popup.document.write(`<!doctype html><html><head><title>Tender review report</title><meta charset="utf-8"><style>body{font:14px/1.55 Arial,sans-serif;color:#111827;margin:32px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}@media print{body{margin:15mm}}</style></head><body><pre>${safeReport}</pre><script>window.onload=()=>window.print()</script></body></html>`);
    popup.document.close();
  }

  function continueReview(tender: SavedTender) {
    selectTender(tender.id);
    workflow.restore({ upload: true, extract: Boolean(tender.extraction), review: Boolean(tender.extraction && tender.reviewComplete), report: Boolean(tender.extraction && tender.reviewComplete && tender.reportReady) });
    router.push("/");
  }

  return (
    <div className="library-page">
      <header className="page-heading">
        <div><span className="eyebrow">WORKSPACE SUMMARY</span><h1>Analytics &amp; Reports</h1><p>Review your tender activity and create printable summaries.</p></div>
      </header>
      <section className="workspace-metric-grid" data-reveal>
        <article className="workspace-metric-card"><span>Total tenders</span><strong>{tenders.length}</strong><small>In your workspace</small></article>
        <article className="workspace-metric-card"><span>Analyzed</span><strong>{tenders.filter((item) => item.extraction).length}</strong><small>Documents processed</small></article>
        <article className="workspace-metric-card"><span>Reviews complete</span><strong>{tenders.filter((item) => item.reviewComplete).length}</strong><small>Ready for a report</small></article>
      </section>
      {tenders.length === 0 ? (
        <section className="empty-state"><span className="empty-state-icon">▧</span><h2>No reports to show</h2><p>Upload and analyze a tender first. It will appear here when extraction is complete.</p><Link href="/" className="secondary-action">Go to Overview</Link></section>
      ) : (
        <div className="report-list">
          {tenders.map((tender) => {
            const canDownload = Boolean(tender.extraction && tender.reviewComplete);
            return (
              <article className="report-card" key={tender.id}>
                <div className="report-card-top"><span className="report-icon">▧</span><span className={`status-pill${tender.reportReady ? " is-ready" : canDownload ? " is-review" : ""}`}>{tender.reportReady ? "Report created" : canDownload ? "Ready to create" : tender.extraction ? "Review required" : "Upload required"}</span></div>
                <h2>{tender.originalName}</h2>
                <p className="report-meta">{tender.extraction ? `${tender.extraction.requirements?.length ?? 0} possible requirements found · ${tender.extraction.paragraphsRead ?? 0} paragraphs read` : "Requirement extraction has not been run yet."}</p>
                {tender.extraction && <div className="report-stats"><span><strong>{tender.extraction.tenderDetails?.filter((detail) => detail.value).length ?? 0}</strong> details found</span><span><strong>{Object.keys(tender.reviews).length}</strong> review decisions</span></div>}
                {canDownload ? <div className="flex flex-wrap gap-2"><button className="primary-action" onClick={() => downloadReport(tender)}>{tender.reportReady ? "Download again" : "Create review summary"}</button><button className="secondary-action" onClick={() => printReport(tender)}>Print report</button></div> : <button className="secondary-action" onClick={() => continueReview(tender)}>Continue review</button>}
              </article>
            );
          })}
        </div>
      )}
      <p className="storage-hint">The report combines AI-extracted tender clauses, manual review decisions, and an optional proposal PDF comparison. Scores are estimates, not eligibility decisions or award predictions. Verify against both source files.</p>
    </div>
  );
}
