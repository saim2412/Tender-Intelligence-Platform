"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { getActiveTender, replaceTendersFromServer, updateTender } from "@/lib/workspace-store";
import { applyWorkspaceAppearance, useWorkspaceSettings } from "./workspace-data";

export type WorkflowStage = "upload" | "extract" | "review" | "report";
type WorkflowState = Record<WorkflowStage, boolean>;
type WorkflowContextValue = {
  state: WorkflowState;
  finish: (stage: WorkflowStage) => void;
  startUpload: () => void;
  resetFrom: (stage: WorkflowStage) => void;
  restore: (state: WorkflowState) => void;
};

const STORAGE_KEY = "tenderguide-workflow-v1";
const CHANGE_EVENT = "tenderguide-workflow-changed";
const initialState: WorkflowState = { upload: false, extract: false, review: false, report: false };
const stages: Array<{ key: WorkflowStage; title: string; description: string; href: string }> = [
  { key: "upload", title: "Upload tender", description: "Choose a supported document", href: "/" },
  { key: "extract", title: "Extract requirements", description: "Analyze with Gemini AI", href: "/" },
  { key: "review", title: "Review requirements", description: "Check requirements and documents", href: "/" },
  { key: "report", title: "View report", description: "Open the report workspace", href: "/reports" },
];
const WorkflowContext = createContext<WorkflowContextValue | null>(null);
const getServerSnapshot = () => "";

