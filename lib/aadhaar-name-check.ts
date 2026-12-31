/* Aadhaar Name Check — rebuilt 2026-12-31 to work like the reference
   Android app "Aadhaar Operator Helper" (sent by Irfan as adhaar.zip)
   name-check part only, per his direction: exactly two inputs
   (Exact Name as per Aadhaar + Name Customer Wants), the change
   category is auto-detected from the two names, and the result
   responds in the app's SOP-based form, including the app's own
   example line for whichever rule applies.

   Rules are the app's, based on the UIDAI name-update SOP
   (Sep 2026, as carried in the app): guidance only — the final
   decision rests with UIDAI / the verifying officer.
   Note: reorder is a MINOR change here (2026 SOP), reversing this
   tool's earlier rule that reordering needed a Gazette. */

export type NameChangeCategory =
  | "identical"
  | "capitalisation-dot"
  | "spacing"
  | "spelling-phonetic"
  | "initials-expansion"
  | "initials-shortening"
  | "reorder"
  | "surname-addition"
  | "name-part-removal"
  | "middle-name-change"
  | "surname-change"
  | "alias-removal"
  | "first-name-change"
  | "complete-change";

export type NameCheckVerdict =
  | "no-change"
  | "no-document"
  | "minor-poi"
  | "affidavit-poi"
  | "major-gazette";

export interface NameCheckResult {
  aadhaarName: string;
  requestedName: string;
  category: NameChangeCategory;
  categoryLabel: string;
  verdict: NameCheckVerdict;
  verdictLabel: string;
  /** The reference app's rule text for this category, with its example. */
  reason: string;
  documentsToCarry: string[];
  /** Conditional notes (marriage/divorce, data-entry error, …) that
      cannot be detected from the two names alone. */
  notes: string[];
  gazetteNeeded: boolean;
  affidavitNeeded: string | null;
  muhammadExceptionTriggered: boolean;
  similarity: number;
  approvalChance: number;
}

const MUHAMMAD_VARIANTS =
  /^(muhammed|mohammed|mohammad|muhammad|mohamed|mohamad|muhamed|muhamad)$/i;

const collapse = (value: string) => value.trim().replace(/\s+/g, " ");
const normalize = (value: string) => collapse(value).toLowerCase();
const stripDots = (value: string) => value.replace(/\./g, "");
/** Lowercase, dots removed, single spaces — the comparison form. */
const base = (value: string) => collapse(stripDots(normalize(value)));
const tokens = (value: string) => {
  const b = base(value);
  return b ? b.split(" ") : [];
};
const noSpace = (value: string) => base(value).replace(/\s/g, "");
const iyCanonical = (value: string) => value.replace(/[iy]/g, "i");
const isMuhammad = (value: string) => MUHAMMAD_VARIANTS.test(value);
const phoneticKey = (value: string) =>
  value
    .replace(/ph/g, "f")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/bh/g, "b")
    .replace(/sh/g, "s")
    .replace(/ch/g, "c")
    .replace(/v/g, "w")
    .replace(/z/g, "s")
    .replace(/[iy]/g, "i")
    .replace(/oo/g, "u")
    .replace(/ee/g, "i")
    .replace(/(.)\1+/g, "$1");

function levenshtein(a: string, b: string) {
  const dp = Array.from({ length: a.length + 1 }, () =>
    Array(b.length + 1).fill(0)
  );
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
  return dp[a.length][b.length];
}

/** Same name part, allowing the app's phonetic exceptions:
    Muhammad-spelling variants and i/y variation. */
const minorVariant = (a: string, b: string) =>
  a === b ||
  (isMuhammad(a) && isMuhammad(b)) ||
  (a.length === b.length && iyCanonical(a) === iyCanonical(b));

/** A 1–2 letter spelling/phonetic correction of one name part.
    Two edits only count on longer parts (or when the part sounds
    the same), so a genuinely different short name (Ravi → Raju)
    is not waved through as a spelling fix. */
function spellingVariant(a: string, b: string) {
  if (minorVariant(a, b)) return true;
  if (phoneticKey(a) === phoneticKey(b)) return true;
  const distance = levenshtein(a, b);
  if (distance <= 1) return true;
  if (distance === 2 && Math.max(a.length, b.length) >= 6) return true;
  return false;
}

