import { NextResponse } from "next/server";
import {
  buildImagePrompt,
  cleanOccasion,
  posterSizeById,
  validateReferenceImage,
  type PosterLanguage,
} from "@/app/ai-poster/posterCore";
import {
  clean,
  generatePosterImage,
  isTimeout,
  staffGate,
  timeoutResponse,
  type ReferenceImage,
} from "@/lib/ai-poster-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

/* AI Poster step 3: AI generates the poster image. The centre
   banner is NOT drawn by AI — the client composites it with the
   official logo so name/phone are always correct. */
export async function POST(request: Request) {
  const gate = await staffGate("image");
  if (!gate.ok) return gate.response;

  try {
    const body = await request.json().catch(() => ({}));
    const heading = clean(body?.heading, 300);
    const content = clean(body?.content, 1500);
    const pictureSubject = clean(body?.pictureSubject, 1500);
    if (!heading || !content) {
      return NextResponse.json(
        { success: false, message: "Heading-um content-um venam. (Heading and content are needed.)" },
        { status: 400 }
      );
    }

    let reference: ReferenceImage | undefined;
    if (body?.reference?.data) {
      const mimeType = clean(body.reference.mimeType, 60);
      const data = typeof body.reference.data === "string" ? body.reference.data : "";
      const approxBytes = Math.floor((data.length * 3) / 4);
      const problem = validateReferenceImage(mimeType, approxBytes);
      if (problem || !/^[A-Za-z0-9+/=]+$/.test(data.slice(0, 200))) {
        return NextResponse.json(
          { success: false, message: problem || "Style reference image sheriyalla." },
          { status: 400 }
        );
      }
      reference = { mimeType, data };
    }

    const size = posterSizeById(body?.sizeId);
    const prompt = buildImagePrompt({
      heading,
      content,
      pictureSubject:
        pictureSubject ||
        `Subject: A beautiful ${cleanOccasion(body?.occasion)} scene for an Akshaya centre. Subject style: premium festive poster art. Details: warm colours, clean composition.`,
      occasion: cleanOccasion(body?.occasion),
      language: (body?.language === "en" ? "en" : "ml") as PosterLanguage,
      size,
      hasReference: Boolean(reference),
    });

    const result = await generatePosterImage(gate.provider, gate.apiKey, prompt, size.aspect, reference);
    if (!result.ok) return result.response;

    return NextResponse.json({
      success: true,
      mimeType: result.mimeType,
      imageData: result.data,
      sizeId: size.id,
    });
  } catch (error) {
    if (isTimeout(error)) return timeoutResponse();
    console.error("AI Poster image API failed", error);
    return NextResponse.json(
      { success: false, message: "Poster undakkan kazhinjilla. Veendum try cheyyu." },
      { status: 500 }
    );
  }
}
