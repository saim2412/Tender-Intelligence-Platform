"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { deleteTender, getActiveTender, getSavedTenders, getTendersSnapshot, persistTenderState, saveTender, subscribeToTenders, updateTender, type SavedExtraction } from "@/lib/workspace-store";
import { useWorkflow } from "./workspace-shell";

const MAX_FILE_SIZE = 4 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".txt", ".rtf", ".jpg", ".jpeg", ".png"];
const ACCEPTED_FILES = ".pdf,.docx,.txt,.rtf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png,text/plain,application/rtf";

type UploadResponse = {
  message?: string;
  error?: string;
  file?: {
    id: string;
    originalName: string;
    size: number;
    uploadedAt?: string;
  };
};

type ExtractionResponse = SavedExtraction & { error?: string };

type EligibilityReviewStatus = "meets" | "does-not-meet" | "not-sure";
type TechnicalReviewStatus = "can-meet" | "cannot-meet" | "not-sure";
type FinancialReviewStatus = "can-meet" | "cannot-meet" | "not-sure";
type ComplianceReviewStatus = "provided" | "missing" | "not-sure";
type ProposalReviewStatus = "ready" | "needs-work" | "not-assessed";
const proposalChecks = [
  { key: "technical-response", label: "Technical response addresses the tender scope and specifications" },
  { key: "financial-bid", label: "Financial bid and price schedule are complete and checked" },
  { key: "submission-pack", label: "Proposal forms, declarations, and supporting documents are included" },
];

