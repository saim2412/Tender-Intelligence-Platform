export type RequirementCategory = { category: string; matchedTerms: string[] };
export type TenderRequirement = { paragraphIndex: number; reference?: string; text: string; categories: RequirementCategory[] };
export type TenderDetail = { name: string; value: string | null; paragraphIndex: number | null; sourceText: string | null };
export type TenderAIAnalysis = {
  tender_metadata: {
    title: string;
    reference_no: string;
    issuing_authority: string;
    category: string;
    submission_deadline: string;
    estimated_budget_or_security: string;
  };
  dynamic_requirements: {
    eligibility_criteria: string[];
    technical_specifications: string[];
    financial_conditions: string[];
    mandatory_documents_list: string[];
  };
  compliance_matrix: Array<{ clause_id: string; requirement: string; priority: "Mandatory" | "Optional"; verification_method: string }>;
  risk_analysis: Array<{ risk_title: string; severity: "High" | "Medium" | "Low"; clause_reference: string; mitigation_advice: string }>;
};
export type ProposalEvaluation = {
  summary: string;
  readiness_score: number;
  matched_requirements: Array<{ clause_id: string; requirement: string; status: "Met" | "Partially met" | "Not found" | "Unclear"; evidence: string }>;
  missing_documents: string[];
  risks: Array<{ risk: string; severity: "High" | "Medium" | "Low"; advice: string }>;
};
export type SavedExtraction = {
  method?: string;
  paragraphsRead?: number;
  rawTextPreview?: string;
  tenderDetails?: TenderDetail[];
  requirements?: TenderRequirement[];
  aiAnalysis?: TenderAIAnalysis;
  truncated?: boolean;
  warnings?: string[];
};
export type SavedTender = {
  id: string;
  originalName: string;
  size: number;
  uploadedAt: string;
  extraction: SavedExtraction | null;
  reviews: Record<string, string>;
  reviewComplete: boolean;
  reportReady: boolean;
  isSaved?: boolean;
  proposalEvaluation?: ProposalEvaluation | null;
  proposalName?: string;
  legacyLocalOnly?: boolean;
};

const STORAGE_KEY = "tenderguide-tenders-v1";
const CHANGE_EVENT = "tenderguide-tenders-changed";
const ACTIVE_TENDER_KEY = "tenderguide-active-tender-v1";
const pendingSyncs = new Map<string, Promise<void>>();
const emptySnapshot = () => "[]";

export function getTendersSnapshot() {
  if (typeof window === "undefined") return "[]";
  try {
    return JSON.stringify([window.localStorage.getItem(STORAGE_KEY), window.localStorage.getItem(ACTIVE_TENDER_KEY)]);
  } catch {
    return "[]";
  }
}

export { emptySnapshot };

export function getSavedTenders(): SavedTender[] {
  if (typeof window === "undefined") return [];
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = value ? JSON.parse(value) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isSavedTender)
      .map((tender) => ({
        ...tender,
        extraction: normalizeExtraction(tender.extraction),
        reviews: isRecord(tender.reviews)
          ? Object.fromEntries(Object.entries(tender.reviews).filter((entry): entry is [string, string] => typeof entry[1] === "string"))
          : {},
        reviewComplete: tender.reviewComplete === true,
        reportReady: tender.reportReady === true,
      }))
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  } catch {
    return [];
  }
}

export function getActiveTender(): SavedTender | undefined {
  const tenders = getSavedTenders();
  if (typeof window === "undefined") return tenders[0];
  try {
    const activeId = window.localStorage.getItem(ACTIVE_TENDER_KEY);
    if (activeId === "") return undefined;
    return tenders.find((tender) => tender.id === activeId) ?? tenders[0];
  } catch {
    return tenders[0];
  }
}

