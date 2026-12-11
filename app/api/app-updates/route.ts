import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// Public repository release discovery. The deployed SHA is the baseline;
// commits added to the same deployed branch are shown as pending updates.
export async function GET() {
  const deployedSha = process.env.VERCEL_GIT_COMMIT_SHA || "";
  const branch = process.env.VERCEL_GIT_COMMIT_REF || "";

  if (!deployedSha || !branch) {
    return NextResponse.json(
      { success: false, reason: "deployment_metadata_unavailable" },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }

  try {
    const compareUrl = new URL(
      `https://api.github.com/repos/akshayapkp/akshayapkp/compare/${encodeURIComponent(deployedSha)}...${encodeURIComponent(branch)}`
    );
    const response = await fetch(compareUrl, {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return NextResponse.json(
        { success: false, reason: "release_check_unavailable" },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const comparison = await response.json();
    const commits = Array.isArray(comparison.commits) ? comparison.commits : [];
    const updates = commits
      .map((item: any) => ({
        sha: String(item.sha || "").slice(0, 40),
        message: String(item.commit?.message || "Website update")
          .split("\\n")[0]
          .trim()
          .slice(0, 180),
        date: item.commit?.committer?.date || item.commit?.author?.date || null,
      }))
      .filter((item: any) => item.sha && item.message)
      .slice(-12)
      .reverse();

    const latestSha = String(comparison.head_commit?.id || comparison.merge_base_commit?.sha || deployedSha);
    const hasUpdate = comparison.status === "ahead" && latestSha !== deployedSha;

    return NextResponse.json(
      {
        success: true,
        hasUpdate,
        deployedSha,
        latestSha,
        version: latestSha.slice(0, 7),
        updates,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch {
    return NextResponse.json(
      { success: false, reason: "release_check_failed" },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}
