"use client";

import { useSyncExternalStore } from "react";
import { emptySnapshot, getSavedTenders, getTendersSnapshot, persistTenderState, subscribeToTenders, updateTender, type SavedTender } from "@/lib/workspace-store";

export type WorkspaceSettings = {
  companyName: string;
  industry: string;
  region: string;
  minimumMatchScore: number;
  deadlineAlerts: boolean;
  riskAlerts: boolean;
  theme: "dark" | "light";
  accent: "emerald" | "blue" | "teal" | "orange" | "violet";
  compactMode: boolean;
  reduceMotion: boolean;
};

const SETTINGS_KEY = "tenderguide-workspace-settings-v1";
const SETTINGS_EVENT = "tenderguide-settings-changed";
export const workspaceAccents = ["emerald", "blue", "teal", "orange", "violet"] as const;
export const defaultWorkspaceSettings: WorkspaceSettings = {
  companyName: "", industry: "", region: "", minimumMatchScore: 65, deadlineAlerts: true, riskAlerts: true, theme: "dark", accent: "emerald", compactMode: false, reduceMotion: false,
};

export function useSavedTenders(): SavedTender[] {
  const snapshot = useSyncExternalStore(subscribeToTenders, getTendersSnapshot, emptySnapshot);
  return snapshot === "[]" ? [] : getSavedTenders();
}

function readSettingsSnapshot() {
  try { return window.localStorage.getItem(SETTINGS_KEY) ?? ""; } catch { return ""; }
}

function subscribeToSettings(callback: () => void) {
  window.addEventListener(SETTINGS_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(SETTINGS_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function useWorkspaceSettings() {
  const snapshot = useSyncExternalStore(subscribeToSettings, readSettingsSnapshot, () => "");
  return parseSettings(snapshot);
}

function parseSettings(snapshot: string): WorkspaceSettings {
  if (!snapshot) return defaultWorkspaceSettings;
  try {
    const parsed = JSON.parse(snapshot) as Partial<WorkspaceSettings>;
    return {
      companyName: typeof parsed.companyName === "string" ? parsed.companyName : "",
      industry: typeof parsed.industry === "string" ? parsed.industry : "",
      region: typeof parsed.region === "string" ? parsed.region : "",
      minimumMatchScore: typeof parsed.minimumMatchScore === "number" ? Math.min(100, Math.max(0, parsed.minimumMatchScore)) : 65,
      deadlineAlerts: parsed.deadlineAlerts !== false,
      riskAlerts: parsed.riskAlerts !== false,
      theme: parsed.theme === "light" ? "light" : "dark",
      accent: workspaceAccents.find((accent) => accent === parsed.accent) ?? "emerald",
      compactMode: parsed.compactMode === true,
      reduceMotion: parsed.reduceMotion === true,
    };
  } catch { return defaultWorkspaceSettings; }
}

export function applyWorkspaceAppearance(
  { theme, accent, compactMode, reduceMotion }: Pick<WorkspaceSettings, "theme" | "accent" | "compactMode" | "reduceMotion">,
) {
  Object.assign(document.documentElement.dataset, {
    theme, accent, compact: String(compactMode), reduceMotion: String(reduceMotion),
  });
}

export function writeWorkspaceSettings(settings: WorkspaceSettings) {
  applyWorkspaceAppearance(settings);
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    window.dispatchEvent(new Event(SETTINGS_EVENT));
    return true;
  } catch { return false; }
}

export function toggleTenderSaved(tender: SavedTender) {
  updateTender(tender.id, { isSaved: !tender.isSaved });
  return persistTenderState(tender.id);
}
