"use client";

import { useEffect, useRef, useState } from "react";
import { isValidPin, lookupPincode, pinAddressLine, type PinResult } from "@/lib/pincode-core";

/* Optional PIN helper shown under an address field: type the 6-digit
 * PIN and the place/district/state line is offered/filled by the
 * parent via onFound. Never blocks typing or submit; invalid PIN
 * shows a gentle hint only. */

export default function PincodeHelper({
  onFound,
  malayalam = true,
}: {
  onFound: (line: string, result: PinResult, pin: string) => void;
  malayalam?: boolean;
}) {
  const [pin, setPin] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "found" | "notfound">("idle");
  const [line, setLine] = useState("");
  const lastLookup = useRef("");
  const onFoundRef = useRef(onFound);
  onFoundRef.current = onFound;

  useEffect(() => {
    if (!isValidPin(pin)) {
      setStatus("idle");
      setLine("");
      return;
    }
    if (lastLookup.current === pin) return;
    const timer = setTimeout(() => {
      lastLookup.current = pin;
      setStatus("loading");
      lookupPincode(pin).then((result) => {
        if (lastLookup.current !== pin) return;
        if (!result) {
          setStatus("notfound");
          setLine("");
          return;
        }
        const addressLine = pinAddressLine(pin, result);
        setLine(addressLine);
        setStatus("found");
        onFoundRef.current(addressLine, result, pin);
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [pin]);

  return (
    <div style={{ display: "grid", gap: 4 }}>
      <input
        value={pin}
        inputMode="numeric"
        autoComplete="postal-code"
        maxLength={6}
        placeholder={malayalam ? "PIN കോഡ് (6 അക്കം) — സ്ഥലം automatic ആയി വരും" : "PIN code (6 digits) — place fills automatically"}
        aria-label="PIN code"
        onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
        style={{
          height: 42, border: "1px dashed #b9cbe0", borderRadius: 11,
          padding: "0 11px", outline: 0, fontSize: 14, background: "transparent", color: "inherit",
        }}
      />
      {status === "loading" && (
        <small style={{ fontSize: 12.5, opacity: 0.75 }}>{malayalam ? "സ്ഥലം തിരയുന്നു…" : "Finding place…"}</small>
      )}
      {status === "found" && line && (
        <small style={{ fontSize: 12.5, fontWeight: 700 }}>📍 {line}</small>
      )}
      {status === "notfound" && (
        <small style={{ fontSize: 12.5, opacity: 0.75 }}>
          {malayalam
            ? "ഈ PIN-ന് സ്ഥലം കിട്ടിയില്ല — വിലാസം കൈകൊണ്ട് type ചെയ്യൂ."
            : "No place found for this PIN — type the address manually."}
        </small>
      )}
    </div>
  );
}