function subscribeToProgress(callback: () => void) {
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function getProgressSnapshot() {
  try { return window.localStorage.getItem(STORAGE_KEY) ?? ""; } catch { return ""; }
}

function readProgress(snapshot: string): WorkflowState {
  try {
    const value: unknown = snapshot ? JSON.parse(snapshot) : null;
    if (!value || typeof value !== "object") return initialState;
    const saved = value as Partial<WorkflowState>;
    const upload = saved.upload === true;
    const extract = upload && saved.extract === true;
    const review = extract && saved.review === true;
    const report = review && saved.report === true;
    return { upload, extract, review, report };
  } catch {
    return initialState;
  }
}

function writeProgress(state: WorkflowState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch { /* keep the workspace usable when browser storage is unavailable */ }
}

export function useWorkflow() {
  const context = useContext(WorkflowContext);
  if (!context) throw new Error("useWorkflow must be used inside WorkspaceShell");
  return context;
}

type WorkspaceNavItem = { label: string; href: string; icon: string };
const workspaceNav: WorkspaceNavItem[] = [
  { label: "Overview", href: "/", icon: "M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5M9 21v-7h6v7" },
  { label: "Tender Discovery", href: "/discovery", icon: "M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15ZM16 16l5 5M8 9h5M8 12h4" },
  { label: "My Tenders", href: "/tenders", icon: "M6 3h9l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM14 3v5h5M8 12h8M8 16h8" },
  { label: "AI Matching", href: "/matching", icon: "M12 3v3M12 18v3M3 12h3M18 12h3M5.64 5.64l2.12 2.12m8.48 8.48 2.12 2.12m0-12.72-2.12 2.12m-8.48 8.48-2.12 2.12M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" },
  { label: "Saved Tenders", href: "/saved", icon: "M6 4h12v17l-6-4-6 4V4Z" },
  { label: "Analytics & Reports", href: "/reports", icon: "M4 20V11M10 20V4M16 20v-7M22 20H2" },
  { label: "Notifications", href: "/notifications", icon: "M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" },
  { label: "Settings", href: "/settings", icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.6 2.8-.2-.1a1.7 1.7 0 0 0-1.9.3l-.1.1h-3.2l-.1-.2a1.7 1.7 0 0 0-1.5-1l-.2.1-2.8-1.6.1-.2a1.7 1.7 0 0 0-.3-1.9l-.1-.1v-3.2l.2-.1a1.7 1.7 0 0 0 1-1.5l-.1-.2 1.6-2.8.2.1a1.7 1.7 0 0 0 1.9-.3l.1-.1h3.2l.1.2a1.7 1.7 0 0 0 1.5 1l.2-.1 2.8 1.6-.1.2a1.7 1.7 0 0 0 .3 1.9l.1.1v3.2l-.2.1a1.7 1.7 0 0 0-1 1.5Z" },
];

const desktopQuery = "(min-width: 800px)";
function subscribeToDesktop(callback: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function isCurrentPage(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
}
function WorkspaceIcon({ path }: { path: string }) {
  return <svg className="workspace-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>;
}

export default function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const progressSnapshot = useSyncExternalStore(subscribeToProgress, getProgressSnapshot, getServerSnapshot);
  const state = readProgress(progressSnapshot);
  const desktop = useSyncExternalStore(subscribeToDesktop, () => window.matchMedia(desktopQuery).matches, () => false);
  const [navigation, setNavigation] = useState<{ pathname: string; open: boolean }>();
  const preference = navigation?.pathname === pathname ? navigation.open : undefined;
  const sidebarOpen = preference ?? (desktop && pathname !== "/");
  const menuRef = useRef<HTMLButtonElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  const { theme, accent, compactMode, reduceMotion } = useWorkspaceSettings();
  const activeLabel = workspaceNav.find((item) => isCurrentPage(pathname, item.href))?.label ?? "Workspace";

  function closeSidebar(restoreFocus = false) {
    setNavigation({ pathname, open: false });
    if (restoreFocus) menuRef.current?.focus();
  }

  useEffect(() => {
    applyWorkspaceAppearance({ theme, accent, compactMode, reduceMotion });
  }, [theme, accent, compactMode, reduceMotion]);

  useEffect(() => {
    const page = pageRef.current;
    if (!page || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("has-entered");
        observer.unobserve(entry.target);
      }
    });
    const observe = () => page.querySelectorAll("[data-reveal]:not(.has-entered)").forEach((element) => observer.observe(element));
    const changes = new MutationObserver(observe);
    observe();
    changes.observe(page, { childList: true, subtree: true });
    return () => {
      changes.disconnect();
      observer.disconnect();
    };
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/tenders", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json() as { tenders?: Parameters<typeof replaceTendersFromServer>[0] };
      if (!cancelled && Array.isArray(data.tenders)) {
        replaceTendersFromServer(data.tenders);
        const active = getActiveTender();
        writeProgress({ upload: Boolean(active), extract: Boolean(active?.extraction), review: Boolean(active?.extraction && active.reviewComplete), report: Boolean(active?.extraction && active.reviewComplete && active.reportReady) });
      }
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const finish = useCallback((stage: WorkflowStage) => {
    const order: WorkflowStage[] = ["upload", "extract", "review", "report"];
    const index = order.indexOf(stage);
    const current = readProgress(getProgressSnapshot());
    if (index > 0 && !current[order[index - 1]]) return;
    const next = { ...current, [stage]: true };
    order.slice(index + 1).forEach((laterStage) => { next[laterStage] = false; });
    writeProgress(next);
  }, []);

  const startUpload = useCallback(() => writeProgress({ ...initialState, upload: true }), []);

  const resetFrom = useCallback((stage: WorkflowStage) => {
    const order: WorkflowStage[] = ["upload", "extract", "review", "report"];
    const index = order.indexOf(stage);
    const next = readProgress(getProgressSnapshot());
    order.slice(index).forEach((laterStage) => { next[laterStage] = false; });
    writeProgress(next);
  }, []);

  const restore = useCallback((next: WorkflowState) => {
    const upload = next.upload === true;
    const extract = upload && next.extract === true;
    const review = extract && next.review === true;
    const report = review && next.report === true;
    writeProgress({ upload, extract, review, report });
  }, []);

  const contextValue = useMemo(() => ({ state, finish, startUpload, resetFrom, restore }), [state, finish, startUpload, resetFrom, restore]);

  return (
    <WorkflowContext.Provider value={contextValue}>
      <div className={`workspace-shell${sidebarOpen ? " sidebar-open" : ""}`} data-sidebar={preference === undefined && pathname !== "/" ? "auto" : undefined}>
        <a href="#workspace-content" className="workspace-skip">Skip to content</a>
        <header className="workspace-header">
          <div className="workspace-header-inner">
            <div className="workspace-header-start">
              <button
                ref={menuRef}
                type="button"
                className="workspace-menu-toggle"
                aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
                title={sidebarOpen ? "Close sidebar" : "Open sidebar"}
                aria-expanded={sidebarOpen}
                aria-controls="workspace-sidebar"
                onClick={() => setNavigation({ pathname, open: !sidebarOpen })}
              >
                <WorkspaceIcon path="M4 5h16v14H4zM9 5v14" />
              </button>
              <Link href="/" className="workspace-brand" onNavigate={() => setNavigation(undefined)}>
                <span className="workspace-brand-mark" aria-hidden="true">T</span>
                <strong>TenderGuide</strong>
              </Link>
            </div>
            <nav className="workspace-top-nav" aria-label="Primary navigation">
              {workspaceNav.slice(0, 4).map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isCurrentPage(pathname, item.href) ? "page" : undefined}
                  onNavigate={() => setNavigation(undefined)}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <div className="workspace-sidebar-frame">
          <aside id="workspace-sidebar" className="workspace-sidebar" aria-label="Workspace sidebar" onKeyDown={(event) => {
            if (event.key === "Escape") closeSidebar(true);
          }}>
            <div className="workspace-sidebar-heading">
              <span>Workspace</span>
              <button type="button" className="workspace-menu-toggle" onClick={() => closeSidebar(true)} aria-label="Close navigation panel">×</button>
            </div>
            <nav className="workspace-nav" aria-label="Workspace navigation">
              {workspaceNav.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isCurrentPage(pathname, item.href) ? "page" : undefined}
                  className={item.href === "/settings" ? "workspace-settings-link" : undefined}
                  onNavigate={() => setNavigation(undefined)}
                  title={item.label}
                >
                  <WorkspaceIcon path={item.icon} />
                  <span className="workspace-link-label">{item.label}</span>
                </Link>
              ))}
            </nav>
          </aside>
        </div>
        <main id="workspace-content" ref={pageRef} className="workspace-main" tabIndex={-1}>
          <div className="workspace-page" key={pathname}>
            <div className="workspace-breadcrumb" aria-label="Current section"><span>Workspace</span><span aria-hidden="true">/</span><strong>{activeLabel}</strong></div>
            {children}
          </div>
        </main>
      </div>
    </WorkflowContext.Provider>
  );
}