function readReviews<T extends string>(reviews: Record<string, string>, category: string): Record<string, T> {
  const prefix = `${category}:`;
  return Object.fromEntries(Object.entries(reviews).filter(([key]) => key.startsWith(prefix)).map(([key, value]) => [key.slice(prefix.length), value])) as Record<string, T>;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const emptyTendersSnapshot = () => "[]";

export default function TenderUpload() {
  const workflow = useWorkflow();
  const snapshot = useSyncExternalStore(subscribeToTenders, getTendersSnapshot, emptyTendersSnapshot);
  const activeTender = snapshot === "[]" ? undefined : getActiveTender();
  const inputRef = useRef<HTMLInputElement>(null);
  const proposalInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [hiddenSavedId, setHiddenSavedId] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const savedTender = activeTender?.id === hiddenSavedId ? undefined : activeTender;
  const savedFileId = savedTender?.id ?? "";
  const savedFileName = savedTender?.originalName ?? "";
  const savedFileSize = savedTender?.size ?? 0;
  const extraction = (savedTender?.extraction as ExtractionResponse | null | undefined) ?? null;
  const eligibilityReviews = readReviews<EligibilityReviewStatus>(savedTender?.reviews ?? {}, "eligibility");
  const technicalReviews = readReviews<TechnicalReviewStatus>(savedTender?.reviews ?? {}, "technical");
  const financialReviews = readReviews<FinancialReviewStatus>(savedTender?.reviews ?? {}, "financial");
  const complianceReviews = readReviews<ComplianceReviewStatus>(savedTender?.reviews ?? {}, "compliance");
  const proposalReviews = readReviews<ProposalReviewStatus>(savedTender?.reviews ?? {}, "proposal");
  const reviewConfirmed = savedTender?.reviewComplete ?? false;
  const [confirmNoRequirements, setConfirmNoRequirements] = useState(false);
  const [extractionError, setExtractionError] = useState("");
  const [unprocessedPreview, setUnprocessedPreview] = useState<{ tenderId: string; text: string }>();
  const [isExtracting, setIsExtracting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [proposalBusy, setProposalBusy] = useState(false);
  const [proposalError, setProposalError] = useState("");
  const [proposalSuccess, setProposalSuccess] = useState("");


  function chooseFile(file?: File) {
    setError("");
    setSuccess("");
    setConfirmNoRequirements(false);
    setExtractionError("");
    setSelectedFile(null);
    setHiddenSavedId("");

    if (!file) return;

    const extension = `.${file.name.split(".").pop()?.toLowerCase() ?? ""}`;
    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setSelectedFile(null);
      setError("Choose a PDF, DOCX, TXT, RTF, JPG, JPEG, or PNG file.");
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      setError("This document is empty. Choose another file.");
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setSelectedFile(null);
      setError("This file is larger than 4 MB. Choose a smaller document.");
      return;
    }

    setHiddenSavedId(activeTender?.id ?? "");
    setSelectedFile(file);
  }

  async function uploadFile() {
    if (!selectedFile || isUploading) return;

    setError("");
    setSuccess("");
    setIsUploading(true);

    const formData = new FormData();
    formData.append("file", selectedFile);

    try {
      const response = await fetch("/api/tenders/upload", {
        method: "POST",
        body: formData,
      });
      const result = (await response.json()) as UploadResponse;

      if (!response.ok) {
        throw new Error(result.error ?? "The upload failed. Please try again.");
      }

      setSuccess(result.message ?? "The document was saved.");
      if (result.file) {
        saveTender({ id: result.file.id, originalName: result.file.originalName, size: result.file.size, uploadedAt: result.file.uploadedAt ?? new Date().toISOString(), extraction: null, reviews: {}, reviewComplete: false, reportReady: false });
      }
      setSelectedFile(null);
      setHiddenSavedId("");
      workflow.startUpload();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "The upload failed. Please try again.");
    } finally {
      setIsUploading(false);
    }
  }

  async function extractRequirements() {
    if (!savedFileId || isExtracting) return;

    setExtractionError("");
    setUnprocessedPreview(undefined);
    setIsExtracting(true);

    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(savedFileId)}/extract`, {
        method: "POST",
      });
      const result = (await response.json()) as ExtractionResponse;

      if (!response.ok) {
        if (result.rawTextPreview?.trim()) setUnprocessedPreview({ tenderId: savedFileId, text: result.rawTextPreview });
        throw new Error(result.error ?? "The document could not be analyzed.");
      }

      setConfirmNoRequirements(false);
      updateTender(savedFileId, { extraction: result, reviews: {}, reviewComplete: false, reportReady: false });
      workflow.finish("extract");
    } catch (requestError) {
      setExtractionError(requestError instanceof Error ? requestError.message : "The document could not be analyzed.");
    } finally {
      setIsExtracting(false);
    }
  }

  async function clearFromPage() {
    setError("");
    setSuccess("");
    setExtractionError("");
    setConfirmNoRequirements(false);

    if (selectedFile) {
      setSelectedFile(null);
      setHiddenSavedId("");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    if (!savedTender || isClearing) return;
    setIsClearing(true);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(savedTender.id)}`, { method: "DELETE" });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "The tender could not be cleared.");
      if (!deleteTender(savedTender.id)) throw new Error("The browser could not clear this tender from saved data.");
      workflow.restore({ upload: false, extract: false, review: false, report: false });
      setHiddenSavedId("");
      setSuccess("Tender, extracted results, and review choices cleared. Reloading will keep it cleared.");
      if (inputRef.current) inputRef.current.value = "";
    } catch (clearError) {
      setError(clearError instanceof Error ? clearError.message : "The tender could not be cleared.");
    } finally {
      setIsClearing(false);
    }
  }

  const eligibilityRequirements = (extraction?.requirements ?? []).filter((requirement) =>
    requirement.categories.some((category) => category.category === "Eligibility"),
  );
  const eligibilityCounts = eligibilityRequirements.reduce(
    (counts, requirement) => {
      const key = `${requirement.paragraphIndex}-${requirement.text}`;
      const status = eligibilityReviews[key];
      if (status === "meets") counts.meets += 1;
      else if (status === "does-not-meet") counts.doesNotMeet += 1;
      else if (status === "not-sure") counts.notSure += 1;
      else counts.notReviewed += 1;
      return counts;
    },
    { meets: 0, doesNotMeet: 0, notSure: 0, notReviewed: 0 },
  );
  const technicalRequirements = (extraction?.requirements ?? []).filter((requirement) =>
    requirement.categories.some((category) => category.category === "Technical"),
  );
  const technicalCounts = technicalRequirements.reduce(
    (counts, requirement) => {
      const key = `${requirement.paragraphIndex}-${requirement.text}`;
      const status = technicalReviews[key];
      if (status === "can-meet") counts.canMeet += 1;
      else if (status === "cannot-meet") counts.cannotMeet += 1;
      else if (status === "not-sure") counts.notSure += 1;
      else counts.notReviewed += 1;
      return counts;
    },
    { canMeet: 0, cannotMeet: 0, notSure: 0, notReviewed: 0 },
  );
  const financialRequirements = (extraction?.requirements ?? []).filter((requirement) =>
    requirement.categories.some((category) => category.category === "Financial"),
  );
  const complianceRequirements = (extraction?.requirements ?? []).filter((requirement) =>
    requirement.categories.some((category) => category.category === "Documents and compliance"),
  );
  const financialCounts = financialRequirements.reduce(
    (counts, requirement) => {
      const key = `${requirement.paragraphIndex}-${requirement.text}`;
      const status = financialReviews[key];
      if (status === "can-meet") counts.canMeet += 1;
      else if (status === "cannot-meet") counts.cannotMeet += 1;
      else if (status === "not-sure") counts.notSure += 1;
      else counts.notReviewed += 1;
      return counts;
    },
    { canMeet: 0, cannotMeet: 0, notSure: 0, notReviewed: 0 },
  );
  const complianceCounts = complianceRequirements.reduce((counts, requirement) => {
    const status = complianceReviews[`${requirement.paragraphIndex}-${requirement.text}`];
    if (status === "provided") counts.provided += 1;
    else if (status === "missing") counts.missing += 1;
    else if (status === "not-sure") counts.notSure += 1;
    else counts.notReviewed += 1;
    return counts;
  }, { provided: 0, missing: 0, notSure: 0, notReviewed: 0 });
  const unreviewedCount = eligibilityCounts.notReviewed + technicalCounts.notReviewed + financialCounts.notReviewed + complianceCounts.notReviewed + proposalChecks.filter((item) => !proposalReviews[item.key]).length;
  const reviewItemCount = eligibilityRequirements.length + technicalRequirements.length + financialRequirements.length + complianceRequirements.length + proposalChecks.length;
  const canCompleteReview = reviewItemCount === 0 ? confirmNoRequirements : unreviewedCount === 0;
  const proposalNeedsWork = proposalChecks.filter((item) => proposalReviews[item.key] === "needs-work").length;
  const proposalNotAssessed = proposalChecks.filter((item) => proposalReviews[item.key] === "not-assessed").length;
  const manualChecklistScore = Math.max(0, Math.round(100 -
    eligibilityCounts.doesNotMeet * 15 - technicalCounts.cannotMeet * 15 - financialCounts.cannotMeet * 15 - complianceCounts.missing * 10 - proposalNeedsWork * 10 -
    (eligibilityCounts.notSure + technicalCounts.notSure + financialCounts.notSure + complianceCounts.notSure + proposalNotAssessed + unreviewedCount) * 4));
  const estimatedScore = savedTender?.proposalEvaluation
    ? Math.round((manualChecklistScore + savedTender.proposalEvaluation.readiness_score) / 2)
    : manualChecklistScore;
  const riskLevel = estimatedScore >= 80 ? "Lower observed risk" : estimatedScore >= 55 ? "Needs attention" : "High observed risk";
  const currentFileName = selectedFile?.name ?? savedFileName;
  const currentFileSize = selectedFile?.size ?? savedFileSize;

  function recordReview(category: "eligibility" | "technical" | "financial" | "compliance" | "proposal", key: string, value: string) {
    workflow.resetFrom("review");
    const reviews = getSavedTenders().find((tender) => tender.id === savedFileId)?.reviews ?? {};
    const nextReviews = { ...reviews, [`${category}:${key}`]: value };
    updateTender(savedFileId, { reviews: nextReviews, reviewComplete: false, reportReady: false });
    void persistTenderState(savedFileId).catch((error) => setError(error instanceof Error ? error.message : "Review update could not be saved."));
  }

  function completeReview() {
    if (!canCompleteReview || !savedFileId) return;
    updateTender(savedFileId, { reviewComplete: true, reportReady: false });
    void persistTenderState(savedFileId).catch((error) => setError(error instanceof Error ? error.message : "Review completion could not be saved."));
    workflow.finish("review");
  }

  async function compareProposal() {
    const file = proposalInputRef.current?.files?.[0];
    if (!savedFileId || !file || proposalBusy) return;
    setProposalError(""); setProposalSuccess(""); setProposalBusy(true);
    const form = new FormData(); form.append("file", file);
    try {
      const response = await fetch(`/api/tenders/${encodeURIComponent(savedFileId)}/proposal`, { method: "POST", body: form });
      const result = await response.json() as { error?: string; evaluation?: NonNullable<typeof savedTender>["proposalEvaluation"] };
      if (!response.ok || !result.evaluation) throw new Error(result.error ?? "The proposal could not be compared.");
      updateTender(savedFileId, { proposalEvaluation: result.evaluation, proposalName: file.name, reportReady: false });
      setProposalSuccess("Proposal compared with the tender. Review every finding against the original files.");
      if (proposalInputRef.current) proposalInputRef.current.value = "";
    } catch (err) { setProposalError(err instanceof Error ? err.message : "Proposal comparison failed."); }
    finally { setProposalBusy(false); }
  }
  return (
    <section className="upload-panel rounded-xl border border-slate-200 bg-white" aria-labelledby="upload-heading">
      <div>
        <h2 id="upload-heading" className="text-lg font-semibold">Upload tender document</h2>
        <p className="mt-1 text-sm text-slate-500">Add a tender to extract its requirements, deadlines, and risks.</p>
      </div>

      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (isUploading || isExtracting) return;
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          if (!isUploading && !isExtracting) chooseFile(event.dataTransfer.files[0]);
        }}
        className={`upload-dropzone mt-5 rounded-lg border border-dashed px-4 py-7 text-center transition-colors ${isDragging ? "border-blue-500 bg-blue-50" : "border-slate-300 bg-slate-50/70"}`}
      >
        <span className="mx-auto flex size-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-xl text-blue-700" aria-hidden="true">↑</span>
        <p className="mt-4 font-semibold text-slate-800">Drop your tender document here</p>
        <p className="mt-2 text-sm text-slate-500">or select a file from your computer</p>

        <input
          ref={inputRef}
          id="tender-file"
          type="file"
          accept={ACCEPTED_FILES}
          className="sr-only"
          aria-describedby="upload-help upload-error"
          disabled={isUploading || isExtracting}
          onChange={(event) => chooseFile(event.target.files?.[0])}
        />
        <label htmlFor="tender-file" className={`primary-action mt-4 ${isUploading || isExtracting ? "opacity-60" : ""}`}>
          Choose a tender file
        </label>
        <p id="upload-help" className="mt-3 text-xs text-slate-400">PDF, DOCX, TXT, RTF, JPG, JPEG, or PNG · up to 4 MB per file</p>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">When you run analysis, Gemini receives document text and PDF pages.</p>

      <p id="upload-error" role="alert" className={`mt-3 text-sm text-red-700 ${error ? "" : "sr-only"}`}>
        {error}
      </p>

      {currentFileName ? (
        <div className="upload-file-row mt-4 rounded-lg border border-slate-200 bg-white p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-800">{currentFileName}</p>
            <p className="mt-1 text-xs text-slate-500">{formatFileSize(currentFileSize)}{savedFileId ? " · saved in MongoDB" : " · ready to upload"}</p>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2">
            {selectedFile ? (
              <button type="button" onClick={uploadFile} disabled={isUploading} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60">
                {isUploading ? "Uploading…" : "Upload document"}
              </button>
            ) : null}
            {!selectedFile && savedFileId ? (
              <button type="button" onClick={extractRequirements} disabled={isExtracting} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
                {isExtracting ? "Reading document…" : extraction ? "Run extraction again" : "Extract requirements"}
              </button>
            ) : null}
            {(selectedFile || savedTender) ? <button type="button" onClick={clearFromPage} disabled={isUploading || isExtracting || isClearing} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
              {isClearing ? "Clearing…" : selectedFile ? "Clear selection" : "Clear tender"}
            </button>
            : null}
          </div>
        </div>
      ) : null}

      <p role="status" className={`mt-3 text-sm text-emerald-800 ${success ? "" : "sr-only"}`}>
        {success}
      </p>

      <p role="alert" className={`mt-3 text-sm text-red-700 ${extractionError ? "" : "sr-only"}`}>
        {extractionError}
      </p>
      {extractionError && unprocessedPreview?.tenderId === savedFileId && (
        <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <summary className="cursor-pointer text-sm font-medium">View document text preview</summary>
          <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs leading-5">{unprocessedPreview.text}</pre>
        </details>
      )}

      {(isUploading || isExtracting) && (
        <div className="upload-loading" role="status">
          <span>{isUploading ? "Saving document…" : "Analyzing tender requirements…"}</span>
          <span className="skeleton-line skeleton-row" aria-hidden="true" />
          <span className="skeleton-line skeleton-row short" aria-hidden="true" />
        </div>
      )}

      {extraction ? (
        <>
        <section className="mt-5 rounded-xl border border-blue-100 bg-blue-50/50 p-4 sm:p-5" aria-labelledby="extraction-heading">
          <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
            <h3 id="extraction-heading" className="font-semibold text-slate-900">Possible tender requirements</h3>
            <span className="text-xs text-slate-500">{extraction.method ?? "Document analysis"}</span>
          </div>

          {extraction.requirements?.length ? (
            <ol className="mt-4 space-y-3">
              {extraction.requirements.map((requirement) => (
                <li key={`${requirement.paragraphIndex}-${requirement.text}`} className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{requirement.reference ?? `Paragraph ${requirement.paragraphIndex}`}</span>
                    {requirement.categories.map((category) => (
                      <span key={category.category} className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-medium text-blue-800">{category.category}</span>
                    ))}
                  </div>
                  <p className="text-sm leading-6 text-slate-700">{requirement.text}</p>
                  <p className="mt-2 text-xs text-slate-400">Analysis: AI-extracted requirement</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-sm leading-6 text-slate-600">The AI did not identify requirements in these groups. This does not mean the tender has no requirements.</p>
          )}

          {extraction.truncated ? <p className="mt-3 text-sm text-amber-800">Some content was shortened to keep the analysis manageable, or there are more than 80 matching paragraphs.</p> : null}
          {extraction.warnings?.length ? <p className="mt-3 text-xs text-amber-800">The document reader reported: {extraction.warnings.join(" ")}</p> : null}
          <p className="mt-4 border-t border-blue-100 pt-3 text-xs leading-5 text-slate-500">AI can omit requirements, misread clauses, or invent details. Compare every item and its clause reference with the original tender before acting on it.</p>
        </section>
        <section className="mt-5 rounded-xl border border-sky-100 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="details-heading">
          <div>
            <h3 id="details-heading" className="font-semibold text-slate-900">Tender details found in the document</h3>
            <p className="mt-1 text-sm leading-5 text-slate-600">These fields are inferred by AI from the tender text. “Not found” means no value was identified; check the original document.</p>
          </div>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {(extraction.tenderDetails ?? []).map((detail) => (
              <div key={detail.name} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{detail.name}</dt>
                <dd className="mt-1 text-sm font-medium text-slate-800">{detail.value ?? "Not found"}</dd>
                {detail.sourceText ? <p className="mt-2 text-xs leading-5 text-slate-500">Source · paragraph {detail.paragraphIndex}: {detail.sourceText}</p> : null}
              </div>
            ))}
          </dl>
        </section>
        {extraction.aiAnalysis ? (
          <>
            <section className="mt-5 rounded-xl border border-cyan-100 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="matrix-heading">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                <div><h3 id="matrix-heading" className="font-semibold text-slate-900">AI compliance matrix</h3><p className="mt-1 text-sm text-slate-600">Clause-by-clause checks suggested by the model. Verify every row against the source.</p></div>
                <span className="w-fit rounded-full bg-cyan-50 px-3 py-1 text-xs font-medium text-cyan-800">Generated by AI</span>
              </div>
              {extraction.aiAnalysis.compliance_matrix.length ? (
                <div className="compliance-table-wrap" tabIndex={0} role="region" aria-label="Compliance matrix table">
                  <table className="compliance-table">
                    <thead>
                      <tr><th scope="col">Clause</th><th scope="col">Priority</th><th scope="col">Requirement</th><th scope="col">Evidence to check</th></tr>
                    </thead>
                    <tbody>
                      {extraction.aiAnalysis.compliance_matrix.map((item, index) => (
                        <tr key={`${item.clause_id}-${index}`}>
                          <td>{item.clause_id || "Unspecified"}</td>
                          <td><span className={`status-pill${item.priority === "Mandatory" ? " is-review" : ""}`}>{item.priority}</span></td>
                          <td>{item.requirement}</td>
                          <td>{item.verification_method}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="mt-3 text-sm text-slate-600">No compliance rows were returned.</p>}
            </section>
            <section className="mt-5 rounded-xl border border-orange-100 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="ai-risk-heading">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start"><div><h3 id="ai-risk-heading" className="font-semibold text-slate-900">AI risk analysis</h3><p className="mt-1 text-sm text-slate-600">Possible tender risks and mitigations inferred from the document.</p></div><span className="w-fit rounded-full bg-orange-50 px-3 py-1 text-xs font-medium text-orange-800">Human verification required</span></div>
              {extraction.aiAnalysis.risk_analysis.length ? <ul className="mt-4 space-y-3">
                {extraction.aiAnalysis.risk_analysis.map((risk, index) => <li key={`${risk.risk_title}-${index}`} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center gap-2"><h4 className="text-sm font-semibold text-slate-800">{risk.risk_title}</h4><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${risk.severity === "High" ? "bg-rose-100 text-rose-800" : risk.severity === "Medium" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{risk.severity}</span></div>
                  <p className="mt-2 text-xs text-slate-500">Clause: {risk.clause_reference}</p><p className="mt-2 text-sm leading-6 text-slate-700">Mitigation: {risk.mitigation_advice}</p>
                </li>)}
              </ul> : <p className="mt-3 text-sm text-slate-600">No specific risks were returned. This does not mean the tender is risk-free.</p>}
            </section>
          </>
        ) : null}
        <section className="mt-5 rounded-xl border border-emerald-100 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="eligibility-heading">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
            <div>
              <h3 id="eligibility-heading" className="font-semibold text-slate-900">Eligibility review</h3>
              <p className="mt-1 text-sm leading-5 text-slate-600">Compare each possible eligibility criterion with your organization’s records. You make the assessment; this prototype does not decide eligibility automatically.</p>
            </div>
            <span className="w-fit rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">Manual review</span>
          </div>

          {eligibilityRequirements.length ? (
            <>
              <p className="mt-4 text-xs leading-5 text-slate-500">
                {eligibilityCounts.meets} meets · {eligibilityCounts.doesNotMeet} does not meet · {eligibilityCounts.notSure} not sure · {eligibilityCounts.notReviewed} not reviewed
              </p>
              <ol className="mt-3 space-y-3">
                {eligibilityRequirements.map((requirement) => {
                  const key = `${requirement.paragraphIndex}-${requirement.text}`;
                  const status = eligibilityReviews[key];
                  const reviewOptions: Array<{ value: EligibilityReviewStatus; label: string }> = [
                    { value: "meets", label: "Meets" },
                    { value: "does-not-meet", label: "Does not meet" },
                    { value: "not-sure", label: "Not sure" },
                  ];

                  return (
                    <li key={key} className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{requirement.reference ?? `Paragraph ${requirement.paragraphIndex}`}</p>
                      <p className="mt-2 text-sm leading-6 text-slate-700">{requirement.text}</p>
                      <p className="mt-2 text-xs text-slate-500">Possible eligibility keywords: {requirement.categories.filter((category) => category.category === "Eligibility").flatMap((category) => category.matchedTerms).join(", ")}</p>
                      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Review eligibility paragraph ${requirement.paragraphIndex}`}>
                        {reviewOptions.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={status === option.value}
                            onClick={() => recordReview("eligibility", key, option.value)}
                            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${status === option.value ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-600">No eligibility criteria were identified. AI can miss criteria, so check the original tender document too.</p>
          )}
          <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">Your review choices are temporary and reset when you choose another file or run extraction again.</p>
        </section>
        <section className="mt-5 rounded-xl border border-violet-100 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="technical-heading">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
            <div>
              <h3 id="technical-heading" className="font-semibold text-slate-900">Technical requirements review</h3>
              <p className="mt-1 text-sm leading-5 text-slate-600">Compare each possible technical requirement with the equipment, staff, experience, and methods your team can provide.</p>
            </div>
            <span className="w-fit rounded-full bg-violet-50 px-3 py-1 text-xs font-medium text-violet-800">Manual review</span>
          </div>

          {technicalRequirements.length ? (
            <>
              <p className="mt-4 text-xs leading-5 text-slate-500">
                {technicalCounts.canMeet} can meet · {technicalCounts.cannotMeet} cannot meet · {technicalCounts.notSure} need review · {technicalCounts.notReviewed} not reviewed
              </p>
              <ol className="mt-3 space-y-3">
                {technicalRequirements.map((requirement) => {
                  const key = `${requirement.paragraphIndex}-${requirement.text}`;
                  const status = technicalReviews[key];
                  const reviewOptions: Array<{ value: TechnicalReviewStatus; label: string }> = [
                    { value: "can-meet", label: "Can meet" },
                    { value: "cannot-meet", label: "Cannot meet" },
                    { value: "not-sure", label: "Need review" },
                  ];

                  return (
                    <li key={key} className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{requirement.reference ?? `Paragraph ${requirement.paragraphIndex}`}</p>
                      <p className="mt-2 text-sm leading-6 text-slate-700">{requirement.text}</p>
                      <p className="mt-2 text-xs text-slate-500">Possible technical keywords: {requirement.categories.filter((category) => category.category === "Technical").flatMap((category) => category.matchedTerms).join(", ")}</p>
                      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Review technical paragraph ${requirement.paragraphIndex}`}>
                        {reviewOptions.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={status === option.value}
                            onClick={() => recordReview("technical", key, option.value)}
                            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${status === option.value ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-600">No technical requirements were identified. AI can miss requirements, so check the original tender document too.</p>
          )}
          <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">This checklist helps organize your review; it does not verify equipment, staff, or technical capability automatically.</p>
        </section>
        <section className="mt-5 rounded-xl border border-amber-100 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="financial-heading">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
            <div>
              <h3 id="financial-heading" className="font-semibold text-slate-900">Financial requirements review</h3>
              <p className="mt-1 text-sm leading-5 text-slate-600">Compare each possible financial condition with your budget and financial records, including turnover, bid security, guarantees, and payment terms.</p>
            </div>
            <span className="w-fit rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">Manual review</span>
          </div>

          {financialRequirements.length ? (
            <>
              <p className="mt-4 text-xs leading-5 text-slate-500">
                {financialCounts.canMeet} can meet · {financialCounts.cannotMeet} cannot meet · {financialCounts.notSure} need review · {financialCounts.notReviewed} not reviewed
              </p>
              <ol className="mt-3 space-y-3">
                {financialRequirements.map((requirement) => {
                  const key = `${requirement.paragraphIndex}-${requirement.text}`;
                  const status = financialReviews[key];
                  const reviewOptions: Array<{ value: FinancialReviewStatus; label: string }> = [
                    { value: "can-meet", label: "Can meet" },
                    { value: "cannot-meet", label: "Cannot meet" },
                    { value: "not-sure", label: "Need review" },
                  ];

                  return (
                    <li key={key} className="rounded-lg border border-slate-200 p-3">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{requirement.reference ?? `Paragraph ${requirement.paragraphIndex}`}</p>
                      <p className="mt-2 text-sm leading-6 text-slate-700">{requirement.text}</p>
                      <p className="mt-2 text-xs text-slate-500">Possible financial keywords: {requirement.categories.filter((category) => category.category === "Financial").flatMap((category) => category.matchedTerms).join(", ")}</p>
                      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Review financial paragraph ${requirement.paragraphIndex}`}>
                        {reviewOptions.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={status === option.value}
                            onClick={() => recordReview("financial", key, option.value)}
                            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${status === option.value ? "border-amber-700 bg-amber-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-600">No financial requirements were identified. AI can miss requirements, so check the original tender document too.</p>
          )}
          <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">This checklist organizes the review; it does not verify funds, turnover, or guarantees automatically.</p>
        </section>
        <section className="mt-5 rounded-xl border border-rose-100 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="compliance-heading">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
            <div>
              <h3 id="compliance-heading" className="font-semibold text-slate-900">Compliance matrix and document verification</h3>
              <p className="mt-1 text-sm leading-5 text-slate-600">For each possible document or compliance condition, check your submission pack and mark its current status.</p>
            </div>
            <span className="w-fit rounded-full bg-rose-50 px-3 py-1 text-xs font-medium text-rose-800">Manual verification</span>
          </div>
          {complianceRequirements.length ? (
            <ol className="mt-4 space-y-3">
              {complianceRequirements.map((requirement) => {
                const key = `${requirement.paragraphIndex}-${requirement.text}`;
                const status = complianceReviews[key];
                const options: Array<{ value: ComplianceReviewStatus; label: string }> = [
                  { value: "provided", label: "Provided" },
                  { value: "missing", label: "Missing" },
                  { value: "not-sure", label: "Need to check" },
                ];
                return <li key={key} className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{requirement.reference ?? `Paragraph ${requirement.paragraphIndex}`}</p>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{requirement.text}</p>
                  <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Verify compliance paragraph ${requirement.paragraphIndex}`}>
                    {options.map((option) => <button key={option.value} type="button" aria-pressed={status === option.value} onClick={() => recordReview("compliance", key, option.value)} className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${status === option.value ? "border-rose-700 bg-rose-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>{option.label}</button>)}
                  </div>
                </li>;
              })}
            </ol>
          ) : <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-600">No document or compliance clauses matched. This does not confirm that no documents are required; verify the tender manually.</p>}
          <p className="mt-3 text-xs text-rose-800">Potentially missing: {complianceCounts.missing}. Not checked: {complianceCounts.notSure + complianceCounts.notReviewed}.</p>
        </section>
        <section className="mt-5 rounded-xl border border-indigo-100 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="proposal-heading">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
            <div>
              <h3 id="proposal-heading" className="font-semibold text-slate-900">Proposal evaluation checklist</h3>
              <p className="mt-1 text-sm leading-5 text-slate-600">Upload a proposal PDF and Gemini will compare its evidence with the tender requirements. Treat this as a first-pass checklist, not a legal decision.</p>
            </div>
            <span className="w-fit rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-800">Manual proposal review</span>
          </div>
          <div className="upload-proposal-row mt-4 flex flex-col gap-3 rounded-lg border border-indigo-100 bg-indigo-50/60 p-3 sm:flex-row sm:items-center">
            <input ref={proposalInputRef} type="file" accept="application/pdf,.pdf" aria-label="Proposal PDF" className="min-w-0 flex-1 text-sm" />
            <button type="button" onClick={compareProposal} disabled={proposalBusy || !savedFileId} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{proposalBusy ? "Comparing…" : "Compare proposal PDF"}</button>
          </div>
          <p role="alert" className={`mt-2 text-sm text-red-700 ${proposalError ? "" : "sr-only"}`}>{proposalError}</p>
          <p role="status" className={`mt-2 text-sm text-emerald-800 ${proposalSuccess ? "" : "sr-only"}`}>{proposalSuccess}</p>
          {savedTender?.proposalEvaluation && <div className="mt-4 rounded-lg border border-indigo-100 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold text-slate-900">Proposal analysis: {savedTender.proposalName ?? "Uploaded PDF"}</h4><span className="rounded-full bg-indigo-100 px-3 py-1 text-sm font-bold text-indigo-900">{savedTender.proposalEvaluation.readiness_score}/100</span></div>
            <p className="mt-2 text-sm leading-6 text-slate-700">{savedTender.proposalEvaluation.summary}</p>
            <h5 className="mt-4 text-sm font-semibold">Requirement comparison</h5>
            <ul className="mt-2 space-y-2">{savedTender.proposalEvaluation.matched_requirements.map((item, index) => <li key={`${item.clause_id}-${index}`} className="rounded border border-slate-200 p-3"><div className="flex flex-wrap justify-between gap-2"><strong className="text-sm">{item.clause_id || "Clause not specified"}: {item.requirement}</strong><span className="text-xs font-semibold">{item.status}</span></div><p className="mt-1 text-xs text-slate-600">Evidence: {item.evidence || "No supporting evidence found"}</p></li>)}</ul>
            <p className="mt-4 text-sm"><strong>Potentially missing documents:</strong> {savedTender.proposalEvaluation.missing_documents.length ? savedTender.proposalEvaluation.missing_documents.join("; ") : "None identified"}</p>
            {savedTender.proposalEvaluation.risks.length > 0 && <ul className="mt-3 space-y-2">{savedTender.proposalEvaluation.risks.map((risk, index) => <li key={`${risk.risk}-${index}`} className="text-sm text-slate-700"><strong>{risk.severity}: {risk.risk}</strong> — {risk.advice}</li>)}</ul>}
            <p className="mt-3 text-xs text-slate-500">“Not found” only means the submitted PDF did not provide evidence; check the complete proposal pack yourself.</p>
          </div>}
          <ol className="mt-4 space-y-3">
            {proposalChecks.map((item) => {
              const status = proposalReviews[item.key];
              const options: Array<{ value: ProposalReviewStatus; label: string }> = [
                { value: "ready", label: "Ready" },
                { value: "needs-work", label: "Needs work" },
                { value: "not-assessed", label: "Not assessed" },
              ];
              return <li key={item.key} className="rounded-lg border border-slate-200 p-3">
                <p className="text-sm font-medium leading-6 text-slate-700">{item.label}</p>
                <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Evaluate proposal: ${item.label}`}>
                  {options.map((option) => <button key={option.value} type="button" aria-pressed={status === option.value} onClick={() => recordReview("proposal", item.key, option.value)} className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${status === option.value ? "border-indigo-700 bg-indigo-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>{option.label}</button>)}
                </div>
              </li>;
            })}
          </ol>
        </section>
        <section className="mt-5 rounded-xl border border-orange-100 bg-orange-50/50 p-4 sm:p-5" aria-labelledby="risk-heading">
          <h3 id="risk-heading" className="font-semibold text-slate-900">Preliminary bid readiness and risk signals</h3>
          <div className="mt-3 flex flex-wrap items-end gap-3"><p className="text-3xl font-bold text-slate-900">{estimatedScore}<span className="text-base font-medium text-slate-500">/100</span></p><span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-900">{riskLevel}</span></div>
          <p className="mt-2 text-sm leading-6 text-slate-700">This preliminary estimate reflects manual review responses{savedTender?.proposalEvaluation ? " and the AI proposal evidence comparison" : ""}: {eligibilityCounts.doesNotMeet + technicalCounts.cannotMeet + financialCounts.cannotMeet} capability concerns, {complianceCounts.missing} marked missing, {proposalNeedsWork} proposal checklist items needing work, and {eligibilityCounts.notSure + technicalCounts.notSure + financialCounts.notSure + complianceCounts.notSure + proposalNotAssessed + unreviewedCount} uncertain or unchecked items. It does not predict the government’s award decision.</p>
        </section>
        <section className="review-complete-card" aria-labelledby="finish-review-heading">
          <div>
            <h3 id="finish-review-heading">Finish this review</h3>
            <p>{reviewConfirmed ? "Review complete. The preliminary score, risk signals, and missing-item summary are ready for Reports." : "Select a status for every detected item, then finish the review to unlock Reports."}</p>
          </div>
          {reviewItemCount === 0 && (
            <label className="review-confirm-label">
              <input type="checkbox" checked={confirmNoRequirements} onChange={(event) => setConfirmNoRequirements(event.target.checked)} />
              I checked the original document; there are no matching items to review.
            </label>
          )}
          <button type="button" className="primary-action" onClick={completeReview} disabled={!canCompleteReview || reviewConfirmed}>
            {reviewConfirmed ? "Review completed" : "Complete review"}
          </button>
        </section>
        </>
      ) : null}

    </section>
  );
}
