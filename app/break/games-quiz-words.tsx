"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Controls, Hint, Overlay, StatPill, StatRow, btnBlue, btnGhost,
  fmtTime, pick, shuffle, useBest,
} from "./shared";

type Status = "idle" | "playing" | "over";

/* ==================== MALAYALAM GK QUIZ ==================== */
/* Original questions written for this tool. answer = index into options. */

interface QuizQ { q: string; options: string[]; answer: number }

const QUIZ_BANK: QuizQ[] = [
  { q: "കേരളത്തിന്റെ തലസ്ഥാനം ഏതാണ്?", options: ["കൊച്ചി", "തിരുവനന്തപുരം", "കോഴിക്കോട്", "തൃശ്ശൂർ"], answer: 1 },
  { q: "കേരള സംസ്ഥാനം രൂപീകരിക്കപ്പെട്ട വർഷം ഏതാണ്?", options: ["1947", "1950", "1956", "1960"], answer: 2 },
  { q: "കേരളത്തിലെ ഏറ്റവും നീളം കൂടിയ നദി ഏതാണ്?", options: ["ഭാരതപ്പുഴ", "പെരിയാർ", "പമ്പ", "ചാലിയാർ"], answer: 1 },
  { q: "വിസ്തീർണ്ണത്തിൽ കേരളത്തിലെ ഏറ്റവും വലിയ ജില്ല ഏതാണ്?", options: ["ഇടുക്കി", "മലപ്പുറം", "പാലക്കാട്", "കണ്ണൂർ"], answer: 2 },
  { q: "കേരളത്തിലെ ഏറ്റവും ചെറിയ ജില്ല ഏതാണ്?", options: ["വയനാട്", "ആലപ്പുഴ", "കാസർഗോഡ്", "കോട്ടയം"], answer: 1 },
  { q: "കേരളത്തിന്റെ ഔദ്യോഗിക പക്ഷി ഏതാണ്?", options: ["മയിൽ", "കുയിൽ", "മലമുഴക്കി വേഴാമ്പൽ", "കാക്ക"], answer: 2 },
  { q: "കേരളത്തിന്റെ ഔദ്യോഗിക മൃഗം ഏതാണ്?", options: ["കടുവ", "ആന", "മാൻ", "കാട്ടുപോത്ത്"], answer: 1 },
  { q: "കേരളത്തിന്റെ ഔദ്യോഗിക പുഷ്പം ഏതാണ്?", options: ["താമര", "കണിക്കൊന്ന", "ചെമ്പരത്തി", "മുല്ല"], answer: 1 },
  { q: "കേരളത്തിന്റെ ഔദ്യോഗിക വൃക്ഷം ഏതാണ്?", options: ["തേക്ക്", "പ്ലാവ്", "തെങ്ങ്", "മാവ്"], answer: 2 },
  { q: "കേരളത്തിന്റെ ഔദ്യോഗിക മത്സ്യം ഏതാണ്?", options: ["അയല", "കരിമീൻ", "മത്തി", "ചെമ്മീൻ"], answer: 1 },
  { q: "കേരളത്തിലെ ആദ്യത്തെ മുഖ്യമന്ത്രി ആരായിരുന്നു?", options: ["കെ. കരുണാകരൻ", "ഇ.എം.എസ്. നമ്പൂതിരിപ്പാട്", "പട്ടം താണുപിള്ള", "സി. അച്യുതമേനോൻ"], answer: 1 },
  { q: "കേരളത്തിൽ ആകെ എത്ര ജില്ലകളുണ്ട്?", options: ["12", "13", "14", "15"], answer: 2 },
  { q: "കേരളത്തിലെ ഏറ്റവും ഉയർന്ന കൊടുമുടി ഏതാണ്?", options: ["ചെമ്പ്ര", "ആനമുടി", "അഗസ്ത്യകൂടം", "മീശപ്പുലിമല"], answer: 1 },
  { q: "ശബരിമല ക്ഷേത്രം ഏത് ജില്ലയിലാണ്?", options: ["കോട്ടയം", "ഇടുക്കി", "പത്തനംതിട്ട", "കൊല്ലം"], answer: 2 },
  { q: "ഗുരുവായൂർ ക്ഷേത്രം ഏത് ജില്ലയിലാണ്?", options: ["മലപ്പുറം", "തൃശ്ശൂർ", "പാലക്കാട്", "എറണാകുളം"], answer: 1 },
  { q: "മൂന്നാർ ഏത് ജില്ലയിലാണ്?", options: ["വയനാട്", "പാലക്കാട്", "ഇടുക്കി", "കോട്ടയം"], answer: 2 },
  { q: "കോവളം ബീച്ച് ഏത് ജില്ലയിലാണ്?", options: ["കൊല്ലം", "ആലപ്പുഴ", "തിരുവനന്തപുരം", "കണ്ണൂർ"], answer: 2 },
  { q: "ബേക്കൽ കോട്ട ഏത് ജില്ലയിലാണ്?", options: ["കണ്ണൂർ", "കാസർഗോഡ്", "കോഴിക്കോട്", "വയനാട്"], answer: 1 },
  { q: "കേരളത്തിലെ ഏറ്റവും വലിയ കായൽ ഏതാണ്?", options: ["അഷ്ടമുടി", "ശാസ്താംകോട്ട", "വേമ്പനാട്", "പൂക്കോട്"], answer: 2 },
  { q: "അഷ്ടമുടി കായൽ ഏത് ജില്ലയിലാണ്?", options: ["ആലപ്പുഴ", "കൊല്ലം", "കോട്ടയം", "എറണാകുളം"], answer: 1 },
  { q: "ഇടുക്കി അണക്കെട്ട് ഏത് നദിയിലാണ്?", options: ["പമ്പ", "ഭാരതപ്പുഴ", "പെരിയാർ", "കബനി"], answer: 2 },
  { q: "മലമ്പുഴ അണക്കെട്ട് ഏത് ജില്ലയിലാണ്?", options: ["തൃശ്ശൂർ", "പാലക്കാട്", "മലപ്പുറം", "വയനാട്"], answer: 1 },
  { q: "ഓണവുമായി ബന്ധപ്പെട്ട ഐതിഹ്യ രാജാവ് ആരാണ്?", options: ["ശ്രീരാമൻ", "മഹാബലി", "ഹരിശ്ചന്ദ്രൻ", "യുധിഷ്ഠിരൻ"], answer: 1 },
  { q: "കേരളത്തിന്റെ ക്ലാസിക്കൽ നൃത്തരൂപം ഏതാണ്?", options: ["ഭരതനാട്യം", "കുച്ചിപ്പുടി", "മോഹിനിയാട്ടം", "കഥക്"], answer: 2 },
  { q: "തെയ്യം പ്രധാനമായും കേരളത്തിന്റെ ഏത് ഭാഗത്താണ് അവതരിപ്പിക്കുന്നത്?", options: ["തെക്കൻ കേരളം", "വടക്കൻ മലബാർ", "മധ്യ കേരളം", "കുട്ടനാട്"], answer: 1 },
  { q: "മലയാള ഭാഷയ്ക്ക് ക്ലാസിക്കൽ പദവി ലഭിച്ച വർഷം ഏതാണ്?", options: ["2008", "2013", "2015", "2020"], answer: 1 },
  { q: "ഇന്ത്യയുടെ തലസ്ഥാനം ഏതാണ്?", options: ["മുംബൈ", "കൊൽക്കത്ത", "ന്യൂഡൽഹി", "ചെന്നൈ"], answer: 2 },
  { q: "ഇന്ത്യയുടെ ആദ്യത്തെ പ്രധാനമന്ത്രി ആരായിരുന്നു?", options: ["സർദാർ പട്ടേൽ", "ജവഹർലാൽ നെഹ്രു", "ലാൽ ബഹദൂർ ശാസ്ത്രി", "ഇന്ദിരാ ഗാന്ധി"], answer: 1 },
  { q: "ദേശീയ ഗാനമായ 'ജനഗണമന' രചിച്ചത് ആരാണ്?", options: ["ബങ്കിം ചന്ദ്ര ചാറ്റർജി", "രവീന്ദ്രനാഥ ടാഗോർ", "മഹാത്മാ ഗാന്ധി", "സുബ്രഹ്മണ്യ ഭാരതി"], answer: 1 },
  { q: "താജ്മഹൽ ഏത് നദിയുടെ തീരത്താണ്?", options: ["ഗംഗ", "യമുന", "ബ്രഹ്മപുത്ര", "ഗോദാവരി"], answer: 1 },
  { q: "ഇന്ത്യയുടെ ദേശീയ മൃഗം ഏതാണ്?", options: ["ആന", "സിംഹം", "ബംഗാൾ കടുവ", "മയിൽ"], answer: 2 },
  { q: "ഇന്ത്യയുടെ ദേശീയ പുഷ്പം ഏതാണ്?", options: ["റോസ്", "താമര", "സൂര്യകാന്തി", "മുല്ല"], answer: 1 },
  { q: "സൗരയൂഥത്തിലെ ഏറ്റവും വലിയ ഗ്രഹം ഏതാണ്?", options: ["ശനി", "വ്യാഴം", "ചൊവ്വ", "ഭൂമി"], answer: 1 },
  { q: "സൂര്യനോട് ഏറ്റവും അടുത്തുള്ള ഗ്രഹം ഏതാണ്?", options: ["ശുക്രൻ", "ഭൂമി", "ബുധൻ", "ചൊവ്വ"], answer: 2 },
  { q: "വെള്ളത്തിന്റെ രാസസൂത്രം ഏതാണ്?", options: ["CO₂", "O₂", "H₂O", "NaCl"], answer: 2 },
  { q: "മനുഷ്യശരീരത്തിലെ ഏറ്റവും വലിയ അവയവം ഏതാണ്?", options: ["ഹൃദയം", "കരൾ", "ത്വക്ക്", "തലച്ചോറ്"], answer: 2 },
  { q: "ഒരു സാധാരണ വർഷത്തിൽ എത്ര ദിവസങ്ങളുണ്ട്?", options: ["360", "364", "365", "366"], answer: 2 },
  { q: "ഒരു മണിക്കൂറിൽ എത്ര സെക്കൻഡുകളുണ്ട്?", options: ["600", "3600", "6000", "60"], answer: 1 },
  { q: "കേരളത്തിൽ സമ്പൂർണ്ണ സാക്ഷരത കൈവരിച്ച ആദ്യ ജില്ല ഏതാണ്?", options: ["കോട്ടയം", "എറണാകുളം", "തിരുവനന്തപുരം", "കോഴിക്കോട്"], answer: 1 },
  { q: "വള്ളംകളി ഏത് ഉത്സവവുമായി ബന്ധപ്പെട്ടിരിക്കുന്നു?", options: ["വിഷു", "ഓണം", "തിരുവാതിര", "പൂരം"], answer: 1 },
];

