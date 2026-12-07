"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { defaultWorkspaceSettings, useWorkspaceSettings, workspaceAccents, type WorkspaceSettings, writeWorkspaceSettings } from "./workspace-data";

export default function SettingsPage() {
  const savedSettings = useWorkspaceSettings();
  const [draft, setSettings] = useState<WorkspaceSettings>();
  const settings = draft ?? savedSettings;
  const [savedMessage, setSavedMessage] = useState("");
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = writeWorkspaceSettings(settings);
    setSavedMessage(saved ? "Preferences saved in this browser." : "Browser storage is unavailable.");
  }
  function reset() {
    setSettings(defaultWorkspaceSettings);
    const saved = writeWorkspaceSettings(defaultWorkspaceSettings);
    setSavedMessage(saved ? "Default preferences restored." : "Browser storage is unavailable.");
  }
  return <div className="workspace-section-page">
    <header className="section-page-heading" data-reveal><div><span className="eyebrow">WORKSPACE PREFERENCES</span><h1>Settings</h1><p>Set your organization profile and choose which alerts appear.</p></div></header>
    <form className="settings-form" onSubmit={save} data-reveal>
      <section className="settings-panel"><div className="settings-panel-heading"><h2>Organization profile</h2><p>These details help your team keep matching preferences in one place. They are stored in this browser only.</p></div>
        <label className="settings-field"><span>Company or organization</span><input value={settings.companyName} onChange={(event) => setSettings({ ...settings, companyName: event.target.value })} placeholder="Organization name" /></label>
        <div className="settings-field-grid"><label className="settings-field"><span>Industry or sector</span><input value={settings.industry} onChange={(event) => setSettings({ ...settings, industry: event.target.value })} placeholder="e.g. construction, IT, medical" /></label><label className="settings-field"><span>Region of operation</span><input value={settings.region} onChange={(event) => setSettings({ ...settings, region: event.target.value })} placeholder="City, province, or country" /></label></div>
      </section>
      <section className="settings-panel"><div className="settings-panel-heading"><h2>Appearance</h2></div>
        <label className="settings-field"><span>Theme</span><select value={settings.theme} onChange={(event) => setSettings({ ...settings, theme: event.target.value as WorkspaceSettings["theme"] })}><option value="dark">Dark</option><option value="light">Light</option></select></label>
        <label className="settings-field"><span>Accent color</span><select value={settings.accent} onChange={(event) => setSettings({ ...settings, accent: event.target.value as WorkspaceSettings["accent"] })}>{workspaceAccents.map((accent) => <option key={accent} value={accent}>{accent[0].toUpperCase() + accent.slice(1)}</option>)}</select></label>
        <label className="settings-toggle"><input type="checkbox" checked={settings.compactMode} onChange={(event) => setSettings({ ...settings, compactMode: event.target.checked })} /><span><strong>Compact layout</strong><small>Reduce spacing in workspace cards and navigation.</small></span></label>
        <label className="settings-toggle"><input type="checkbox" checked={settings.reduceMotion} onChange={(event) => setSettings({ ...settings, reduceMotion: event.target.checked })} /><span><strong>Reduce motion</strong><small>Turn off scroll and loading movement.</small></span></label>
      </section>
      <section className="settings-panel"><div className="settings-panel-heading"><h2>Matching and alert preferences</h2><p>The matching page uses this threshold to group proposal comparisons. Alerts are derived from saved tender analysis.</p></div>
        <label className="settings-field"><span>Minimum proposal readiness score: {settings.minimumMatchScore}%</span><input type="range" min="0" max="100" value={settings.minimumMatchScore} onChange={(event) => setSettings({ ...settings, minimumMatchScore: Number(event.target.value) })} /></label>
        <label className="settings-toggle"><input type="checkbox" checked={settings.deadlineAlerts} onChange={(event) => setSettings({ ...settings, deadlineAlerts: event.target.checked })} /><span><strong>Show deadline alerts</strong><small>Upcoming and possibly passed submission dates.</small></span></label>
        <label className="settings-toggle"><input type="checkbox" checked={settings.riskAlerts} onChange={(event) => setSettings({ ...settings, riskAlerts: event.target.checked })} /><span><strong>Show high-risk alerts</strong><small>High-severity risks identified in tender analysis.</small></span></label>
      </section>
      <div className="settings-actions"><button type="submit" className="primary-action">Save settings</button><button type="button" className="quiet-action" onClick={reset}>Reset preferences</button><span role="status">{savedMessage}</span></div>
    </form>
  </div>;
}
