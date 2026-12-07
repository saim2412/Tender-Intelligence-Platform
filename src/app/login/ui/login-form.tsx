"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../login.module.css";

export default function LoginForm() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setPending(true);
    const form = new FormData(event.currentTarget);
    const payload: Record<string, string> = {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    };
    if (mode === "register") {
      payload.name = String(form.get("name") ?? "");
      payload.adminSetupCode = String(form.get("adminSetupCode") ?? "");
    }
    try {
      const response = await fetch(`/api/auth/${mode === "register" ? "register" : "login"}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not complete that request.");
      router.push("/");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not connect. Please try again.");
    } finally { setPending(false); }
  }

  return <>
    <div className={styles.tabs} role="tablist" aria-label="Account action">
      <button className={`${styles.tab} ${mode === "login" ? styles.tabActive : ""}`} type="button" role="tab" aria-selected={mode === "login"} onClick={() => { setMode("login"); setMessage(""); }}>Sign in</button>
      <button className={`${styles.tab} ${mode === "register" ? styles.tabActive : ""}`} type="button" role="tab" aria-selected={mode === "register"} onClick={() => { setMode("register"); setMessage(""); }}>Create account</button>
    </div>
    <form className={styles.form} onSubmit={submit}>
      {mode === "register" && <label className={styles.field}>Name<input className={styles.input} name="name" autoComplete="name" minLength={2} maxLength={80} required /></label>}
      {mode === "register" && <label className={styles.field}>Admin setup code (optional)<input className={styles.input} name="adminSetupCode" type="password" autoComplete="off" /><span>Only enter this if you configured the admin code for this project.</span></label>}
      <label className={styles.field}>Email address<input className={styles.input} name="email" type="email" autoComplete="email" maxLength={254} required /></label>
      <label className={styles.field}>Password<input className={styles.input} name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 10 : 1} maxLength={72} required />{mode === "register" && <span>Use at least 10 characters.</span>}</label>
      <button className={styles.submit} type="submit" disabled={pending}>{pending ? "Please wait…" : mode === "register" ? "Create account" : "Sign in"}</button>
    </form>
    <p className={styles.notice} role="status" aria-live="polite">{message}</p>
  </>;
}
