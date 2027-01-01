"use client";

import { useState } from "react";
import { ChevronDown, ExternalLink, Volume2 } from "lucide-react";
import { relativeTimeMl, type NewsItem } from "@/lib/news-core";
import styles from "./NewsCard.module.css";
import { showPopup } from "@/lib/components/AppPopup";

export function speakNews(text: string, onDone?: () => void): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "ml-IN";
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith("ml"));
  if (voice) utter.voice = voice;
  utter.rate = 0.95;
  if (onDone) { utter.onend = onDone; utter.onerror = onDone; }
  window.speechSynthesis.speak(utter);
  return true;
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window)
    window.speechSynthesis.cancel();
}

export default function NewsCard({ item, fontScale = 1, now }: { item: NewsItem; fontScale?: number; now?: number }) {
  const [open, setOpen] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const clock = new Date(item.publishedAt).toLocaleTimeString("en-IN", {
    hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
  });
  const listen = () => {
    if (speaking) { stopSpeaking(); setSpeaking(false); return; }
    const ok = speakNews(`${item.headline}. ${item.summary}`, () => setSpeaking(false));
    setSpeaking(ok);
    if (!ok) void showPopup("ഈ phone/browser-ൽ വാർത്ത കേൾക്കാനുള്ള സൗകര്യം ഇല്ല. വലിയ അക്ഷരത്തിൽ വായിക്കാം.");
  };
  return (
    <article className={styles.card} style={{ fontSize: `${fontScale}rem` }}>
      <div className={styles.top}>
        <span className={styles.category}>{item.category}</span>
        {item.breaking ? <span className={styles.breaking}>പ്രധാന വാർത്ത</span> : null}
        <span className={styles.time}>{relativeTimeMl(item.publishedAt, now)} · {clock}</span>
      </div>
      <h3 className={styles.headline}>{item.headline}</h3>
      <p className={open ? styles.summaryOpen : styles.summary}>{item.summary}</p>
      <div className={styles.meta}>
        <span>ഉറവിടം: {item.source}</span>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.btn} onClick={listen} aria-pressed={speaking}>
          <Volume2 size={18} /> {speaking ? "നിർത്തൂ" : "കേൾക്കൂ"}
        </button>
        <button type="button" className={styles.btnGhost} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? "ചുരുക്കൂ" : "കൂടുതൽ വായിക്കൂ"} <ChevronDown size={18} />
        </button>
        {item.link ? (
          <a className={styles.btnGhost} href={item.link} target="_blank" rel="noopener noreferrer">
            ഉറവിടം കാണൂ <ExternalLink size={16} />
          </a>
        ) : null}
      </div>
    </article>
  );
}
