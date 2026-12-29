import { NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const clean = (v: unknown, max = 1800) => typeof v === "string" ? v.replace(/[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]/g, "").trim().slice(0, max) : "";

/* Staff-facing messages: plain Malayalam, no infrastructure jargon.
   The technical detail is logged server-side only. */
function publicError(status: number, message: string) {
  const m = message.toLowerCase();
  if (status === 429 || m.includes("quota") || m.includes("rate")) return "AI-യുടെ ഇന്നത്തെ ഉപയോഗപരിധി തീർന്നിരിക്കുന്നു. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കുക, അല്ലെങ്കിൽ തയ്യാറാക്കിയ അപേക്ഷ ഉപയോഗിക്കുക.";
  if (status === 401 || status === 403 || m.includes("api key")) return "AI സേവനം ഇപ്പോൾ ലഭ്യമല്ല (സെറ്റിംഗ് പ്രശ്നം). തയ്യാറാക്കിയ അപേക്ഷ ഉപയോഗിക്കുക; പ്രശ്നം തുടർന്നാൽ അറിയിക്കുക.";
  if (status === 404 || m.includes("model")) return "AI സേവനം ഇപ്പോൾ ലഭ്യമല്ല. തയ്യാറാക്കിയ അപേക്ഷ ഉപയോഗിക്കുക; പ്രശ്നം തുടർന്നാൽ അറിയിക്കുക.";
  if (status >= 500) return "AI സേവനം താൽക്കാലികമായി ലഭ്യമല്ല. വീണ്ടും ശ്രമിക്കുക, അല്ലെങ്കിൽ തയ്യാറാക്കിയ അപേക്ഷ ഉപയോഗിക്കുക.";
  return "AI അപേക്ഷ തയ്യാറാക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കുക, അല്ലെങ്കിൽ തയ്യാറാക്കിയ അപേക്ഷ ഉപയോഗിക്കുക.";
}

/* Best-effort per-user rate limit (in-memory; resets on cold start).
   Protects the shared Gemini quota from accidental loops. */
const rateBuckets = new Map<string, number[]>();
function rateLimited(username: string) {
  const now = Date.now(), windowMs = 10 * 60 * 1000, max = 40;
  const hits = (rateBuckets.get(username) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) return true;
  hits.push(now); rateBuckets.set(username, hits); return false;
}

export async function POST(request: Request) {
  let session = null;
  try { session = await getResumeSession(); }
  catch (error) {
    console.error("Application Writer session validation failed", error);
    return NextResponse.json({ success:false, message:"ലോഗിൻ പരിശോധനയിൽ പ്രശ്നമുണ്ട്. വീണ്ടും ലോഗിൻ ചെയ്ത് ശ്രമിക്കുക." }, { status:503 });
  }
  if (!session) return NextResponse.json({ success:false, message:"ലോഗിൻ കാലാവധി കഴിഞ്ഞു. വീണ്ടും ലോഗിൻ ചെയ്ത് ശ്രമിക്കുക." }, { status:401 });
  if (rateLimited(session.username)) return NextResponse.json({ success:false, message:"കുറച്ച് സമയത്തിനുള്ളിൽ ഒരുപാട് AI അപേക്ഷകൾ ഉണ്ടാക്കി. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കുക, അല്ലെങ്കിൽ തയ്യാറാക്കിയ അപേക്ഷ ഉപയോഗിക്കുക." }, { status:429 });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) { console.error("Application Writer: GEMINI_API_KEY missing"); return NextResponse.json({ success:false, message:"AI സേവനം ഇപ്പോൾ ലഭ്യമല്ല (സെറ്റിംഗ് പ്രശ്നം). തയ്യാറാക്കിയ അപേക്ഷ ഉപയോഗിക്കുക." }, { status:503 }); }

  try {
    const body = await request.json();
    const action = body?.action === "translate" ? "translate" : body?.action === "revise" ? "revise" : "generate";
    const language = body?.language === "ml" ? "Malayalam" : "English";
    const allowedTypes = ["application","complaint","affidavit","request","declaration","undertaking","consent","explanation","appeal","custom"];
    const type = allowedTypes.includes(body?.type) ? body.type : "application";
    const to = clean(body?.to, 400), from = clean(body?.from, 800);
    const description = clean(body?.description, 1800);
    const existing = clean(body?.existing, 8000);
    const changes = clean(body?.changes, 1200);
    const requestedStyle = ["standard","detailed","very-detailed"].includes(body?.generationStyle) ? body.generationStyle : "detailed";
    const rawTarget = Number(body?.targetCharacters);
    const targetCharacters = Number.isFinite(rawTarget) ? Math.min(1800, Math.max(100, Math.round(rawTarget))) : 1000;
    const minChars = Math.round(targetCharacters * 0.8), maxChars = Math.round(targetCharacters * 1.2);
    if ((action === "generate" || action === "revise") && !description) {
      return NextResponse.json({ success:false, message:"അപേക്ഷ എന്തിനെക്കുറിച്ചാണെന്ന് എഴുതുക." }, { status:400 });
    }
    if ((action === "translate" || action === "revise") && !existing) return NextResponse.json({ success:false, message:"തിരുത്താൻ അപേക്ഷയില്ല. ആദ്യം ഒരു അപേക്ഷ ഉണ്ടാക്കുക." }, { status:400 });
    if (action === "revise" && !changes) return NextResponse.json({ success:false, message:"എന്ത് തിരുത്തണമെന്ന് എഴുതുക." }, { status:400 });

    const prompt = action === "revise" ? [
      "You are a careful official-letter editor for Kerala, India.",
      "Make ONLY the requested small changes to the existing letter. Do not rewrite unrelated paragraphs or alter facts. Preserve the recipient/applicant/subject/salutation structure exactly. Do not add closing words (വിശ്വസ്തതയോടെ / Yours faithfully), place, date or signature lines.",
      "Keep the same language, tone, structure and official style as the existing letter.",
      "Never invent details. If a requested fact is not supplied, use a clear [placeholder] or omit it.",
      "Document type: " + type,
      "Requested changes: " + changes,
      "Existing document:\n" + existing,
      "Return only the complete revised document body, without explanation or markdown."
    ].join("\\n") : action === "translate" ? [
      "You are a professional Malayalam-English translator for official letters in Kerala, India.",
      "Translate the provided document faithfully into " + language + ".",
      "Preserve names, addresses, numbers, dates, facts, paragraph structure and respectful official tone.",
      "Do not add facts, remove important details, or explain the translation. Preserve the recipient/applicant/subject/salutation structure (translate those labels too). Do not add closing words, place, date or signature lines. Return only the translated document.",
      "Document type: " + type,
      "Document text: " + existing
    ].join("\n") : [
      "You are an expert official application and letter writer for an Akshaya service centre in Kerala, India.",
      "Write a complete, polished, formal " + type + " in " + language + ".",
      "Addressed to: " + (to || "[Recipient / authority not specified]"),
      "Applicant and address: " + (from || "[Applicant name and address not specified]"),
      "Facts and request supplied by the applicant: " + description,
      "The description may be very short or written as keywords. Understand the purpose and expand it into a complete, polished, ready-to-submit formal application. For example, 'police clearance certificate for job' means the applicant respectfully requests a Police Clearance Certificate for an employment purpose.",
      "Write in a genuinely formal, courteous government-office style, not as a short generic note. Use a respectful salutation such as 'Respected Sir/Madam,' or the natural Malayalam equivalent. Explain the applicant's stated purpose in a full paragraph, clearly state why the certificate/document is needed using only the supplied reason, make a humble and explicit request for the authority's favourable action, and finish with a respectful closing such as 'I therefore kindly request you to issue the certificate at the earliest' / 'ആയതിനാൽ, മേൽപ്പറഞ്ഞ സാഹചര്യം പരിഗണിച്ച് ആവശ്യമായ സർട്ടിഫിക്കറ്റ് അനുവദിച്ചു തരണമെന്ന് വിനീതമായി അപേക്ഷിക്കുന്നു.' Adapt the wording naturally to the document type and language.",
      "Generation style: " + requestedStyle + " (tone/detail level). LENGTH IS STRICT: the complete letter text (address blocks, subject, salutation and body together) must be approximately " + targetCharacters + " characters, and must stay between " + minChars + " and " + maxChars + " characters. Count characters as you write, including spaces. For a small target use fewer, shorter paragraphs; for a large target use more substantial paragraphs. Never overshoot the maximum by adding extra paragraphs, and do not pad with repetition; every paragraph must add useful context.",
      "When the prompt is brief, elaborate the formal reasoning and request, but do not invent personal circumstances, employment company names, job titles, dates, addresses, application numbers, legal provisions, or documents enclosed. Use a clear [placeholder] only where a missing specific fact is essential. Do not claim an attachment is enclosed unless the user said so.",
      "Use natural, grammatically correct formal English or Malayalam. In Malayalam, prefer respectful official expressions such as 'വിനീതമായി അപേക്ഷിക്കുന്നു', 'ആയതിനാൽ', 'അനുകൂല നടപടി സ്വീകരിക്കണമെന്ന് അഭ്യർത്ഥിക്കുന്നു' where appropriate; avoid awkward literal translations.",
      "Never invent facts, legal requirements, dates, or personal details. If recipient or applicant details are missing, use a clear [placeholder] rather than rejecting the request.",
      "Format the document exactly like a formal Kerala application, in this order: first the applicant block (പ്രേഷിതൻ, / From,) with the applicant name and address, then the recipient block (സ്വീകർത്താവ്, / To,) with the addressee, then the salutation (സർ, / Sir, — or മാഡം, / Madam, when the addressee is clearly female), then a subject line (വിഷയം: ... / Subject: ...), then the body paragraphs separated by blank lines. Use a [placeholder] only where a detail is missing.",
      language === "Malayalam"
        ? "Transliteration: write the WHOLE letter in Malayalam script, including proper nouns. Transliterate the applicant name, house name, place, ward and the recipient's name/designation/office into Malayalam script consistently (the same name spelled the same way every time); do not leave English words mixed in, except numbers, dates and official abbreviations that are normally written in English. Keep every number, date, phone number and ID exactly as supplied."
        : "Keep the applicant/recipient names, place names, numbers, dates and IDs exactly as supplied; do not alter their spelling.",
      "Do NOT include a letterhead, centre contact details, place, date, closing words such as വിശ്വസ്തതയോടെ / Yours faithfully, signature line, applicant name at the end, markdown, or commentary — the place/date/signature block is added separately by the tool. End with the final request paragraph."
    ].join("\n");

    const model = clean(process.env.GEMINI_MODEL, 100) || "gemini-3.5-flash-lite";
    const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
      method:"POST", headers:{"Content-Type":"application/json","x-goog-api-key":apiKey},
      body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{temperature:0.3,maxOutputTokens:4096}}),
      signal:AbortSignal.timeout(45000),cache:"no-store"
    });
    const data = await upstream.json().catch(()=>({}));
    if (!upstream.ok) {
      const message = typeof data?.error?.message === "string" ? data.error.message : "No provider detail";
      console.error("Application Writer Gemini failure",{status:upstream.status,model,message});
      return NextResponse.json({success:false,message:publicError(upstream.status,message)},{status:upstream.status===429?429:502});
    }
    const content = (data?.candidates?.[0]?.content?.parts ?? []).map((p:{text?:string})=>typeof p?.text==="string"?p.text:"").join("\n").trim().slice(0,10000);
    const truncated = data?.candidates?.[0]?.finishReason === "MAX_TOKENS";
    if (!content) return NextResponse.json({success:false,message:"AI ഒഴിഞ്ഞ മറുപടിയാണ് നൽകിയത്. വിവരങ്ങൾ പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കുക."},{status:502});
    const headingMap:Record<string,string>={application:language==="Malayalam"?"അപേക്ഷ":"APPLICATION",complaint:language==="Malayalam"?"പരാതി":"COMPLAINT",affidavit:language==="Malayalam"?"സത്യവാങ്മൂലം":"AFFIDAVIT",request:language==="Malayalam"?"അഭ്യർത്ഥനാകത്ത്":"REQUEST LETTER",declaration:language==="Malayalam"?"സ്വയം പ്രഖ്യാപനം":"SELF DECLARATION",undertaking:language==="Malayalam"?"ഉത്തരവാദിത്ത പ്രഖ്യാപനം":"UNDERTAKING",consent:language==="Malayalam"?"സമ്മതപത്രം":"CONSENT LETTER",explanation:language==="Malayalam"?"വിശദീകരണക്കത്ത്":"EXPLANATION",appeal:language==="Malayalam"?"അപ്പീൽ":"APPEAL"};
    return NextResponse.json({success:true,content,heading:headingMap[type] || (language==="Malayalam"?"രേഖ":"DOCUMENT"),truncated});
  } catch (error) {
    const timeout = error instanceof Error && (error.name==="TimeoutError" || error.name==="AbortError");
    if (timeout) return NextResponse.json({success:false,message:"AI മറുപടി തരാൻ വൈകുന്നു. വീണ്ടും ശ്രമിക്കുക, അല്ലെങ്കിൽ തയ്യാറാക്കിയ അപേക്ഷ ഉപയോഗിക്കുക."},{status:504});
    console.error("Application Writer API failed",error);
    return NextResponse.json({success:false,message:"AI അപേക്ഷ തയ്യാറാക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കുക, അല്ലെങ്കിൽ തയ്യാറാക്കിയ അപേക്ഷ ഉപയോഗിക്കുക."},{status:500});
  }
}