export function selectTender(id: string | null) {
  try { window.localStorage.setItem(ACTIVE_TENDER_KEY, id ?? ""); } catch { /* ignore unavailable storage */ }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function saveTender(tender: SavedTender) {
  const current = getSavedTenders().filter((item) => item.id !== tender.id);
  writeTenders([tender, ...current]);
  selectTender(tender.id);
}

export function replaceTendersFromServer(tenders: SavedTender[]) {
  const cached = getSavedTenders();
  const previousActive = getActiveTender()?.id;
  const serverIds = new Set(tenders.map((item) => item.id));
  const browserOnly = cached.filter((item) => !serverIds.has(item.id)).map((item) => ({ ...item, legacyLocalOnly: true }));
  const merged = [...tenders, ...browserOnly];
  writeTenders(merged);
  const active = (merged.some((item) => item.id === previousActive) ? previousActive : merged[0]?.id) ?? "";
  try { window.localStorage.setItem(ACTIVE_TENDER_KEY, active); } catch { /* browser storage is optional */ }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function updateTender(id: string, patch: Partial<SavedTender>) {
  const current = getSavedTenders();
  const updated = current.map((tender) => tender.id === id ? { ...tender, ...patch } : tender);
  writeTenders(updated);
}

export function persistTenderState(id: string): Promise<void> {
  const previous = pendingSyncs.get(id) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(async () => {
    const tender = getSavedTenders().find((item) => item.id === id);
    if (!tender) return;
    const response = await fetch(`/api/tenders/${encodeURIComponent(id)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviews: tender.reviews, reviewComplete: tender.reviewComplete, reportReady: tender.reportReady, isSaved: tender.isSaved === true }),
    });
    if (!response.ok) throw new Error("Could not sync this tender update to MongoDB.");
  });
  pendingSyncs.set(id, next);
  void next.finally(() => { if (pendingSyncs.get(id) === next) pendingSyncs.delete(id); }).catch(() => undefined);
  return next;
}

export function deleteTender(id: string): boolean {
  const current = getSavedTenders();
  const remaining = current.filter((tender) => tender.id !== id);
  const wasActive = getActiveTender()?.id === id;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
    if (wasActive) window.localStorage.setItem(ACTIVE_TENDER_KEY, "");
    window.dispatchEvent(new Event(CHANGE_EVENT));
    return true;
  } catch {
    return false;
  }
}

export function subscribeToTenders(callback: () => void) {
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function isSavedTender(value: unknown): value is SavedTender {
  if (!isRecord(value)) return false;
  return typeof value.id === "string"
    && typeof value.originalName === "string"
    && typeof value.size === "number"
    && typeof value.uploadedAt === "string"
    && (value.extraction === null || isRecord(value.extraction));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeExtraction(value: SavedExtraction | null): SavedExtraction | null {
  if (!isRecord(value)) return null;
  const requirements = Array.isArray(value.requirements)
    ? value.requirements.filter((item): item is TenderRequirement => isRecord(item)
      && typeof item.paragraphIndex === "number"
      && typeof item.text === "string"
      && Array.isArray(item.categories)
      && item.categories.every((category) => isRecord(category)
        && typeof category.category === "string"
        && Array.isArray(category.matchedTerms)
        && category.matchedTerms.every((term) => typeof term === "string")))
    : [];
  const tenderDetails = Array.isArray(value.tenderDetails)
    ? value.tenderDetails.filter((item): item is TenderDetail => isRecord(item)
      && typeof item.name === "string"
      && (typeof item.value === "string" || item.value === null)
      && (typeof item.paragraphIndex === "number" || item.paragraphIndex === null)
      && (typeof item.sourceText === "string" || item.sourceText === null))
    : [];
  return {
    method: typeof value.method === "string" ? value.method : undefined,
    paragraphsRead: typeof value.paragraphsRead === "number" ? value.paragraphsRead : undefined,
    rawTextPreview: typeof value.rawTextPreview === "string" ? value.rawTextPreview : undefined,
    requirements,
    tenderDetails,
    aiAnalysis: isTenderAIAnalysis(value.aiAnalysis) ? value.aiAnalysis : undefined,
    truncated: value.truncated === true,
    warnings: Array.isArray(value.warnings) ? value.warnings.filter((warning): warning is string => typeof warning === "string") : [],
  };
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isTenderAIAnalysis(value: unknown): value is TenderAIAnalysis {
  if (!isRecord(value) || !isRecord(value.tender_metadata) || !isRecord(value.dynamic_requirements)) return false;
  const metadata = value.tender_metadata as Record<string, unknown>;
  const dynamicRequirements = value.dynamic_requirements as Record<string, unknown>;
  const metadataFields = ["title", "reference_no", "issuing_authority", "category", "submission_deadline", "estimated_budget_or_security"];
  const requirementsFields = ["eligibility_criteria", "technical_specifications", "financial_conditions", "mandatory_documents_list"];
  if (!metadataFields.every((field) => typeof metadata[field] === "string")) return false;
  if (!requirementsFields.every((field) => isStringArray(dynamicRequirements[field]))) return false;
  if (!Array.isArray(value.compliance_matrix) || !value.compliance_matrix.every((item) => isRecord(item)
    && typeof item.clause_id === "string" && typeof item.requirement === "string"
    && (item.priority === "Mandatory" || item.priority === "Optional") && typeof item.verification_method === "string")) return false;
  return Array.isArray(value.risk_analysis) && value.risk_analysis.every((item) => isRecord(item)
    && typeof item.risk_title === "string" && (item.severity === "High" || item.severity === "Medium" || item.severity === "Low")
    && typeof item.clause_reference === "string" && typeof item.mitigation_advice === "string");
}

function writeTenders(tenders: SavedTender[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tenders));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Keep the workspace responsive if browser storage is disabled or full.
  }
}
