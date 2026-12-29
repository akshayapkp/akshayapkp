import { NextResponse } from "next/server";
import {
  buildContentPrompt,
  cleanOccasion,
  parseContentReply,
  type PosterLanguage,
} from "@/app/ai-poster/posterCore";
import {
  clean,
  generatePosterText,
  isTimeout,
  staffGate,
  timeoutResponse,
} from "@/lib/ai-poster-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* AI Poster step 2: AI writes heading + content + picture subject.
   Text only — no image cost here. */
export async function POST(request: Request) {
  const gate = await staffGate("content");
  if (!gate.ok) return gate.response;

  try {
    const body = await request.json().catch(() => ({}));
    const action =
      body?.action === "suggest" ? "suggest" : body?.action === "picture" ? "picture" : "generate";
    const subject = clean(body?.subject, 2000);
    const heading = clean(body?.heading, 300);
    const content = clean(body?.content, 1500);
    const suggestion = clean(body?.suggestion, 600);
    if (!subject && action === "generate") {
      return NextResponse.json(
        { success: false, message: "Poster enthaanu ennu subject ezhuthu. (Write what the poster is about.)" },
        { status: 400 }
      );
    }
    if (action !== "generate" && !heading && !content) {
      return NextResponse.json(
        { success: false, message: "Aadyam content undakku. (Create the content first.)" },
        { status: 400 }
      );
    }
    if (action === "suggest" && !suggestion) {
      return NextResponse.json(
        { success: false, message: "Enthu maattanam ennu ezhuthu. (Write what to change.)" },
        { status: 400 }
      );
    }

    const prompt = buildContentPrompt({
      subject,
      occasion: cleanOccasion(body?.occasion),
      language: (body?.language === "en" ? "en" : "ml") as PosterLanguage,
      centreName: clean(body?.centreName, 120) || "AKSHAYA POOKIPARAMB",
      phone: clean(body?.phone, 30),
      action,
      heading,
      content,
      suggestion,
    });

    const result = await generatePosterText(gate.provider, gate.apiKey, prompt);
    if (!result.ok) return result.response;

    const parsed = parseContentReply(result.text);
    if (!parsed) {
      console.error("AI Poster content: unparseable reply");
      return NextResponse.json(
        {
          success: false,
          message: "AI content sheriyaayi thannilla. Veendum try cheyyu. (AI content was unclear — try again.)",
        },
        { status: 502 }
      );
    }
    return NextResponse.json({ success: true, ...parsed });
  } catch (error) {
    if (isTimeout(error)) return timeoutResponse();
    console.error("AI Poster content API failed", error);
    return NextResponse.json(
      { success: false, message: "AI content undakkan kazhinjilla. Veendum try cheyyu." },
      { status: 500 }
    );
  }
}
