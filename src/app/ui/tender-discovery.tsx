"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { selectTender } from "@/lib/workspace-store";
import { toggleTenderSaved, useSavedTenders } from "./workspace-data";
import { useWorkflow } from "./workspace-shell";

export default function TenderDiscoveryPage() {
  const tenders = useSavedTenders();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All categories");
  const router = useRouter();
  const workflow = useWorkflow();
  const categories = useMemo(() => ["All categories", ...new Set(tenders.map((tender) => tender.extraction?.aiAnalysis?.tender_metadata.category).filter((value): value is string => Boolean(value && value !== "Not found")))], [tenders]);
  const filtered = tenders.filter((tender) => {
    const analysis = tender.extraction?.aiAnalysis;
    const haystack = [tender.originalName, analysis?.tender_metadata.title, analysis?.tender_metadata.reference_no, analysis?.tender_metadata.issuing_authority, analysis?.tender_metadata.category, ...(tender.extraction?.requirements ?? []).map((item) => item.text)].join(" ").toLowerCase();
    return haystack.includes(query.toLowerCase()) && (category === "All categories" || analysis?.tender_metadata.category === category);
  });

  function openTender(tender: (typeof tenders)[number]) {
    selectTender(tender.id);
    workflow.restore({ upload: true, extract: Boolean(tender.extraction), review: Boolean(tender.extraction && tender.reviewComplete), report: Boolean(tender.extraction && tender.reviewComplete && tender.reportReady) });
    router.push("/");
  }

  return <div className="workspace-section-page">
    <header className="section-page-heading" data-reveal><div><span className="eyebrow">TENDER REGISTER</span><h1>Tender Discovery</h1><p>Search and filter the tender documents you have uploaded to this workspace.</p></div><Link href="/" className="primary-action">Add tender document</Link></header>
    <section className="workspace-filter-bar" data-reveal aria-label="Filter tenders">
      <label className="workspace-search"><span>Search your tenders</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title, reference, department, or keyword" /></label>
      <label className="workspace-filter"><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
      <span className="workspace-result-count">{filtered.length} result{filtered.length === 1 ? "" : "s"}</span>
    </section>
    {filtered.length ? <section className="workspace-card-list" aria-label="Tender results">{filtered.map((tender) => {
      const meta = tender.extraction?.aiAnalysis?.tender_metadata;
      return <article className="workspace-data-card" data-reveal key={tender.id}>
        <div className="workspace-card-topline"><span className="workspace-card-kicker">{meta?.category || "Not analyzed"}</span><span className={`status-pill${tender.reviewComplete ? " is-ready" : tender.extraction ? " is-review" : ""}`}>{tender.reviewComplete ? "Review complete" : tender.extraction ? "Analysis ready" : "Uploaded"}</span></div>
        <h2>{meta?.title && meta.title !== "Not found" ? meta.title : tender.originalName}</h2>
        <p className="workspace-card-subtitle">{[meta?.issuing_authority, meta?.reference_no && `Ref. ${meta.reference_no}`].filter(Boolean).join(" · ") || "Analyze this file to discover tender details."}</p>
        <div className="workspace-card-facts"><span><strong>Deadline</strong>{meta?.submission_deadline || "Not analyzed"}</span><span><strong>Requirements</strong>{tender.extraction?.requirements?.length ?? "—"}</span><span><strong>Saved</strong>{tender.isSaved ? "Yes" : "No"}</span></div>
        <div className="workspace-card-actions"><button type="button" className="secondary-action" onClick={() => openTender(tender)}>Open tender</button><button type="button" className="quiet-action" onClick={() => void toggleTenderSaved(tender).catch(() => undefined)}>{tender.isSaved ? "Remove from saved" : "Save tender"}</button></div>
      </article>;
    })}</section> : <section className="workspace-empty-state" data-reveal><span className="empty-state-icon">⌕</span><h2>{tenders.length ? "No matching tenders" : "No tender documents yet"}</h2><p>{tenders.length ? "Try a different search term or category." : "Upload tender documents to build your searchable register."}</p>{!tenders.length && <Link href="/" className="primary-action">Upload a tender</Link>}</section>}
  </div>;
}
