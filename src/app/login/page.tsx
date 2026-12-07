import LoginForm from "./ui/login-form";
import styles from "./login.module.css";
import Link from "next/link";

export default function LoginPage() {
  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="login-title">
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">T</span>
          <span><span className={styles.brandName}>TenderGuide</span><span className={styles.brandCaption}>Tender intelligence platform</span></span>
        </div>
        <p className={styles.eyebrow}>YOUR WORKSPACE</p>
        <h1 className={styles.title} id="login-title">Welcome to TenderGuide</h1>
        <p className={styles.description}>Sign in to continue, or create an account to start reviewing tenders.</p>
        <LoginForm />
        <p className={styles.privacy}>Your name, email, account creation time, and last sign-in time are saved for account management. Passwords are never stored in readable form.</p>
        <Link className={styles.back} href="/">Back to TenderGuide</Link>
      </section>
    </main>
  );
}
