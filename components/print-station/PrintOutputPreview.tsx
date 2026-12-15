"use client";

import React, { useEffect, useMemo, useState } from "react";
import { PDFDocument, rgb } from "pdf-lib";

type PrintDoc = { id: string; file: File; cardSide?: "front" | "back"; rotate?: number; colour?: "bw" | "colour" };
type Props = {
  service: "idcopy" | "passport" | "pvc" | "laminated";
  docs: PrintDoc[];
  idLayout: string;
  idSize: string;
  passportPack: "4" | "8";
  cutLines?: boolean;
  pvcOrientation?: "sideways" | "upright";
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

export default function PrintOutputPreview({ service, docs, idLayout, idSize, passportPack, cutLines = true, pvcOrientation = "sideways" }: Props) {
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
  const cardDimensions:Record<string,[number,number]>={real:[85.6,54],big:[128,81],biggest:[198,125]};
  const [cardMmW,cardMmH]=cardDimensions[idSize]||cardDimensions.real;
  const cardScale=idLayout==="one-below"?Math.min(1,190/cardMmW,257/(2*cardMmH+10)):Math.min(1,190/(2*cardMmW+10),257/cardMmH);
  const cardWidth=`${cardMmW*cardScale/210*100}%`,cardAspectRatio=`${cardMmW}/${cardMmH}`,pvcAspectRatio=pvcOrientation==="upright"?"54/85.6":"85.6/54";
  const ordered = useMemo(() => idLayout === "one-below" ? "flex-col" : "flex-row", [idLayout]);
  const [showBackSide,setShowBackSide]=useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  async function exportPrintPdf() {
    setExporting(true); setExportError("");
    try {
      const pdf = await PDFDocument.create();
      const a4 = [595.28, 841.89] as const;
      const passportSheet = [432, 288] as const;
      const pvcMm=pvcOrientation==="upright"?[54,85.6]:[85.6,54];
      const page = pdf.addPage(isPassport ? [152.4 / 25.4 * 72, 101.6 / 25.4 * 72] : service==="pvc" ? [pvcMm[0]/25.4*72,pvcMm[1]/25.4*72] : [...a4]);
      const embed = async (file?: File) => {
        if (!file) return null;
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (file.type === "image/png") return pdf.embedPng(bytes);
        if (file.type === "image/jpeg") return pdf.embedJpg(bytes);
        if (file.type === "image/webp") {
          const image = new Image(); const url = URL.createObjectURL(file);
          try { image.src = url; await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error("Could not read image."));});
            const canvas=document.createElement("canvas"); canvas.width=image.naturalWidth; canvas.height=image.naturalHeight;
            const ctx=canvas.getContext("2d"); if(!ctx) throw new Error("Image conversion unavailable."); ctx.drawImage(image,0,0);
            const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(new Error("Image conversion failed.")),"image/jpeg",0.96));
            return pdf.embedJpg(new Uint8Array(await blob.arrayBuffer()));
          } finally { URL.revokeObjectURL(url); }
        }
        throw new Error("Print PDF supports JPG, PNG or WEBP images for this studio.");
      };
      if (isPassport) {
        const image = await embed(photo?.file); if (!image) throw new Error("Upload a passport photo first.");
        const width = 30 / 25.4 * 72, height = 40 / 25.4 * 72;
        const gap = 2 / 25.4 * 72, sheetW = 152.4 / 25.4 * 72, sheetH = 101.6 / 25.4 * 72;
        const cols = 4, rows = 2, perSheet = cols * rows, totalSheets = Math.ceil(Number(passportPack) / perSheet);
        for (let sheet = 0; sheet < totalSheets; sheet++) {
          const target = sheet === 0 ? page : pdf.addPage([sheetW, sheetH]);
          const x0 = (sheetW - cols * width - (cols - 1) * gap) / 2;
          const y0 = (sheetH - rows * height - (rows - 1) * gap) / 2;
          const countOnSheet = Math.min(perSheet, Number(passportPack) - sheet * perSheet);
          for (let i = 0; i < countOnSheet; i++) {
            const col = i % cols, row = Math.floor(i / cols);
            const x = x0 + col * (width + gap), y = sheetH - y0 - height - row * (height + gap);
            target.drawImage(image, { x, y, width, height });
            if (cutLines) target.drawRectangle({ x, y, width, height, borderWidth: 0.35, borderDashArray: [2, 2], borderColor: rgb(0.35, 0.35, 0.35) });
          }
        }
      } else if(service==="pvc") {
        if(!front?.file||!back?.file)throw new Error("Upload both Front and Back images first.");
        const frontImage=await embed(front.file),backImage=await embed(back.file);if(!frontImage||!backImage)throw new Error("Both PVC card sides are required.");
        const width=pvcMm[0]/25.4*72,height=pvcMm[1]/25.4*72;
        page.drawImage(frontImage,{x:0,y:0,width,height});
        if(cutLines)page.drawRectangle({x:0,y:0,width,height,borderWidth:.35,borderDashArray:[2,2],borderColor:rgb(.35,.35,.35)});
        const backPage=pdf.addPage([width,height]);backPage.drawImage(backImage,{x:0,y:0,width,height});
        if(cutLines)backPage.drawRectangle({x:0,y:0,width,height,borderWidth:.35,borderDashArray:[2,2],borderColor:rgb(.35,.35,.35)});
      } else {
        if (!front?.file || !back?.file) throw new Error("Upload both Front and Back images first.");
        const frontImage=await embed(front.file),backImage=await embed(back.file);
        if(!frontImage||!backImage) throw new Error("Both card images are required.");
        const dimensions = service==="pvc"?(pvcOrientation==="upright"?[54,85.6]:[85.6,54]):idSize === "biggest" ? [198,125] : idSize === "big" ? [128,81] : [85.6,54];
        const vertical=idLayout==="one-below",gapMm=10;
        const scale=vertical?Math.min(1,(297-40-gapMm)/(2*dimensions[1]),190/dimensions[0]):Math.min(1,190/(2*dimensions[0]+gapMm),190/dimensions[1]);
        const width=dimensions[0]*scale/25.4*72,height=dimensions[1]*scale/25.4*72,gap=gapMm/25.4*72;
        const topMm=vertical?20:25,xMm=vertical?(210-dimensions[0]*scale)/2:(210-2*dimensions[0]*scale-gapMm)/2;
        const positions=vertical?[[xMm*72/25.4,a4[1]-topMm*72/25.4-height],[xMm*72/25.4,a4[1]-(topMm+dimensions[1]*scale+gapMm)*72/25.4-height]]:[[xMm*72/25.4,a4[1]-topMm*72/25.4-height],[(xMm+dimensions[0]*scale+gapMm)*72/25.4,a4[1]-topMm*72/25.4-height]];
        for(const [idx,img] of [frontImage,backImage].entries()){
          const [x,y]=positions[idx]; page.drawImage(img,{x,y,width,height});
          if(cutLines) page.drawRectangle({x,y,width,height,borderWidth:0.4,borderDashArray:[3,2],borderColor:rgb(0.35,0.35,0.35)});
        }
      }
      const bytes=await pdf.save(); const safeBytes=new Uint8Array(bytes.byteLength); safeBytes.set(bytes); const blob=new Blob([safeBytes.buffer],{type:"application/pdf"}); const url=URL.createObjectURL(blob);
      const a=document.createElement("a");a.href=url;a.download=isPassport?`passport-${passportPack}-photos-4x6.pdf`:service==="pvc"?`pvc-id-card-${pvcOrientation}-front-back.pdf`:`${service}-id-output-a4.pdf`;a.click();URL.revokeObjectURL(url);
    } catch(e) { setExportError(e instanceof Error?e.message:"Could not create print PDF."); }
    finally { setExporting(false); }
  }

  return <section className="my-4 rounded-2xl border bg-slate-50 p-3">
    <div className="mb-2 flex items-center justify-between gap-2">
      <b className="text-sm">Actual output layout preview</b>
      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{isPassport ? "6 × 4 inch sheet" : service==="pvc" ? "ATM card size · Front & Back" : "A4 sheet"}</span>
    </div>
    <div className={"mx-auto w-full max-w-[360px] overflow-hidden border border-slate-300 bg-white p-[4%] shadow-sm " + (isPassport ? "aspect-[3/2]" : service==="pvc" ? (pvcOrientation==="upright"?"aspect-[54/85.6]":"aspect-[85.6/54]") : "aspect-[210/297]")}>
      {isPassport ? <div className="grid h-full grid-cols-4 content-start gap-[2%]">
        {Array.from({ length: Math.min(count, 8) }, (_, i) => <div key={i} className={"relative aspect-[3/4] overflow-hidden bg-white " + (cutLines ? "border border-dashed border-slate-500" : "")}>
          {photoUrl && <img src={photoUrl} alt={"Passport photo " + (i + 1)} className="h-full w-full object-cover" />}
          {!photoUrl && <div className="grid h-full place-items-center text-[9px] text-slate-400">Upload photo</div>}
          <span className="absolute bottom-0 right-0 bg-white/90 px-1 text-[8px]">{i + 1}</span>
        </div>)}
      </div> : service==="pvc"?<div className="flex h-full flex-col items-center justify-start gap-2"><div style={{width:"54%",aspectRatio:pvcAspectRatio}} className={"overflow-hidden "+(cutLines?"border border-dashed border-slate-500":"")}><Photo file={showBackSide?back?.file:front?.file} label={showBackSide?"BACK SIDE":"FRONT SIDE"}/></div><button type="button" onClick={()=>setShowBackSide(v=>!v)} className="rounded-full border bg-white px-4 py-2 text-xs font-bold">↻ Flip to {showBackSide?"Front":"Back"} Side</button></div>:<div className={"flex h-full items-start justify-center gap-[2%] " + ordered}>
        <div style={{ width: isIdCopy ? cardWidth : "47%",aspectRatio:isIdCopy?cardAspectRatio:undefined }} className={"overflow-hidden " + (cutLines ? "border border-dashed border-slate-500" : "")}>
          <Photo file={front?.file} label="FRONT" grayscale={front?.colour === "bw"} />
        </div>
        <div style={{ width: isIdCopy ? cardWidth : "47%",aspectRatio:isIdCopy?cardAspectRatio:undefined }} className={"overflow-hidden " + (cutLines ? "border border-dashed border-slate-500" : "")}>
          <Photo file={back?.file} label="BACK" grayscale={back?.colour === "bw"} />
        </div>
      </div>}
    </div>
    <button type="button" onClick={exportPrintPdf} disabled={exporting||(isPassport?!photo?.file:!front?.file||!back?.file)} className="mt-3 w-full rounded-xl bg-amber-400 px-4 py-3 text-sm font-black text-slate-900 disabled:opacity-60">{exporting ? "Preparing print PDF…" : isPassport ? "Download 4 × 6 inch Passport PDF" : service==="pvc" ? "Download PVC Card PDF · Front & Back" : "Download A4 ID Print PDF"}</button>
    {exportError && <p role="alert" className="mt-2 text-xs text-rose-600">{exportError}</p>}
    <p className="mt-2 text-center text-[11px] text-slate-500">
      {isPassport ? `${count} passport photos · ${Math.ceil(count / 8)} 4 × 6 inch sheet(s) · 3 × 4 cm each` : `ID sides · ${idLayout === "one-below" ? "one below" : "side by side"} · ${idSize} output`}
    </p>
  </section>;
}