/** Every old part matches a distinct new part as a minor variant —
    the parts are the same, only their order changed. */
function isReorder(oldTokens: string[], newTokens: string[]) {
  if (oldTokens.length !== newTokens.length || oldTokens.length < 2)
    return false;
  // Same order with only spelling variants is not a reorder.
  if (oldTokens.every((token, i) => minorVariant(token, newTokens[i])))
    return false;
  const used = new Array(newTokens.length).fill(false);
  for (const token of oldTokens) {
    const idx = newTokens.findIndex(
      (candidate, i) => !used[i] && minorVariant(token, candidate)
    );
    if (idx === -1) return false;
    used[idx] = true;
  }
  return true;
}

/** Initials alignment: each old part either matches the new part
    (minor variant) or is initials (e.g. "p", "pk") matching the
    first letters of one or more consecutive new parts, with at
    least one real expansion. Run in both directions for
    expansion and shortening. */
function isInitialsChange(from: string[], to: string[]) {
  let expanded = false;
  const walk = (i: number, j: number): boolean => {
    if (i === from.length) return j === to.length;
    if (j >= to.length) return false;
    const token = from[i];
    if (minorVariant(token, to[j]) && walk(i + 1, j + 1)) return true;
    if (/^[a-z]{1,3}$/.test(token) && token.length < to[j].length) {
      // "pk" → "Praveen Kumar": letters match consecutive initials.
      let k = j;
      let ok = true;
      for (const letter of token) {
        if (k >= to.length || to[k][0] !== letter || to[k].length < 2) {
          ok = false;
          break;
        }
        k++;
      }
      if (ok) {
        expanded = true;
        if (walk(i + 1, k)) return true;
        expanded = false;
      }
    }
    return false;
  };
  return walk(0, 0) && expanded;
}

/** All `kept` parts appear in `full` in order (minor variants),
    with at least one extra part in `full`. */
function isSubsequenceWithExtra(kept: string[], full: string[]) {
  if (full.length <= kept.length) return false;
  let j = 0;
  for (const token of kept) {
    let found = false;
    while (j < full.length) {
      if (minorVariant(token, full[j])) {
        found = true;
        j++;
        break;
      }
      j++;
    }
    if (!found) return false;
  }
  return true;
}

const POI_CORRECTED =
  "Proof of Identity (PoI) showing the corrected name — bring the original document, not a photocopy";
const POI_NEW = "Proof of Identity (PoI) showing the new name — bring the original document, not a photocopy";
const AADHAAR_CARD = "Current Aadhaar card";
const DATA_ENTRY_NOTE =
  'If this was an operator data-entry error and the document already carries the correct name: "This looks like a data-entry correction (the document already carries the correct name). Submit the Annexure B affidavit (adult) / C (minor) with the original PoI/PoR. If it is really a change of identity, a Gazette is required instead."';
const MARRIAGE_NOTE =
  "If this is a WOMAN changing her surname after marriage or divorce, submit the Annexure D affidavit + PoI (marriage certificate / divorce decree / PoI with the new name).";

interface CategoryOutcome {
  category: NameChangeCategory;
  categoryLabel: string;
  verdict: NameCheckVerdict;
  verdictLabel: string;
  reason: string;
  documentsToCarry: string[];
  notes: string[];
  affidavitNeeded: string | null;
  approvalChance: number;
}

const minorPoi = (
  rest: Omit<CategoryOutcome, "verdict" | "verdictLabel" | "affidavitNeeded">
): CategoryOutcome => ({
  ...rest,
  verdict: "minor-poi",
  verdictLabel: "Minor change — PoI only",
  affidavitNeeded: null,
});

