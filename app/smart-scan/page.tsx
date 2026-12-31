"use client";

import { ChangeEvent, useMemo, useState } from "react";
import { PDFDocument } from "pdf-lib";
import { Camera, FileImage, FilePlus2, Files, ScanText, Trash2, Download, Loader2 } from "lucide-react";

type SourceFile = { id: string; file: File; preview?: string };

export default function SmartScanPage() {
  const [items, setItems] = useState<SourceFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ocrText, setOcrText] = useState("");
  const [progress, setProgress] = useState(0);
  const [ocrLanguage, setOcrLanguage] = useState<"eng" | "mal" | "eng+mal">("eng+mal");

  const totalSize = useMemo(() => items.reduce((n, item) => n + item.file.size, 0), [items]);

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).filter((file) =>
      file.type === "application/pdf" || ["image/jpeg", "image/png", "image/webp"].includes(file.type)
    );
    setItems((current) => [
      ...current,
      ...files.map((file) => ({ id: crypto.randomUUID(), file, preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined })),
    ]);
    if (files.length) setMessage(files.length + " ഫയൽ(കൾ) ചേർത്തു.");
    event.target.value = "";
  }

  function removeItem(id: string) {
    setItems((current) => {
      const target = current.find((item) => item.id === id);
      if (target?.preview) URL.revokeObjectURL(target.preview);
      return current.filter((item) => item.id !== id);
    });
  }

  async function imageFileToPng(file: File): Promise<Uint8Array> {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image conversion is not supported in this browser.");
    context.drawImage(bitmap, 0, 0); bitmap.close();
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Image conversion failed.")), "image/png"));
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function makePdf() {
    if (!items.length) return;
    setBusy(true); setMessage("PDF തയ്യാറാക്കുന്നു…"); setProgress(0);
    try {
      const output = await PDFDocument.create();
      for (let index = 0; index < items.length; index++) {
        const { file } = items[index];
        const bytes = await file.arrayBuffer();
        if (file.type === "application/pdf") {
          const source = await PDFDocument.load(bytes);
          const pages = await output.copyPages(source, source.getPageIndices());
          pages.forEach((page) => output.addPage(page));
        } else {
          const image = file.type === "image/png" ? await output.embedPng(bytes) : file.type === "image/webp" ? await output.embedPng(await imageFileToPng(file)) : await output.embedJpg(bytes);
          const page = output.addPage([595.28, 841.89]);
          const scale = Math.min(555 / image.width, 801 / image.height);
          const width = image.width * scale; const height = image.height * scale;
          page.drawImage(image, { x: (595.28 - width) / 2, y: (841.89 - height) / 2, width, height });
        }
        setProgress(Math.round(((index + 1) / items.length) * 100));
      }
      const pdfBytes = await output.save();
      const pdfBuffer = new Uint8Array(pdfBytes).buffer as ArrayBuffer;
      const blob = new Blob([pdfBuffer], { type: "application/pdf" });
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = "akshaya-scan.pdf"; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("PDF വിജയകരമായി തയ്യാറാക്കി ഡൗൺലോഡ് ചെയ്തു.");
    } catch (error) {
      console.error(error); setMessage("PDF തയ്യാറാക്കാൻ കഴിഞ്ഞില്ല. ഫയൽ കേടായിട്ടുണ്ടോ എന്ന് പരിശോധിക്കുക.");
    } finally { setBusy(false); }
  }

  async function runOcr() {
    const imageItem = items.find((item) => item.file.type.startsWith("image/"));
    if (!imageItem) { setMessage("OCR ചെയ്യാൻ ആദ്യം ഒരു ചിത്രം ചേർക്കുക."); return; }
    setBusy(true); setMessage("ചിത്രത്തിലെ എഴുത്ത് തിരിച്ചറിയുന്നു…"); setOcrText("");
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker(ocrLanguage);
      try {
        const result = await worker.recognize(imageItem.file);
        setOcrText(result.data.text.trim());
      } finally {
        await worker.terminate();
      }
      setMessage("OCR പൂർത്തിയായി. തിരിച്ചറിഞ്ഞ എഴുത്ത് താഴെ കാണാം.");
    } catch (error) {
      console.error(error); setMessage("OCR പൂർത്തിയാക്കാനായില്ല. വീണ്ടും ശ്രമിക്കുക.");
    } finally { setBusy(false); }
  }

  return (
    <main className="scan-shell">
      <style>{`
        *{box-sizing:border-box}.scan-shell{min-height:calc(100dvh / var(--screen-fit, 1));display:flex;flex-direction:column;background:#f4f7fb;color:#172033;padding:20px 18px 18px;font-family:Arial,sans-serif}
        .scan-wrap{max-width:1560px;margin:0 auto;width:100%;flex:1 0 auto;display:flex;flex-direction:column}.scan-panel{flex:1 0 auto;display:flex;flex-direction:column}.scan-head{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:12px}
        .scan-brand{font-size:13px;font-weight:800;letter-spacing:.12em;color:#2563eb}.scan-title{font-size:clamp(27px,4vw,38px);font-weight:800;margin:8px 0}.scan-sub{color:#64748b;line-height:1.6;margin:0}
        .scan-panel{background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:18px;box-shadow:0 8px 30px #0f172a08;margin-top:10px}
        .scan-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}.scan-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 16px;border-radius:12px;border:1px solid #dbe3ef;background:#fff;color:#172033;font-weight:700;cursor:pointer}
        .scan-btn.primary{background:#2563eb;color:#fff;border-color:#2563eb}.scan-btn:disabled{opacity:.55;cursor:not-allowed}.scan-drop{border:2px dashed #bfcee3;border-radius:16px;padding:28px 16px;text-align:center;background:#f8fbff;flex:1 0 auto;display:flex;flex-direction:column;align-items:center;justify-content:center}
        .scan-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px;margin-top:16px}.scan-file{border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;background:#fff}.scan-thumb{height:130px;background:#f1f5f9;display:flex;align-items:center;justify-content:center;overflow:hidden}.scan-thumb img{width:100%;height:100%;object-fit:contain}.scan-file-info{padding:10px}.scan-file-name{font-size:13px;font-weight:700;overflow-wrap:anywhere}.scan-muted{font-size:12px;color:#64748b;margin-top:5px}
        .scan-remove{border:0;background:#fff1f2;color:#be123c;border-radius:9px;padding:7px;cursor:pointer;float:right}.scan-status{margin-top:14px;color:#1d4ed8;font-size:14px}.scan-progress{height:7px;background:#e2e8f0;border-radius:10px;overflow:hidden;margin-top:10px}.scan-progress span{display:block;height:100%;background:#2563eb}
        .scan-text{width:100%;min-height:150px;border:1px solid #dbe3ef;border-radius:12px;padding:12px;font:14px/1.6 Arial;resize:vertical}.scan-foot{font-size:12px;color:#64748b;line-height:1.6;margin-top:12px}
        @media(max-width:600px){.scan-shell{padding:20px 12px}.scan-panel{padding:16px}.scan-head{align-items:flex-start}}
      `}</style>
      <div className="scan-wrap">
        <header className="scan-head"><div><div className="scan-brand">AKSHAYA POOKIPARAMB · DOCUMENT TOOLS</div><h1 className="scan-title">Smart Scan &amp; PDF</h1><p className="scan-sub">ചിത്രങ്ങളും PDF-കളും ചേർത്ത് ഒറ്റ PDF ആക്കാം; ചിത്രങ്ങളിൽ നിന്ന് എഴുത്തും തിരിച്ചറിയാം.</p></div></header>
        <section className="scan-panel">
          <div className="scan-drop"><FilePlus2 size={34} color="#2563eb" style={{margin:"0 auto 10px"}}/><h2 style={{fontSize:18,margin:"0 0 8px"}}>ഡോക്യുമെന്റുകൾ ചേർക്കുക</h2><p className="scan-sub">PDF, JPG, JPEG, PNG, WEBP ഫയലുകൾ പിന്തുണയ്ക്കുന്നു.</p>
            <div className="scan-actions" style={{justifyContent:"center"}}>
              <label className="scan-btn primary"><Files size={17}/> ഫയലുകൾ തിരഞ്ഞെടുക്കുക<input hidden type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" onChange={addFiles}/></label>
              <label className="scan-btn"><Camera size={17}/> ക്യാമറയിൽ സ്കാൻ ചെയ്യുക<input hidden type="file" accept="image/*" capture="environment" onChange={addFiles}/></label>
            </div>
          </div>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,marginTop:20}}><strong>തിരഞ്ഞെടുത്ത ഫയലുകൾ ({items.length})</strong><span className="scan-muted">{(totalSize/1024/1024).toFixed(2)} MB</span></div>
          {items.length ? <div className="scan-grid">{items.map((item,index)=><article className="scan-file" key={item.id}><div className="scan-thumb">{item.preview?<img src={item.preview} alt={item.file.name}/>:<FileImage size={38} color="#64748b"/>}</div><div className="scan-file-info"><button className="scan-remove" onClick={()=>removeItem(item.id)} aria-label="Remove file"><Trash2 size={15}/></button><div className="scan-file-name">{index+1}. {item.file.name}</div><div className="scan-muted">{(item.file.size/1024).toFixed(0)} KB · {item.file.type==="application/pdf"?"PDF":"Image"}</div></div></article>)}</div>:<p className="scan-muted" style={{textAlign:"center",padding:18}}>ഇതുവരെ ഫയലുകളൊന്നും ചേർത്തിട്ടില്ല.</p>}
          <div className="scan-actions"><button className="scan-btn primary" disabled={!items.length||busy} onClick={makePdf}><Download size={17}/> ഒറ്റ PDF ആക്കി ഡൗൺലോഡ് ചെയ്യുക</button><select aria-label="OCR language" value={ocrLanguage} disabled={busy} onChange={(event)=>setOcrLanguage(event.target.value as "eng" | "mal" | "eng+mal")} style={{border:"1px solid #dbe3ef",borderRadius:12,padding:"10px 12px",background:"#fff",color:"#172033"}}><option value="eng+mal">English + മലയാളം</option><option value="mal">മലയാളം</option><option value="eng">English</option></select><button className="scan-btn" disabled={!items.some(x=>x.file.type.startsWith("image/"))||busy} onClick={runOcr}><ScanText size={17}/> ചിത്രം OCR ചെയ്യുക</button><button className="scan-btn" disabled={!items.length||busy} onClick={()=>{items.forEach(x=>x.preview&&URL.revokeObjectURL(x.preview));setItems([]);setOcrText("");setMessage("ഫയലുകൾ നീക്കം ചെയ്തു.");}}>എല്ലാം നീക്കുക</button></div>
          {busy&&<div className="scan-progress"><span style={{width:progress+"%"}}/></div>}{message&&<p className="scan-status" role="status">{busy&&<Loader2 size={14} style={{verticalAlign:"middle",marginRight:6}}/>}{message}</p>}
        </section>
        {ocrText&&<section className="scan-panel"><h2 style={{fontSize:18,marginTop:0}}>OCR ഫലം</h2><textarea className="scan-text" readOnly value={ocrText}/><div className="scan-actions"><button className="scan-btn" onClick={()=>navigator.clipboard.writeText(ocrText)}>എഴുത്ത് കോപ്പി ചെയ്യുക</button></div></section>}
        <p className="scan-foot">ഫയലുകൾ ഈ ബ്രൗസറിൽ തന്നെ പ്രോസസ് ചെയ്യുന്നു. WEBP ചിത്രങ്ങളും PDF-ലേക്ക് മാറ്റാം. OCR-ൽ English, മലയാളം, രണ്ടും ചേർന്ന ഭാഷകൾ തിരഞ്ഞെടുക്കാം. മലയാളം OCR ഫലത്തിന്റെ കൃത്യത ചിത്രത്തിന്റെ ഗുണമേന്മയും ഭാഷാ ഡാറ്റ ലഭ്യതയും ആശ്രയിച്ചിരിക്കും.</p>
      </div>
    </main>
  );
}
