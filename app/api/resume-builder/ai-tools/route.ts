import { NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";
import { SKILLS_VALIDATION_MESSAGE, normalizeSkills } from "@/lib/resume-ai-text";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function clean(value: unknown, max = 2000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

// AI helpers for the Resume Builder: skills suggestion + cover letter +
// experience polish. Same server-side Gemini pattern as ai-summary; the
// key never reaches the browser. ATS keyword checking is client-side.
export async function POST(request: Request) {
  const session = await getResumeSession();
  if (!session) {
    return NextResponse.json({ success: false, message: "Please sign in to use AI tools." }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => ({}));
    const mode = clean(body?.mode, 40);
    const name = clean(body?.name, 120);
    const title = clean(body?.title, 160);
    const summary = clean(body?.summary, 1500);
    const skills = clean(body?.skills, 900);
    const experience = clean(body?.experience, 3000);
    const jobTitle = clean(body?.jobTitle, 160);
    const company = clean(body?.company, 160);

    let prompt = "";
    if (mode === "suggest-skills") {
      // One-click skills, matching the reference editor: exactly 4 skills
      // from the job title + experience, replacing the skills field.
      // Skills are role suggestions (generic role skills allowed), but the
      // output is English only even for a Malayalam job title (CV rule).
      const roleTitle = title || jobTitle;
      if (!roleTitle && !experience) {
        return NextResponse.json({ success: false, message: SKILLS_VALIDATION_MESSAGE }, { status: 400 });
      }
      prompt = [
        "Suggest exactly 4 resume skills, in English only.",
        "Base them on the job title and experience below; typical skills for that role are fine.",
        "Each skill is a short noun phrase of at most 4 words. No duplicates.",
        "If the job title is in Malayalam or another language, understand it and still answer in English.",
        roleTitle ? "Job title: " + roleTitle : "",
        experience ? "Experience: " + experience : "",
        "Return only the 4 skills as one comma-separated line, with no numbering, bullets or explanation.",
      ].filter(Boolean).join("\n");
    } else if (mode === "cover-letter") {
      if (!name && !title && !summary) {
        return NextResponse.json({ success: false, message: "Add candidate name, job title or summary first." }, { status: 400 });
      }
      prompt = [
        "Write a professional one-page cover letter in English.",
        "Use only the facts supplied below. Never invent employers, years, qualifications or achievements.",
        "Structure: greeting, introduction, relevant strengths, closing with thanks. No placeholders like [Your Name] — use the supplied name; omit lines whose data is missing.",
        jobTitle ? "Applying for: " + jobTitle + "." : "",
        company ? "Company: " + company + "." : "",
        "Candidate name: " + (name || "not supplied"),
        "Current title: " + (title || "not supplied"),
        "Summary: " + (summary || "not supplied"),
        "Skills: " + (skills || "not supplied"),
        "Experience: " + (experience || "not supplied"),
        "Return only the cover letter text.",
      ].filter(Boolean).join("\n");
    } else if (mode === "polish-experience") {
      if (!experience) {
        return NextResponse.json({ success: false, message: "Add experience details first." }, { status: 400 });
      }
      prompt = [
        "Rewrite the following work experience descriptions as clear, professional resume bullet points in English.",
        "Use strong action verbs. Keep every fact truthful: do not invent numbers, employers, tools or achievements.",
        "Return only the bullet points, one per line, each starting with '- '.",
        "Experience text:",
        experience,
      ].join("\n");
    } else {
      return NextResponse.json({ success: false, message: "Unsupported AI tool." }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { success: false, message: "AI is not configured yet. Add GEMINI_API_KEY to Vercel Production Environment Variables, then redeploy." },
        { status: 503 },
      );
    }

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: mode === "suggest-skills"
            ? { maxOutputTokens: 100, temperature: 0.8 }
            : { maxOutputTokens: 1200 },
        }),
        signal: AbortSignal.timeout(30000),
      },
    );
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("Gemini AI tools request failed", { status: response.status });
      const message = response.status === 429
        ? "Gemini API free-tier rate limit or quota reached. Wait for the quota to reset, then try again."
        : "Gemini request failed (HTTP " + response.status + "). Check Vercel function logs.";
      return NextResponse.json({ success: false, message }, { status: 502 });
    }
    const text = (result?.candidates?.[0]?.content?.parts ?? [])
      .map((part: { text?: unknown }) => (typeof part?.text === "string" ? part.text : ""))
      .join("\n")
      .trim();
    if (!text) {
      return NextResponse.json({ success: false, message: "AI did not return text. Please try again." }, { status: 502 });
    }
    if (mode === "suggest-skills") {
      const skills = normalizeSkills(text);
      if (!skills) {
        return NextResponse.json({ success: false, message: "AI did not return enough skills. Please try again." }, { status: 502 });
      }
      const joined = skills.join(", ");
      return NextResponse.json({ success: true, skills: joined, text: joined });
    }
    return NextResponse.json({ success: true, text });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      return NextResponse.json({ success: false, message: "AI took too long to respond. Please try again." }, { status: 504 });
    }
    console.error("AI tools failed:", error);
    return NextResponse.json({ success: false, message: "AI tool failed. Check Vercel function logs." }, { status: 500 });
  }
}