export function checkAadhaarName(
  rawOld: string,
  rawNew: string
): NameCheckResult {
  const aadhaarName = collapse(rawOld);
  const requestedName = collapse(rawNew);
  if (!aadhaarName || !requestedName)
    throw new Error("Please enter both names.");

  const oldTokens = tokens(aadhaarName);
  const newTokens = tokens(requestedName);
  const muhammadExceptionTriggered =
    oldTokens.length === newTokens.length &&
    oldTokens.some(
      (token, i) =>
        isMuhammad(token) && isMuhammad(newTokens[i]) && token !== newTokens[i]
    );

  let outcome: CategoryOutcome;

  if (normalize(aadhaarName) === normalize(requestedName) &&
      stripDots(normalize(aadhaarName)) === normalize(aadhaarName) &&
      stripDots(normalize(requestedName)) === normalize(requestedName) &&
      aadhaarName === requestedName) {
    outcome = {
      category: "identical",
      categoryLabel: "No change",
      verdict: "no-change",
      verdictLabel: "No change needed",
      reason:
        "The names are identical. No name update is needed.",
      documentsToCarry: ["No document needed — the names already match"],
      notes: [],
      affidavitNeeded: null,
      approvalChance: 100,
    };
  } else if (base(aadhaarName) === base(requestedName)) {
    // Only capitalisation and/or dots differ (spacing unchanged).
    outcome = {
      category: "capitalisation-dot",
      categoryLabel: "Capitalisation / dot fix",
      verdict: "no-document",
      verdictLabel: "No document needed",
      reason:
        'Only capitalisation or a dot differs (e.g. "RaMesh" → "Ramesh"). No document is required under the SOP.',
      documentsToCarry: [
        "No supporting document needed for a capitalisation / dot correction",
        AADHAAR_CARD,
      ],
      notes: [],
      affidavitNeeded: null,
      approvalChance: 98,
    };
  } else if (noSpace(aadhaarName) === noSpace(requestedName)) {
    outcome = minorPoi({
      category: "spacing",
      categoryLabel: "Spacing correction",
      reason:
        "Only spacing between name parts has changed — a minor change. A PoI carrying the corrected name is enough; no affidavit, no Gazette.",
      documentsToCarry: [POI_CORRECTED, AADHAAR_CARD],
      notes: [DATA_ENTRY_NOTE],
      approvalChance: 95,
    });
  } else if (isAliasRemoval(oldTokens, newTokens)) {
    outcome = {
      category: "alias-removal",
      categoryLabel: 'Alias / "urf" removal',
      verdict: "affidavit-poi",
      verdictLabel: "Affidavit + PoI needed",
      reason:
        'An alias / "urf" is being removed. This needs the prescribed affidavit (Annexure E for adults, F for minors) plus a PoI/PoR.',
      documentsToCarry: [
        "Annexure E affidavit (adult) / Annexure F affidavit (minor), on non-judicial stamp paper of minimum ₹10",
        "PoI / PoR showing the name to retain — bring the original document, not a photocopy",
        AADHAAR_CARD,
      ],
      notes: [
        "The name is updated exactly as spelt in the submitted document. Name must be in BLOCK letters, with no titles, ranks or aliases (Dr., Col., Shri, urf).",
      ],
      affidavitNeeded: "Annexure E (adult) / F (minor)",
      approvalChance: 88,
    };
  } else if (isReorder(oldTokens, newTokens)) {
    outcome = minorPoi({
      category: "reorder",
      categoryLabel: "Name parts reordered",
      reason:
        'The name parts are reordered (e.g. "George Thomas" → "Thomas George"). Under the 2026 SOP this is a MINOR change — a PoI with the corrected name is enough. No Gazette.',
      documentsToCarry: [POI_CORRECTED, AADHAAR_CARD],
      notes: [DATA_ENTRY_NOTE],
      approvalChance: 92,
    });
  } else if (isInitialsChange(oldTokens, newTokens)) {
    outcome = minorPoi({
      category: "initials-expansion",
      categoryLabel: "Initials expansion",
      reason:
        'This expands initials (e.g. "P K Yadav" → "Praveen Kumar Yadav") — a minor change. A PoI with the full name is enough. No Gazette.',
      documentsToCarry: [
        "Proof of Identity (PoI) showing the full expanded name — bring the original document, not a photocopy",
        AADHAAR_CARD,
      ],
      notes: [DATA_ENTRY_NOTE],
      approvalChance: 92,
    });
  } else if (isInitialsChange(newTokens, oldTokens)) {
    outcome = minorPoi({
      category: "initials-shortening",
      categoryLabel: "Initials shortening",
      reason:
        'This shortens name parts to initials (e.g. "Praveen Kumar Yadav" → "P K Yadav") — a minor change. A PoI with the shortened name is enough. No Gazette.',
      documentsToCarry: [POI_CORRECTED, AADHAAR_CARD],
      notes: [DATA_ENTRY_NOTE],
      approvalChance: 90,
    });
  } else if (
    oldTokens.length === newTokens.length &&
    oldTokens.every((token, i) => spellingVariant(token, newTokens[i]))
  ) {
    outcome = minorPoi({
      category: "spelling-phonetic",
      categoryLabel: "Minor spelling / phonetic correction",
      reason: muhammadExceptionTriggered
        ? 'This is a minor spelling / phonetic correction (1–2 letters, e.g. "Ram" → "Rama"). A PoI with the corrected name is enough. No Gazette. Mohammed / Muhammad / Muhammed are the same name in different spellings.'
        : 'This is a minor spelling / phonetic correction (1–2 letters, e.g. "Ram" → "Rama"). A PoI with the corrected name is enough. No Gazette.',
      documentsToCarry: [POI_CORRECTED, AADHAAR_CARD],
      notes: [
        DATA_ENTRY_NOTE,
        "The name is updated exactly as spelt in the submitted document, so the PoI spelling must match the requested name letter for letter.",
      ],
      approvalChance: muhammadExceptionTriggered ? 88 : 92,
    });
  } else if (
    // Spacing change combined with a small spelling/phonetic fix.
    oldTokens.length !== newTokens.length &&
    spellingVariant(noSpace(aadhaarName), noSpace(requestedName)) &&
    Math.abs(noSpace(aadhaarName).length - noSpace(requestedName).length) <= 2
  ) {
    outcome = minorPoi({
      category: "spelling-phonetic",
      categoryLabel: "Minor spelling / phonetic correction",
      reason:
        'This is a minor spelling / phonetic correction (1–2 letters, e.g. "Ram" → "Rama"). A PoI with the corrected name is enough. No Gazette.',
      documentsToCarry: [POI_CORRECTED, AADHAAR_CARD],
      notes: [DATA_ENTRY_NOTE],
      approvalChance: 90,
    });
  } else if (
    minorVariant(oldTokens[0] || "", newTokens[0] || "") &&
    isSubsequenceWithExtra(oldTokens, newTokens)
  ) {
    outcome = minorPoi({
      category: "surname-addition",
      categoryLabel: "Surname / name addition",
      reason:
        "A name part / surname is being added while the existing name stays. For any other addition it is a minor change: a PoI showing the new name is enough — no affidavit, no Gazette.",
      documentsToCarry: [POI_NEW, AADHAAR_CARD],
      notes: [MARRIAGE_NOTE],
      approvalChance: 92,
    });
  } else if (
    minorVariant(oldTokens[0] || "", newTokens[0] || "") &&
    isSubsequenceWithExtra(newTokens, oldTokens)
  ) {
    outcome = minorPoi({
      category: "name-part-removal",
      categoryLabel: "Middle / last name removal",
      reason:
        "A middle or last name is being removed while the first name stays — a minor change. A PoI with the corrected name is enough. No Gazette.",
      documentsToCarry: [POI_CORRECTED, AADHAAR_CARD],
      notes: [DATA_ENTRY_NOTE],
      approvalChance: 92,
    });
  } else if (
    // First name stays, only the surname/last part is replaced.
    oldTokens.length >= 2 &&
    oldTokens.length === newTokens.length &&
    minorVariant(oldTokens[0], newTokens[0]) &&
    oldTokens
      .slice(1, -1)
      .every((token, i) => minorVariant(token, newTokens[i + 1]))
  ) {
    outcome = {
      category: "surname-change",
      categoryLabel: "Surname change",
      verdict: "affidavit-poi",
      verdictLabel: "Affidavit + PoI needed",
      reason:
        "The first name stays and only the surname is changing. If this is a WOMAN changing her surname after marriage or divorce, submit the Annexure D affidavit + PoI (marriage certificate / divorce decree / PoI with the new name).",
      documentsToCarry: [
        "Annexure D affidavit (marriage / divorce surname change), on non-judicial stamp paper of minimum ₹10",
        "Marriage Certificate (Central / State Govt) or Divorce Decree issued by family court",
        POI_NEW,
        AADHAAR_CARD,
      ],
      notes: [
        "If the surname change is not due to marriage/divorce, the verifying officer may ask for a Gazette notification instead — confirm before applying.",
      ],
      affidavitNeeded: "Annexure D (marriage / divorce)",
      approvalChance: 85,
    };
  } else if (
    // First name stays; a middle part is replaced but the rest matches.
    oldTokens.length >= 3 &&
    oldTokens.length === newTokens.length &&
    minorVariant(oldTokens[0], newTokens[0]) &&
    minorVariant(oldTokens[oldTokens.length - 1], newTokens[newTokens.length - 1])
  ) {
    outcome = minorPoi({
      category: "middle-name-change",
      categoryLabel: "Middle name change",
      reason:
        "The first name stays and only a middle name part is changing — a minor change. A PoI with the corrected name is enough. No Gazette.",
      documentsToCarry: [POI_CORRECTED, AADHAAR_CARD],
      notes: [DATA_ENTRY_NOTE],
      approvalChance: 85,
    });
  } else {
    const restSimilar =
      oldTokens.length > 1 &&
      oldTokens
        .slice(1)
        .some((token) => newTokens.some((t) => minorVariant(token, t)));
    outcome = {
      category: restSimilar ? "first-name-change" : "complete-change",
      categoryLabel: restSimilar
        ? "Major (complete) name change"
        : "Major (complete) name change",
      verdict: "major-gazette",
      verdictLabel: "Major change — Gazette REQUIRED",
      reason: restSimilar
        ? "The first name is changing substantially — the SOP treats a complete change of identity as a MAJOR change. A Government Gazette notification is mandatory."
        : "The names are substantially different — a complete name change. A Government Gazette notification is mandatory. Complete change of name / identity is a MAJOR change — only a Gazette Notification is accepted.",
      documentsToCarry: [
        "Government Gazette notification (mandatory) — needed for change of first name or full name",
        POI_NEW,
        AADHAAR_CARD,
      ],
      notes: [
        "Address need NOT match Aadhaar (only required for an address update, not a name change).",
        DATA_ENTRY_NOTE,
      ],
      affidavitNeeded: null,
      approvalChance: 0, // filled from similarity below
    };
  }

  const oldFlat = noSpace(aadhaarName);
  const newFlat = noSpace(requestedName);
  const literalSimilarity =
    1 -
    levenshtein(oldFlat, newFlat) /
      Math.max(oldFlat.length, newFlat.length, 1);
  const tokenSetSimilarity = (() => {
    const a = new Set(oldTokens);
    const b = new Set(newTokens);
    const shared = [...a].filter((t) => b.has(t)).length;
    const union = new Set([...a, ...b]).size;
    return union ? shared / union : 1;
  })();
  const similarity = Math.round(
    Math.max(literalSimilarity, tokenSetSimilarity) * 100
  );

  const approvalChance =
    outcome.verdict === "major-gazette"
      ? Math.max(2, Math.min(25, Math.round(similarity * 0.3)))
      : outcome.approvalChance;

  return {
    aadhaarName,
    requestedName,
    category: outcome.category,
    categoryLabel: outcome.categoryLabel,
    verdict: outcome.verdict,
    verdictLabel: outcome.verdictLabel,
    reason: outcome.reason,
    documentsToCarry: outcome.documentsToCarry,
    notes: outcome.notes,
    gazetteNeeded: outcome.verdict === "major-gazette",
    affidavitNeeded: outcome.affidavitNeeded,
    muhammadExceptionTriggered,
    similarity,
    approvalChance,
  };
}

/** Old name carries "urf"/"alias" and the requested name is one of
    the two names around it (the part being retained). */
function isAliasRemoval(oldTokens: string[], newTokens: string[]) {
  const marker = oldTokens.findIndex((t) => t === "urf" || t === "alias");
  if (marker === -1) return false;
  const before = oldTokens.slice(0, marker);
  const after = oldTokens.slice(marker + 1);
  const matches = (side: string[]) =>
    side.length === newTokens.length &&
    side.every((token, i) => spellingVariant(token, newTokens[i]));
  return matches(before) || matches(after);
}
