"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { selectTender } from "@/lib/workspace-store";
import { toggleTenderSaved, useSavedTenders } from "./workspace-data";
import { useWorkflow } from "./workspace-shell";

export default function SavedTendersPage() {
  const tenders = useSavedTenders();
  const saved = tenders.filter((tender) => tender.isSaved);
  const router = useRouter();
  const workflow = useWorkflow();
  function open(tender: (typeof saved)[number]) {
    selectTender(tender.id);
    workflow.restore({ upload: true, extract: Boolean(tender.extraction), review: Boolean(tender.extraction && tender.reviewComplete), report: Boolean(tender.extraction && tender.reviewComplete && tender.reportReady) });
    router.push("/");
  }
  return <div className="workspace-section-page">
    <header className="section-page-heading" data-reveal><div><span className="eyebrow">SHORTLIST</span><h1>Saved Tenders</h1><p>Your bookmarked tenders, ready for follow-up.</p></div><span className="workspace-total-count">{saved.length} saved</span></header>
    {saved.length ? <section className="workspace-card-list">{saved.map((tender) => <article className="workspace-data-card" data-reveal key={tender.id}>
      <div className="workspace-card-topline"><span className="workspace-card-kicker">{tender.extraction?.aiAnalysis?.tender_metadata.category || "Tender document"}</span><button type="button" className="quiet-action" onClick={() => void toggleTenderSaved(tender).catch(() => undefined)}>Remove saved</button></div>
      <h2>{tender.extraction?.aiAnalysis?.tender_metadata.title || tender.originalName}</h2>
      <p className="workspace-card-subtitle">{tender.extraction?.aiAnalysis?.tender_metadata.issuing_authority || "Upload and analyze this tender for more detail."}</p>
      <div className="workspace-card-facts"><span><strong>Reference</strong>{tender.extraction?.aiAnalysis?.tender_metadata.reference_no || "Not available"}</span><span><strong>Deadline</strong>{tender.extraction?.aiAnalysis?.tender_metadata.submission_deadline || "Not analyzed"}</span></div>
      <div className="workspace-card-actions"><button type="button" className="secondary-action" onClick={() => open(tender)}>Open tender</button></div>
    </article>)}</section> : <section className="workspace-empty-state" data-reveal><span className="empty-state-icon">☆</span><h2>No saved tenders</h2><p>Use “Save tender” in Tender Discovery to keep important documents here.</p><Link href="/discovery" className="primary-action">Go to Tender Discovery</Link></section>}
  </div>;
}
