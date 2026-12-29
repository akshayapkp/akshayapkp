import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const SHA_PATTERN = /^[a-f0-9]{40}$/i;

type CommitNote = {
  sha: string;
  message: string;
  date: string | null;
};

function commitNote(item: any): CommitNote | null {
  const sha = String(item?.sha || "").slice(0, 40);
  const message = String(item?.commit?.message || "Akshaya Pookiparamb update")
    .split("\n")[0]
    .trim()
    .slice(0, 180);
  if (!SHA_PATTERN.test(sha) || !message) return null;
  return {
    sha,
    message,
    date: item?.commit?.committer?.date || item?.commit?.author?.date || null,
  };
}

async function githubJson(url: string) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("GitHub release lookup failed");
  return response.json();
}

export async function GET(request: NextRequest) {
  const deployedSha = process.env.VERCEL_GIT_COMMIT_SHA || "";
  if (!SHA_PATTERN.test(deployedSha)) {
    return NextResponse.json(
      { success: false, reason: "deployment_metadata_unavailable" },
      { status: 503, headers: NO_STORE }
    );
  }

  try {
    const since = request.nextUrl.searchParams.get("since") || "";
    let updates: CommitNote[] = [];

    // Compare the currently deployed commit against the last version this
    // browser explicitly accepted, not against the moving branch head.
    if (SHA_PATTERN.test(since) && since !== deployedSha) {
      const comparison = await githubJson(
        `https://api.github.com/repos/akshayapkp/akshayapkp/compare/${since}...${deployedSha}`
      );
      updates = (Array.isArray(comparison.commits) ? comparison.commits : [])
        .map(commitNote)
        .filter((item: CommitNote | null): item is CommitNote => Boolean(item))
        .slice(-12)
        .reverse();
    } else if (!SHA_PATTERN.test(since)) {
      // First visit (or an older version marker): show the deployed release's
      // own commit message so the initial update notice is not silently skipped.
      const deployedCommit = await githubJson(
        `https://api.github.com/repos/akshayapkp/akshayapkp/commits/${deployedSha}`
      );
      const note = commitNote(deployedCommit);
      if (note) updates = [note];
    }

    const hasUpdate = deployedSha !== since && updates.length > 0;

    return NextResponse.json(
      {
        success: true,
        hasUpdate,
        deployedSha,
        latestSha: deployedSha,
        version: deployedSha.slice(0, 7),
        updates,
      },
      { headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      { success: false, reason: "release_check_failed" },
      { status: 503, headers: NO_STORE }
    );
  }
}