interface PlayQ { q: string; options: string[]; correct: string }

export function QuizGame() {
  const [status, setStatus] = useState<Status>("idle");
  const [questions, setQuestions] = useState<PlayQ[]>([]);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const { best, save } = useBest("quiz-gk");

  const start = useCallback(() => {
    const qs = shuffle(QUIZ_BANK).slice(0, 10).map((item) => ({
      q: item.q,
      options: shuffle(item.options),
      correct: item.options[item.answer],
    }));
    setQuestions(qs);
    setIdx(0);
    setScore(0);
    setPicked(null);
    setStatus("playing");
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const choose = (opt: string) => {
    if (picked !== null || status !== "playing") return;
    const cur = questions[idx];
    setPicked(opt);
    const ns = score + (opt === cur.correct ? 1 : 0);
    if (opt === cur.correct) setScore(ns);
    timer.current = window.setTimeout(() => {
      if (idx + 1 >= questions.length) {
        setStatus("over");
        save(ns);
      } else {
        setIdx(idx + 1);
        setPicked(null);
      }
    }, 1100);
  };

  const cur = questions[idx];
  const grade =
    score >= 9 ? { emoji: "🏆", text: "അതിഗംഭീരം! നിങ്ങൾ ഒരു GK ചാമ്പ്യനാണ്!" }
    : score >= 7 ? { emoji: "🎉", text: "വളരെ നല്ലത്! നന്നായി ചെയ്തു!" }
    : score >= 5 ? { emoji: "👍", text: "നല്ല ശ്രമം! കുറച്ചുകൂടി പരിശീലിക്കൂ." }
    : { emoji: "🌱", text: "സാരമില്ല, വീണ്ടും ശ്രമിക്കൂ — പഠിക്കാൻ ഇനിയും സമയമുണ്ട്!" };

  return (
    <div className="mx-auto max-w-2xl">
      <StatRow>
        <StatPill label="ചോദ്യം" value={status === "idle" ? "—/10" : `${Math.min(idx + 1, 10)}/10`} />
        <StatPill label="Score" value={score} />
        <StatPill label="Best" value={best !== null ? `${best}/10` : "—"} />
      </StatRow>
      <div className="mb-4 h-2.5 overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-gradient-to-r from-blue-500 to-violet-500 transition-all duration-500"
          style={{ width: `${status === "idle" ? 0 : ((idx + (picked ? 1 : 0)) / 10) * 100}%` }}
        />
      </div>
      <div className="relative min-h-80 rounded-2xl border border-slate-700 bg-slate-900/60 p-5 sm:p-8">
        {cur && status !== "idle" ? (
          <div key={idx} className="ace-fade">
            <div className="text-sm font-bold text-blue-300">ചോദ്യം {idx + 1} / 10</div>
            <h3 className="mt-2 text-xl font-extrabold leading-relaxed text-white sm:text-2xl">{cur.q}</h3>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {cur.options.map((opt, i) => {
                let cls = "border-slate-600 bg-slate-800 text-slate-100 hover:border-blue-400 hover:bg-slate-700";
                if (picked !== null && opt === cur.correct) cls = "border-emerald-400 bg-emerald-600 text-white";
                else if (picked === opt) cls = "ace-shake border-red-400 bg-red-600 text-white";
                return (
                  <button
                    key={opt} type="button" onClick={() => choose(opt)}
                    className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-left text-base font-semibold transition active:scale-[0.98] sm:text-lg ${cls}`}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/25 font-black">
                      {"ABCD"[i]}
                    </span>
                    {opt}
                    {picked !== null && opt === cur.correct && <span className="ml-auto">✅</span>}
                    {picked === opt && opt !== cur.correct && <span className="ml-auto">❌</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex h-64 items-center justify-center text-6xl">🧠❓</div>
        )}
        {status === "idle" && (
          <Overlay title="🇮🇳 മലയാളം GK ക്വിസ്" sub="കേരളത്തെക്കുറിച്ചും ഇന്ത്യയെക്കുറിച്ചും 10 ചോദ്യങ്ങൾ. ശരിയായ ഉത്തരം തിരഞ്ഞെടുക്കൂ!" btn="▶ തുടങ്ങൂ (Start)" onClick={start} />
        )}
        {status === "over" && (
          <Overlay
            title={`${grade.emoji} ${score}/10`}
            sub={`${grade.text}${best !== null && score >= best && score > 0 ? " — ഏറ്റവും മികച്ച സ്കോർ!" : ""}`}
            btn="↻ വീണ്ടും കളിക്കൂ (Play Again)" onClick={start}
          />
        )}
      </div>
      <Controls>
        <button type="button" className={status === "playing" ? btnGhost : btnBlue} onClick={start}>
          {status === "idle" ? "▶ Start" : "↻ Restart"}
        </button>
      </Controls>
      <Hint>{QUIZ_BANK.length} ചോദ്യങ്ങളുടെ ശേഖരത്തിൽ നിന്ന് ഓരോ തവണയും 10 എണ്ണം ക്രമരഹിതമായി വരും</Hint>
    </div>
  );
}

/* ======================= WORD SCRAMBLE ======================= */

const SCRAMBLE_WORDS: { word: string; ml: string }[] = [
  { word: "ELEPHANT", ml: "ആന" }, { word: "COCONUT", ml: "തേങ്ങ" },
  { word: "BANANA", ml: "പഴം" }, { word: "RAINBOW", ml: "മഴവില്ല്" },
  { word: "SCHOOL", ml: "വിദ്യാലയം" }, { word: "RIVER", ml: "നദി" },
  { word: "GARDEN", ml: "പൂന്തോട്ടം" }, { word: "MORNING", ml: "രാവിലെ" },
  { word: "KITCHEN", ml: "അടുക്കള" }, { word: "BUTTERFLY", ml: "ചിത്രശലഭം" },
  { word: "MOUNTAIN", ml: "മല" }, { word: "LIBRARY", ml: "ഗ്രന്ഥശാല" },
  { word: "HOLIDAY", ml: "അവധി" }, { word: "FRIEND", ml: "സുഹൃത്ത്" },
  { word: "COMPUTER", ml: "കമ്പ്യൂട്ടർ" }, { word: "TEACHER", ml: "അധ്യാപകൻ" },
  { word: "JACKFRUIT", ml: "ചക്ക" }, { word: "MONSOON", ml: "മൺസൂൺ / കാലവർഷം" },
  { word: "VILLAGE", ml: "ഗ്രാമം" }, { word: "HOSPITAL", ml: "ആശുപത്രി" },
  { word: "MARKET", ml: "ചന്ത" }, { word: "FESTIVAL", ml: "ഉത്സവം" },
  { word: "PEACOCK", ml: "മയിൽ" }, { word: "UMBRELLA", ml: "കുട" },
  { word: "WINDOW", ml: "ജനൽ" }, { word: "PINEAPPLE", ml: "കൈതച്ചക്ക" },
];

function scrambleWord(word: string): string {
  let s = shuffle(word.split("")).join("");
  let guard = 0;
  while (s === word && guard++ < 20) s = shuffle(word.split("")).join("");
  return s;
}

export function ScrambleGame() {
  const [status, setStatus] = useState<Status>("idle");
  const [current, setCurrent] = useState(() => pick(SCRAMBLE_WORDS));
  const [scrambled, setScrambled] = useState("");
  const [input, setInput] = useState("");
  const [score, setScore] = useState(0);
  const [solved, setSolved] = useState(0);
  const [streak, setStreak] = useState(0);
  const [timeLeft, setTimeLeft] = useState(90);
  const [feedback, setFeedback] = useState<"" | "right" | "wrong">("");
  const [hintLetters, setHintLetters] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const { best, save } = useBest("word-scramble");

  const newWord = useCallback((exclude?: string) => {
    const w = pick(SCRAMBLE_WORDS.filter((x) => x.word !== exclude));
    setCurrent(w);
    setScrambled(scrambleWord(w.word));
    setInput("");
    setHintLetters(0);
    setFeedback("");
    window.setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  const start = useCallback(() => {
    setScore(0); setSolved(0); setStreak(0); setTimeLeft(90);
    setStatus("playing");
    newWord();
  }, [newWord]);

  useEffect(() => {
    if (status !== "playing") return;
    const id = window.setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          window.clearInterval(id);
          setStatus("over");
          setScore((s) => { save(s); return s; });
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [status, save]);

  const submit = () => {
    if (status !== "playing" || !input.trim()) return;
    if (input.trim().toUpperCase() === current.word) {
      const bonus = streak >= 2 ? 5 : 0;
      setScore((s) => s + 10 + bonus);
      setSolved((n) => n + 1);
      setStreak((n) => n + 1);
      setFeedback("right");
      window.setTimeout(() => newWord(current.word), 650);
    } else {
      setFeedback("wrong");
      setStreak(0);
      window.setTimeout(() => setFeedback(""), 700);
    }
  };

  const skip = () => {
    if (status !== "playing") return;
    setStreak(0);
    newWord(current.word);
  };

  return (
    <div className="mx-auto max-w-2xl">
      <StatRow>
        <StatPill label="Score" value={score} />
        <StatPill label="Best" value={best ?? "—"} />
        <StatPill label="Time" value={fmtTime(timeLeft)} />
        <StatPill label="Solved" value={solved} />
        <StatPill label="Streak" value={streak >= 2 ? `🔥 ${streak}` : streak} />
      </StatRow>
      <div className="relative rounded-2xl border border-slate-700 bg-slate-900/60 p-5 text-center sm:p-8">
        <div className="text-sm text-slate-400">Unscramble the word · അർത്ഥം (meaning):</div>
        <div className="mt-1 text-2xl font-extrabold text-amber-300">{current.ml}</div>
        <div className="mt-5 flex flex-wrap justify-center gap-1.5 sm:gap-2">
          {(scrambled || current.word).split("").map((ch, i) => (
            <span
              key={`${scrambled}-${i}`}
              className="ace-pop flex h-12 w-10 items-center justify-center rounded-xl bg-gradient-to-b from-blue-500 to-blue-700 text-2xl font-black text-white shadow-lg sm:h-14 sm:w-12 sm:text-3xl"
              style={{ animationDelay: `${i * 40}ms` }}
            >
              {ch}
            </span>
          ))}
        </div>
        {hintLetters > 0 && (
          <div className="mt-3 font-mono text-lg tracking-[0.3em] text-slate-300">
            {current.word.slice(0, hintLetters)}
            {"_".repeat(Math.max(0, current.word.length - hintLetters))}
          </div>
        )}
        <div className="mx-auto mt-6 flex max-w-md gap-2">
          <input
            ref={inputRef} value={input}
            onChange={(e) => setInput(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
            onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
            placeholder="Type the word…"
            disabled={status !== "playing"}
            className={`min-w-0 flex-1 rounded-xl border-2 bg-slate-800 px-4 py-3 text-center text-lg font-bold uppercase tracking-widest text-white outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-500 ${
              feedback === "right" ? "border-emerald-400" : feedback === "wrong" ? "ace-shake border-red-400" : "border-slate-600 focus:border-blue-500"
            }`}
            autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false}
          />
          <button type="button" className={btnBlue} onClick={submit} disabled={status !== "playing"}>
            ✓ Check
          </button>
        </div>
        {feedback === "right" && <div className="ace-pop mt-3 font-bold text-emerald-300">✅ Correct! +10{streak >= 3 ? " + streak bonus" : ""}</div>}
        {feedback === "wrong" && <div className="mt-3 font-bold text-red-300">❌ Not quite — try again!</div>}
        {status === "idle" && (
          <Overlay title="🔤 Word Scramble" sub="90 seconds! Unscramble English words — the Malayalam meaning is your hint. Streaks earn bonus points." btn="▶ Start" onClick={start} />
        )}
        {status === "over" && (
          <Overlay title="⏰ Time Up!" sub={`Score ${score} · solved ${solved} words${best !== null && score >= best && score > 0 ? " — new best! 🏆" : ""}`} btn="↻ Play Again" onClick={start} />
        )}
      </div>
      <Controls>
        <button type="button" className={status === "playing" ? btnGhost : btnBlue} onClick={start}>
          {status === "idle" ? "▶ Start" : "↻ Restart"}
        </button>
        <button type="button" className={btnGhost} onClick={skip} disabled={status !== "playing"}>⏭ Skip</button>
        <button
          type="button" className={btnGhost} disabled={status !== "playing" || hintLetters >= current.word.length - 1}
          onClick={() => { setHintLetters((h) => h + 1); setScore((s) => Math.max(0, s - 2)); }}
        >
          💡 Hint (−2)
        </button>
      </Controls>
    </div>
  );
}

/* ========================== HANGMAN ========================== */

const HANGMAN_WORDS: { category: string; word: string; ml: string }[] = [
  { category: "Animals 🐘", word: "ELEPHANT", ml: "ആന" },
  { category: "Animals 🐘", word: "TIGER", ml: "കടുവ" },
  { category: "Animals 🐘", word: "MONKEY", ml: "കുരങ്ങ്" },
  { category: "Animals 🐘", word: "PEACOCK", ml: "മയിൽ" },
  { category: "Animals 🐘", word: "RABBIT", ml: "മുയൽ" },
  { category: "Animals 🐘", word: "BUFFALO", ml: "എരുമ" },
  { category: "Fruits 🍌", word: "BANANA", ml: "പഴം" },
  { category: "Fruits 🍌", word: "MANGO", ml: "മാങ്ങ" },
  { category: "Fruits 🍌", word: "PINEAPPLE", ml: "കൈതച്ചക്ക" },
  { category: "Fruits 🍌", word: "JACKFRUIT", ml: "ചക്ക" },
  { category: "Fruits 🍌", word: "ORANGE", ml: "ഓറഞ്ച്" },
  { category: "Fruits 🍌", word: "PAPAYA", ml: "പപ്പായ" },
  { category: "Kerala 🌴", word: "COCONUT", ml: "തേങ്ങ" },
  { category: "Kerala 🌴", word: "BACKWATER", ml: "കായൽ" },
  { category: "Kerala 🌴", word: "HOUSEBOAT", ml: "കെട്ടുവള്ളം" },
  { category: "Kerala 🌴", word: "MONSOON", ml: "കാലവർഷം" },
  { category: "Kerala 🌴", word: "KATHAKALI", ml: "കഥകളി" },
  { category: "Kerala 🌴", word: "FESTIVAL", ml: "ഉത്സവം" },
  { category: "Objects 🏠", word: "UMBRELLA", ml: "കുട" },
  { category: "Objects 🏠", word: "COMPUTER", ml: "കമ്പ്യൂട്ടർ" },
  { category: "Objects 🏠", word: "BICYCLE", ml: "സൈക്കിൾ" },
  { category: "Objects 🏠", word: "TELEPHONE", ml: "ഫോൺ" },
  { category: "Objects 🏠", word: "SCHOOL", ml: "വിദ്യാലയം" },
  { category: "Objects 🏠", word: "HOSPITAL", ml: "ആശുപത്രി" },
];

const MAX_WRONG = 6;

export function HangmanGame() {
  const [status, setStatus] = useState<Status>("idle");
  const [current, setCurrent] = useState(() => pick(HANGMAN_WORDS));
  const [guessed, setGuessed] = useState<string[]>([]);
  const [wins, setWins] = useState(0);
  const [streak, setStreak] = useState(0);
  const { best, save } = useBest("hangman");

  const wrong = guessed.filter((l) => !current.word.includes(l)).length;
  const won = status === "playing" && current.word.split("").every((l) => guessed.includes(l));
  const lost = status === "playing" && wrong >= MAX_WRONG;
  const finished = won || lost;

  const newWord = useCallback((exclude?: string) => {
    setCurrent(pick(HANGMAN_WORDS.filter((w) => w.word !== exclude)));
    setGuessed([]);
    setStatus("playing");
  }, []);

  const start = useCallback(() => {
    setWins(0);
    setStreak(0);
    newWord();
  }, [newWord]);

  const countedRef = useRef("");
  useEffect(() => {
    const key = `${current.word}:${guessed.length}:${won ? "w" : lost ? "l" : ""}`;
    if ((won || lost) && countedRef.current === key) return;
    if (won || lost) countedRef.current = key;
    if (won) {
      setWins((w) => w + 1);
      setStreak((s) => {
        const ns = s + 1;
        save(ns);
        return ns;
      });
    } else if (lost) {
      setStreak(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won, lost]);

  const guess = useCallback((letter: string) => {
    if (status !== "playing" || finished) return;
    setGuessed((g) => (g.includes(letter) ? g : [...g, letter]));
  }, [status, finished]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[a-zA-Z]$/.test(e.key)) guess(e.key.toUpperCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [guess]);

  const stroke = "#e2e8f0";
  return (
    <div className="mx-auto max-w-2xl">
      <StatRow>
        <StatPill label="Wins" value={wins} />
        <StatPill label="Streak" value={streak >= 2 ? `🔥 ${streak}` : streak} />
        <StatPill label="Best streak" value={best ?? "—"} />
        <StatPill label="Lives" value={"❤️".repeat(Math.max(0, MAX_WRONG - wrong)) || "💔"} />
      </StatRow>
      <div className="relative rounded-2xl border border-slate-700 bg-slate-900/60 p-5 sm:p-8">
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:justify-center sm:gap-10">
          <svg viewBox="0 0 160 190" className="h-44 w-36 shrink-0" aria-label={`Hangman: ${wrong} wrong guesses`}>
            <line x1="15" y1="180" x2="105" y2="180" stroke={stroke} strokeWidth="5" strokeLinecap="round" />
            <line x1="40" y1="180" x2="40" y2="15" stroke={stroke} strokeWidth="5" strokeLinecap="round" />
            <line x1="40" y1="15" x2="115" y2="15" stroke={stroke} strokeWidth="5" strokeLinecap="round" />
            <line x1="115" y1="15" x2="115" y2="40" stroke="#f59e0b" strokeWidth="3" />
            {wrong >= 1 && <circle cx="115" cy="55" r="15" fill="none" stroke="#f87171" strokeWidth="4" />}
            {wrong >= 2 && <line x1="115" y1="70" x2="115" y2="115" stroke="#f87171" strokeWidth="4" strokeLinecap="round" />}
            {wrong >= 3 && <line x1="115" y1="82" x2="92" y2="102" stroke="#f87171" strokeWidth="4" strokeLinecap="round" />}
            {wrong >= 4 && <line x1="115" y1="82" x2="138" y2="102" stroke="#f87171" strokeWidth="4" strokeLinecap="round" />}
            {wrong >= 5 && <line x1="115" y1="115" x2="95" y2="145" stroke="#f87171" strokeWidth="4" strokeLinecap="round" />}
            {wrong >= 6 && <line x1="115" y1="115" x2="135" y2="145" stroke="#f87171" strokeWidth="4" strokeLinecap="round" />}
            {wrong >= 1 && (
              <>
                <circle cx="110" cy="52" r="2" fill="#f87171" />
                <circle cx="120" cy="52" r="2" fill="#f87171" />
              </>
            )}
          </svg>
          <div className="text-center">
            <div className="text-sm text-slate-400">
              Category: <span className="font-bold text-slate-200">{current.category}</span>
              {" · "}അർത്ഥം: <span className="font-bold text-amber-300">{current.ml}</span>
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-1.5 sm:gap-2">
              {current.word.split("").map((l, i) => {
                const show = guessed.includes(l) || lost;
                return (
                  <span
                    key={i}
                    className={`flex h-12 w-9 items-center justify-center border-b-4 text-2xl font-black sm:h-14 sm:w-11 sm:text-3xl ${
                      show
                        ? guessed.includes(l)
                          ? "border-emerald-400 text-white"
                          : "border-red-400 text-red-300"
                        : "border-slate-500 text-transparent"
                    }`}
                  >
                    {show ? l : "·"}
                  </span>
                );
              })}
            </div>
            {won && <div className="ace-pop mt-4 text-xl font-black text-emerald-300">🎉 You saved him! Well done!</div>}
            {lost && <div className="ace-pop mt-4 text-xl font-black text-red-300">💀 Oh no! The word was {current.word}</div>}
          </div>
        </div>
        <div className="mx-auto mt-6 flex max-w-lg flex-wrap justify-center gap-1.5">
          {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((l) => {
            const used = guessed.includes(l);
            const good = used && current.word.includes(l);
            return (
              <button
                key={l} type="button" onClick={() => guess(l)}
                disabled={used || status !== "playing" || finished}
                className={`flex h-10 w-9 items-center justify-center rounded-lg text-base font-black transition active:scale-90 sm:h-11 sm:w-10 ${
                  good
                    ? "bg-emerald-600 text-white"
                    : used
                      ? "bg-red-900/60 text-red-400 line-through"
                      : "bg-slate-800 text-white ring-1 ring-slate-600 hover:bg-blue-600"
                }`}
              >
                {l}
              </button>
            );
          })}
        </div>
        {status === "idle" && (
          <Overlay title="🪢 Hangman" sub="Guess the English word letter by letter — category and Malayalam meaning are your hints. 6 wrong guesses and it's over!" btn="▶ Start" onClick={start} />
        )}
      </div>
      <Controls>
        {finished ? (
          <button type="button" className={btnBlue} onClick={() => newWord(current.word)}>➡ Next Word</button>
        ) : (
          <button type="button" className={status === "playing" ? btnGhost : btnBlue} onClick={start}>
            {status === "idle" ? "▶ Start" : "↻ Restart"}
          </button>
        )}
        {status === "playing" && !finished && (
          <button type="button" className={btnGhost} onClick={() => { setStreak(0); newWord(current.word); }}>
            ⏭ Skip Word
          </button>
        )}
      </Controls>
      <Hint>Tap letters or use your keyboard</Hint>
    </div>
  );
}
