"use client";

import { useState } from "react";
import styles from "./page.module.css";

export default function AuroraLoginPreview() {
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [resetMode, setResetMode] = useState(false);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("Preview only — connect your existing authentication before using this login.");
  }

  return (
    <main className={styles.scene}>
      <div className={styles.aurora} aria-hidden="true" />
      <div className={styles.stars} aria-hidden="true" />
      <svg className={styles.mountains} viewBox="0 0 1440 330" preserveAspectRatio="none" aria-hidden="true">
        <path className={styles.farPeak} d="M0 205 95 150 160 178 260 92 350 180 450 125 550 198 660 95 760 185 875 115 990 190 1110 85 1220 175 1330 105 1440 160V330H0Z" />
        <path className={styles.nearPeak} d="M0 245 110 185 190 225 310 125 410 230 525 165 640 250 760 145 875 238 1000 155 1115 235 1240 130 1345 215 1440 175V330H0Z" />
        <path className={styles.snowline} d="m245 178 65-53 48 56-39-17-22 15-21-9-19 13Zm475-12 40-21 42 31-38-12-20 10-24-8Zm480-5 40-31 45 42-40-16-23 13-22-8Z" />
      </svg>
      <div className={styles.lake} aria-hidden="true" />
      <div className={styles.brand}> <span className={styles.brandMark}>✦</span> AKSHAYA PKP <small>PREVIEW</small></div>
      <div className={styles.card}>
        <div className={styles.logo}>✧</div>
        {resetMode ? (
          <>
            <h1>Reset password</h1>
            <p className={styles.subtitle}>We’ll help you get back into your account.</p>
            <form onSubmit={handleSubmit}>
              <label className={styles.label}>Email address</label>
              <input className={styles.input} type="email" placeholder="you@example.com" required />
              <button className={styles.submit} type="submit">Send reset link <span>→</span></button>
            </form>
            <button className={styles.textButton} onClick={() => { setResetMode(false); setMessage(""); }}>Back to sign in</button>
          </>
        ) : (
          <>
            <div className={styles.eyebrow}>SECURE STAFF ACCESS</div>
            <h1>Welcome back</h1>
            <p className={styles.subtitle}>Sign in to your Akshaya Centre workspace.</p>
            <form onSubmit={handleSubmit}>
              <label className={styles.label} htmlFor="aurora-email">Email / Username</label>
              <input id="aurora-email" className={styles.input} type="text" placeholder="Enter your username" autoComplete="username" required />
              <label className={styles.label} htmlFor="aurora-password">Password</label>
              <div className={styles.passwordWrap}>
                <input id="aurora-password" className={styles.input} type={showPassword ? "text" : "password"} placeholder="Enter your password" autoComplete="current-password" required />
                <button className={styles.eye} type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? "Hide" : "Show"}</button>
              </div>
              <div className={styles.options}>
                <label><input type="checkbox" defaultChecked /> Keep me signed in</label>
                <button type="button" className={styles.textButton} onClick={() => { setResetMode(true); setMessage(""); }}>Forgot password?</button>
              </div>
              <button className={styles.submit} type="submit">Sign in <span>→</span></button>
            </form>
          </>
        )}
        {message && <p className={styles.notice} role="status">{message}</p>}
        <div className={styles.footer}>AKSHAYA CENTRE POOKIPARAMBA <span>•</span> LOGIN DESIGN PREVIEW</div>
      </div>
      <p className={styles.hint}>A visual preview only — your current login page remains unchanged.</p>
    </main>
  );
}
