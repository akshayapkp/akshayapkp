"use client";

/* Fast2SMS connection + wallet recharge helper (2027-01-01).
 * Used in Settings → Connections, Settings → SMS and on the SMS
 * Notifications page itself, so staff can check balance and
 * recharge when admin is not in office (Irfan 2027-01-01).
 * Staff see wallet + recharge helper only; the API-key section
 * renders for admin only (and /api/sms/admin enforces it).
 * Payment happens ONLY on Fast2SMS site (UPI/card/netbanking) —
 * never collect payment inside our site. Wallet balance never
 * expires; small recharge rate validity unlimited. */

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ExternalLink, MessageSquareText, RefreshCw, Wallet } from "lucide-react";
import { confirmPopup, showPopup } from "@/lib/components/AppPopup";
import { isLowBalance, rechargeEstimate } from "@/lib/sms-core";

interface WalletState { balance: number; smsCount: number | null; checkedAt: string }

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-sky-400 dark:border-white/10 dark:bg-white/5 dark:text-white";
const btnCls =
  "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black shadow-sm disabled:cursor-not-allowed disabled:opacity-40";

export default function Fast2SmsCard({
  ratePerSms = 0.25,
  lowBalanceThreshold = 100,
}: {
  ratePerSms?: number;
  lowBalanceThreshold?: number;
}) {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [maskedHint, setMaskedHint] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [wallet, setWallet] = useState<WalletState | null>(null);
  const [walletError, setWalletError] = useState("");
  const [busy, setBusy] = useState("");
  const [rechargeAmount, setRechargeAmount] = useState(500);

  const loadStatus = useCallback(async () => {
    try {
      const r = await fetch("/api/sms", { cache: "no-store" });
      const body = await r.json().catch(() => ({}));
      if (r.ok) {
        setHasKey(body.hasApiKey === true);
        setIsAdmin(body.isAdmin === true);
        setMaskedHint(body.maskedHint || null);
      }
    } catch { /* card still renders with help text */ }
  }, []);

  const loadWallet = useCallback(async () => {
    setBusy("wallet");
    try {
      /* Staff-permitted wallet route (admin passes too). */
      const r = await fetch("/api/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "wallet" }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || "Wallet balance കിട്ടിയില്ല.");
      setWallet(body.wallet);
      setWalletError("");
    } catch (e) {
      setWallet(null);
      setWalletError(e instanceof Error ? e.message : "Wallet balance കിട്ടിയില്ല.");
    } finally {
      setBusy("");
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => { void loadStatus(); }, 0);
    return () => window.clearTimeout(t);
  }, [loadStatus]);
  useEffect(() => {
    if (!hasKey) return;
    const t = window.setTimeout(() => { void loadWallet(); }, 0);
    return () => window.clearTimeout(t);
  }, [hasKey, loadWallet]);

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action);
    try {
      const r = await fetch("/api/sms/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || "ചെയ്യാൻ കഴിഞ്ഞില്ല.");
      showPopup(body.message || "ശരിയായി ✅", "success");
      setKeyInput("");
      await loadStatus();
      if (action === "save-key") await loadWallet();
      if (action === "remove-key") setWallet(null);
    } catch (e) {
      showPopup(e instanceof Error ? e.message : "ചെയ്യാൻ കഴിഞ്ഞില്ല.", "error");
    } finally {
      setBusy("");
    }
  };

  const estimate = rechargeEstimate(rechargeAmount, ratePerSms);
  const low = wallet ? isLowBalance(wallet.balance, lowBalanceThreshold) : false;

  return (
    <section className="rounded-3xl border border-slate-100 bg-white/95 p-4 shadow-sm dark:border-white/10 dark:bg-white/5 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-black text-slate-900 dark:text-white">
          <MessageSquareText size={18} className="text-sky-600" /> Fast2SMS (SMS)
        </h2>
        <span className={`rounded-full px-3 py-1 text-xs font-black ${hasKey ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"}`}>
          {hasKey
            ? `Key save ചെയ്തിട്ടുണ്ട് ${isAdmin ? maskedHint || "" : ""}`
            : "Key ഇല്ല — SMS OFF"}
        </span>
      </div>

      <p className="mt-2 text-sm font-semibold leading-6 text-slate-500 dark:text-slate-400">
        Customer SMS-ന് (ജോലി ready, അറിയിപ്പുകൾ) Fast2SMS ആണ് ഉപയോഗിക്കുന്നത്.
        India-യിൽ business SMS-ന് <b>DLT registration വർഷം ഏകദേശം ₹5,900</b> (GST അടക്കം)
        നിർബന്ധമാണ്; അത് renew ചെയ്തില്ലെങ്കിൽ SMS നിൽക്കും, പക്ഷേ wallet balance പോകില്ല.
        ഒരു SMS ഏകദേശം <b>₹{ratePerSms}</b> + GST.
      </p>

      {/* Wallet balance */}
      <div className="mt-4 rounded-2xl bg-sky-50 p-4 dark:bg-sky-950/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-black text-sky-900 dark:text-sky-100">
            <Wallet size={16} /> Wallet balance
          </p>
          <button
            onClick={loadWallet}
            disabled={busy !== "" || !hasKey}
            className={btnCls + " bg-white text-sky-700 hover:bg-sky-100 dark:bg-white/10 dark:text-sky-200"}
          >
            <RefreshCw size={14} className={busy === "wallet" ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
        {wallet ? (
          <p className="mt-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <b className="text-xl font-black">₹{wallet.balance.toFixed(2)}</b>
            {wallet.smsCount !== null && <> · ഏകദേശം <b>{wallet.smsCount}</b> SMS ബാക്കി</>}
            <span className="block text-xs text-slate-400">
              അവസാനം നോക്കിയത്: {new Date(wallet.checkedAt).toLocaleString("en-IN")}
            </span>
          </p>
        ) : (
          <p className="mt-1 text-sm font-semibold text-slate-500">
            {walletError ||
              (hasKey
                ? "Balance നോക്കുന്നു…"
                : isAdmin
                  ? "API key save ചെയ്താൽ balance ഇവിടെ കാണാം."
                  : "Admin API key save ചെയ്താൽ balance ഇവിടെ കാണാം. Key ചേർക്കാൻ admin-നോട് പറയൂ.")}
          </p>
        )}
        {low && (
          <p className="mt-2 flex items-start gap-2 rounded-xl bg-amber-100 p-3 text-sm font-bold leading-6 text-amber-900">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            Balance കുറവാണ് (₹{lowBalanceThreshold}-ൽ താഴെ). താഴെയുള്ള Recharge button വഴി
            UPI recharge ചെയ്യൂ. Fast2SMS panel-ൽ Account Setting → API Security →
            <b> Low Balance Notification</b> ON ആക്കിയാൽ balance കുറയുമ്പോൾ അവർ തന്നെ അറിയിക്കും.
          </p>
        )}
        <p className="mt-2 text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">
          💡 Wallet balance <b>ഒരിക്കലും expire ആകില്ല</b> — 1–2 മാസം ഉപയോഗിച്ചില്ലെങ്കിലും
          പൈസയും account-ഉം പോകില്ല. ചെറിയ recharge (₹100–₹3,999) നിരക്ക് ₹0.25/SMS,
          validity limit ഇല്ല. വലിയ recharge-ന്റെ discount നിരക്ക് മാത്രം expire ആകും;
          balance അവിടെ തന്നെ ഉണ്ടാകും, നിരക്ക് ₹0.25 ആയി മാറും. Wallet പൈസ bank-ലേക്ക്
          തിരികെ കിട്ടില്ല (refund ഇല്ല).
        </p>
      </div>

      {/* Recharge helper */}
      <div className="mt-4 rounded-2xl border border-slate-100 p-4 dark:border-white/10">
        <p className="text-sm font-black text-slate-900 dark:text-white">Wallet recharge (UPI)</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {[100, 250, 500, 1000].map((amount) => (
            <button
              key={amount}
              onClick={() => setRechargeAmount(amount)}
              className={`rounded-full px-4 py-2 text-sm font-black ${
                rechargeAmount === amount ? "bg-sky-600 text-white" : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"
              }`}
            >
              ₹{amount}
            </button>
          ))}
          <input
            className={inputCls + " w-32"}
            inputMode="numeric"
            value={rechargeAmount || ""}
            onChange={(e) => setRechargeAmount(Number(e.target.value.replace(/\D/g, "")) || 0)}
            placeholder="തുക ₹"
          />
        </div>
        <p className="mt-2 text-sm font-semibold leading-6 text-slate-600 dark:text-slate-300">
          Recharge ₹{estimate.amount} + GST 18% (₹{estimate.gst.toFixed(2)}) ={" "}
          <b>ആകെ അടയ്ക്കേണ്ടത് ₹{estimate.totalToPay.toFixed(2)}</b> · ഏകദേശം{" "}
          <b>{estimate.approxSms} SMS</b> കിട്ടും.
          {estimate.belowMinimum && <span className="font-bold text-rose-600"> കുറഞ്ഞത് ₹100 recharge വേണം.</span>}
        </p>
        <a
          href="https://www.fast2sms.com/"
          target="_blank"
          rel="noopener noreferrer"
          className={btnCls + " mt-2 bg-emerald-600 text-white hover:bg-emerald-500"}
        >
          Recharge ചെയ്യൂ (UPI) <ExternalLink size={14} />
        </a>
        <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm font-bold leading-6 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Recharge പൂർത്തിയാക്കാൻ <b>Fast2SMS login (account owner)</b> വേണം — payment
          Fast2SMS site-ൽ തന്നെയാണ്. Admin office-ൽ ഇല്ലെങ്കിൽ login details ഉള്ള staff-ന്
          ഇവിടെ നിന്ന് തുടങ്ങി അവിടെ UPI അടച്ച് തീർക്കാം.
        </p>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm font-semibold leading-6 text-slate-500 dark:text-slate-400">
          <li>Button അമർത്തിയാൽ Fast2SMS site തുറക്കും — അവിടെ account owner login ചെയ്യൂ.</li>
          <li>മുകളിലെ wallet-ന് അടുത്തുള്ള <b>Add Amount</b> അമർത്തൂ.</li>
          <li>തുക അടിക്കൂ (ഉദാ: ₹{estimate.amount || 500}), GST അടക്കം ആകെ തുക കാണും.</li>
          <li><b>UPI</b> വഴി pay ചെയ്യൂ (card/netbanking-ഉം ഉണ്ട്). Payment Fast2SMS site-ൽ മാത്രം — നമ്മുടെ site-ൽ payment ഒന്നും എടുക്കില്ല.</li>
          <li>തിരികെ ഇവിടെ വന്ന് <b>Refresh</b> അമർത്തിയാൽ പുതിയ balance കാണാം.</li>
        </ol>
      </div>

      {/* API key — admin only (server enforces too) */}
      {isAdmin === false && (
        <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm font-semibold leading-6 text-slate-500 dark:bg-white/5 dark:text-slate-400">
          API key, master switch, DLT details, monthly cap, നിരക്ക് എന്നിവ admin മാത്രമേ
          മാറ്റൂ. Staff-ന് wallet balance നോക്കാനും മുകളിലെ Recharge (UPI) helper
          ഉപയോഗിക്കാനും പറ്റും.
        </p>
      )}
      {isAdmin && (
      <div className="mt-4 space-y-2">
        <label className="block text-xs font-black uppercase tracking-wide text-slate-400">
          Fast2SMS API key (encrypted ആയി save ചെയ്യും, മുഴുവൻ കാണിക്കില്ല)
        </label>
        <input
          className={inputCls}
          type="password"
          autoComplete="off"
          placeholder={hasKey ? "പുതിയ key ഇടണമെങ്കിൽ ഇവിടെ paste ചെയ്യൂ" : "Fast2SMS API key paste ചെയ്യൂ"}
          value={keyInput}
          onChange={(e) => setKeyInput(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <button
            disabled={busy !== "" || !keyInput.trim()}
            onClick={() => act("save-key", { apiKey: keyInput })}
            className={btnCls + " bg-sky-600 text-white hover:bg-sky-500"}
          >
            Key save ചെയ്യൂ
          </button>
          <button
            disabled={busy !== "" || !hasKey}
            onClick={() => act("test-key")}
            className={btnCls + " bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200"}
          >
            Test (SMS പോകില്ല, balance മാത്രം)
          </button>
          {hasKey && (
            <button
              disabled={busy !== ""}
              onClick={async () => {
                if (await confirmPopup("Fast2SMS key remove ചെയ്യട്ടെ? പിന്നെ SMS ഒന്നും പോകില്ല.", { danger: true, confirmLabel: "Remove" }))
                  act("remove-key");
              }}
              className={btnCls + " bg-rose-50 text-rose-700 hover:bg-rose-100"}
            >
              Key remove
            </button>
          )}
        </div>
        <p className="text-xs font-semibold leading-5 text-slate-400">
          Key എവിടെ കിട്ടും: Fast2SMS panel → Account Setting → API Key → View (mobile OTP വരും) → copy.
          Key ആരോടും share ചെയ്യരുത്, chat-ലും screenshot-ലും ഇടരുത്.
        </p>
      </div>
      )}
    </section>
  );
}
