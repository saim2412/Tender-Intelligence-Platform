"use client";

import Link from "next/link";
import { useWorkspaceSettings, useSavedTenders } from "./workspace-data";

export default function AIMatchingPage() {
  const tenders = useSavedTenders();
  const settings = useWorkspaceSettings();
  const comparisons = tenders.filter((tender) => tender.proposalEvaluation);
  const strongMatches = comparisons.filter((tender) => (tender.proposalEvaluation?.readiness_score ?? 0) >= settings.minimumMatchScore).length;
  return <div className="workspace-section-page">
    <header className="section-page-heading" data-reveal><div><span className="eyebrow">PROPOSAL COMPARISON</span><h1>AI Matching</h1><p>See how proposal evidence compares with extracted tender requirements.</p></div><Link href="/settings" className="quiet-action">Matching preferences</Link></header>
    <section className="workspace-metric-grid" data-reveal><article className="workspace-metric-card"><span>Comparisons run</span><strong>{comparisons.length}</strong><small>Proposal PDFs checked</small></article><article className="workspace-metric-card"><span>Above your threshold</span><strong>{strongMatches}</strong><small>Current preference: {settings.minimumMatchScore}%</small></article><article className="workspace-metric-card"><span>Tenders awaiting comparison</span><strong>{tenders.filter((tender) => tender.extraction && !tender.proposalEvaluation).length}</strong><small>Extracted, with no proposal comparison</small></article></section>
    {comparisons.length ? <section className="workspace-card-list">{comparisons.map((tender) => {
      const evaluation = tender.proposalEvaluation!;
      return <article className="workspace-data-card" data-reveal key={tender.id}>
        <div className="workspace-card-topline"><span className="workspace-card-kicker">{tender.extraction?.aiAnalysis?.tender_metadata.category || "Tender"}</span><span className={`match-score${evaluation.readiness_score >= settings.minimumMatchScore ? " is-strong" : ""}`}>{evaluation.readiness_score}<small>/100</small></span></div>
        <h2>{tender.extraction?.aiAnalysis?.tender_metadata.title || tender.originalName}</h2>
        <p className="workspace-card-subtitle">Compared proposal: {tender.proposalName || "Uploaded PDF"}</p>
        <p className="workspace-match-summary">{evaluation.summary}</p>
        <div className="workspace-card-facts"><span><strong>Requirements checked</strong>{evaluation.matched_requirements.length}</span><span><strong>Potentially missing documents</strong>{evaluation.missing_documents.length}</span><span><strong>AI risks</strong>{evaluation.risks.length}</span></div>
        <details className="workspace-expand"><summary>View requirement matches</summary><ul>{evaluation.matched_requirements.map((item, index) => <li key={`${item.clause_id}-${index}`}><span>{item.status}</span><div><strong>{item.clause_id || "Clause"}: {item.requirement}</strong><small>{item.evidence}</small></div></li>)}</ul>{evaluation.missing_documents.length > 0 && <p><strong>Potential missing documents:</strong> {evaluation.missing_documents.join("; ")}</p>}</details>
      </article>;
    })}</section> : <section className="workspace-empty-state" data-reveal><span className="empty-state-icon">⌖</span><h2>No proposal comparisons yet</h2><p>Upload and analyze a tender, then upload a proposal PDF in its review area. Gemini will compare proposal evidence with the tender’s requirements.</p><Link href="/" className="primary-action">Open tender workspace</Link></section>}
    <p className="workspace-disclaimer" data-reveal>The score is an AI estimate for organizing a human review. It is not a legal eligibility decision or a prediction that a bid will win.</p>
  </div>;
}
