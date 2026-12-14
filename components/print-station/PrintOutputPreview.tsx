"use client";

import React, { useEffect, useMemo, useState } from "react";

type PrintDoc = { id: string; file: File; cardSide?: "front" | "back"; rotate?: number; colour?: "bw" | "colour" };
type Props = {
  service: "idcopy" | "passport" | "pvc" | "laminated";
  docs: PrintDoc[];
  idLayout: string;
  idSize: string;
  passportPack: "4" | "8";
  cutLines?: boolean;
};

function useObjectUrl(file?: File) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!file) { setUrl(""); return; }
    const value = URL.createObjectURL(file);
    setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [file]);
  return url;
}

function Photo({ file, label, grayscale = false }: { file?: File; label: string; grayscale?: boolean }) {
  const url = useObjectUrl(file);
  return <div className="relative flex min-h-24 items-center justify-center overflow-hidden border border-dashed border-slate-400 bg-white">
    {url ? <img src={url} alt={label} className="h-full w-full object-contain" style={{ filter: grayscale ? "grayscale(1)" : "none" }} /> : <span className="p-3 text-xs text-slate-400">{label} image required</span>}
    <span className="absolute bottom-1 left-1 rounded bg-white/90 px-1.5 py-0.5 text-[9px] font-bold">{label}</span>
  </div>;
}

export default function PrintOutputPreview({ service, docs, idLayout, idSize, passportPack, cutLines = true }: Props) {
  const front = docs.find(d => d.cardSide === "front") || docs[0];
  const back = docs.find(d => d.cardSide === "back") || docs[1];
  const photo = docs.find(d => d.file.type.startsWith("image/") && !d.cardSide) || docs[0];
  const [photoUrl, setPhotoUrl] = useState("");
  useEffect(() => {
    if (!photo?.file) { setPhotoUrl(""); return; }
    const url = URL.createObjectURL(photo.file);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo?.file]);
  const isPassport = service === "passport";
  const isIdCopy = service === "idcopy";
  const count = isPassport ? Number(passportPack) : 2;
  const cardWidth = idSize === "biggest" ? "48%" : idSize === "big" ? "40%" : "32%";
  const ordered = useMemo(() => isIdCopy && idLayout === "one-below" ? "flex-col" : "flex-row", [isIdCopy, idLayout]);

  return <section className="my-4 rounded-2xl border bg-slate-50 p-3">
    <div className="mb-2 flex items-center justify-between gap-2">
      <b className="text-sm">Actual output layout preview</b>
      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">A4 sheet</span>
    </div>
    <div className="mx-auto aspect-[210/297] w-full max-w-[360px] overflow-hidden border border-slate-300 bg-white p-[4%] shadow-sm">
      {isPassport ? <div className="grid h-full grid-cols-2 content-start gap-[2%]">
        {Array.from({ length: count }, (_, i) => <div key={i} className={"relative aspect-[35/45] overflow-hidden bg-white " + (cutLines ? "border border-dashed border-slate-500" : "")}>
          {photoUrl && <img src={photoUrl} alt={"Passport photo " + (i + 1)} className="h-full w-full object-cover" />}
          {!photoUrl && <div className="grid h-full place-items-center text-[9px] text-slate-400">Upload photo</div>}
          <span className="absolute bottom-0 right-0 bg-white/90 px-1 text-[8px]">{i + 1}</span>
        </div>)}
      </div> : <div className={"flex h-full items-start justify-center gap-[2%] " + ordered}>
        <div style={{ width: isIdCopy ? cardWidth : "47%" }} className={"overflow-hidden " + (cutLines ? "border border-dashed border-slate-500" : "")}>
          <Photo file={front?.file} label="FRONT" grayscale={front?.colour === "bw"} />
        </div>
        <div style={{ width: isIdCopy ? cardWidth : "47%" }} className={"overflow-hidden " + (cutLines ? "border border-dashed border-slate-500" : "")}>
          <Photo file={back?.file} label="BACK" grayscale={back?.colour === "bw"} />
        </div>
      </div>}
    </div>
    <p className="mt-2 text-center text-[11px] text-slate-500">
      {isPassport ? `${count} passport photos · 3.5 × 4.5 cm target size` : `ID sides · ${idLayout === "one-below" ? "one below" : "side by side"} · ${idSize} output`}
    </p>
  </section>;
}