export function WorkflowProgress() {
  const workflow = useWorkflow();
  const { state } = workflow;
  const [resetOpen, setResetOpen] = useState(false);
  const nextStage = stages.find((stage) => !state[stage.key])?.key;
  const completedCount = stages.filter((stage) => state[stage.key]).length;

  function resetCurrentWorkflow() {
    const tender = getActiveTender();
    if (tender) {
      updateTender(tender.id, { extraction: null, reviews: {}, reviewComplete: false, reportReady: false, proposalEvaluation: null });
      void fetch(`/api/tenders/${encodeURIComponent(tender.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reset: true }) });
    }
    workflow.restore({ upload: Boolean(tender), extract: false, review: false, report: false });
    setResetOpen(false);
  }

  return (
    <section className="workflow-card" aria-labelledby="workflow-heading">
      <div className="workflow-card-heading">
        <h2 id="workflow-heading">Review workflow</h2>
        <span className="workflow-count">{completedCount} / {stages.length}</span>
      </div>
      <ol className="workflow-list">
        {stages.map((stage, index) => {
          const complete = state[stage.key];
          const active = stage.key === nextStage;
          const locked = index > 0 && !state[stages[index - 1].key];
          return (
            <li key={stage.key} className={`workflow-item${active ? " is-current" : ""}${complete ? " is-complete" : ""}${locked ? " is-locked" : ""}`}>
              <span className="workflow-step-number">{complete ? "✓" : String(index + 1).padStart(2, "0")}</span>
              <span className="workflow-step-copy"><strong>{stage.title}</strong><small>{complete ? "Completed" : stage.description}</small></span>
              {active && <span className="workflow-active-marker" aria-label="Next step" />}
            </li>
          );
        })}
      </ol>
      <button type="button" className="workflow-reset" onClick={() => setResetOpen(true)}>↺ Reset progress</button>
      {resetOpen && <div className="workflow-reset-confirm"><p>Reset this tender’s extraction and review decisions? The uploaded file will stay in your workspace.</p><div><button type="button" onClick={() => setResetOpen(false)}>Cancel</button><button type="button" className="is-danger" onClick={resetCurrentWorkflow}>Reset</button></div></div>}
    </section>
  );
}
