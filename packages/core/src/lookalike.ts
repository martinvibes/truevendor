/**
 * Impersonation detection: handles that look like a verified seller's handle, and payout
 * addresses that look like a verified seller's address (address poisoning).
 */

/** Visually confusable characters folded to one representative. */
const CONFUSABLES: ReadonlyArray<readonly [RegExp, string]> = [
  [/rn/g, "m"],
  [/vv/g, "w"],
  [/cl/g, "d"],
  [/[0θο]/g, "o"],
  [/[1|!íìïîı]/g, "l"],
  [/i/g, "l"],
  [/[3е]/g, "e"],
  [/[4@а]/g, "a"],
  [/[5$]/g, "s"],
  [/[6]/g, "b"],
  [/[7]/g, "t"],
  [/[8]/g, "b"],
  [/[9]/g, "g"],
  [/[с]/g, "c"],
  [/[р]/g, "p"],
  [/[у]/g, "y"],
  [/[х]/g, "x"],
];

/** Words impersonators bolt onto a real handle ("ada.fashion_official", "real.adafashion"). */
const IMPERSONATION_AFFIXES = [
  "official",
  "officiall",
  "backup",
  "real",
  "the",
  "ng",
  "naija",
  "store",
  "shop",
  "stores",
  "hq",
  "page",
  "new",
  "2",
  "1",
] as const;

/** Lowercases, strips accents and separators, and folds confusable characters. */
function fold(value: string): string {
  let out = value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  out = out.replace(/[._\-\s]/g, "");
  for (const [pattern, replacement] of CONFUSABLES) out = out.replace(pattern, replacement);
  return out;
}

/**
 * A comparison key under which visually confusable handles collide: {@link fold} plus
 * collapsing doubled letters ("adaa" → "ada").
 */
export function skeleton(value: string): string {
  return fold(value).replace(/(.)\1+/g, "$1");
}

/** Optimal-string-alignment Damerau–Levenshtein distance (adjacent swaps cost 1). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  const at = (i: number, j: number) => d[i]![j]!;

  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, at(i - 2, j - 2) + 1);
      }
      d[i]![j] = best;
    }
  }
  return at(a.length, b.length);
}

function stripAffixes(value: string): string {
  let out = value.replace(/[._\-]/g, "");
  let changed = true;
  while (changed) {
    changed = false;
    for (const affix of IMPERSONATION_AFFIXES) {
      if (out.length > affix.length + 2 && out.startsWith(affix)) {
        out = out.slice(affix.length);
        changed = true;
      }
      if (out.length > affix.length + 2 && out.endsWith(affix)) {
        out = out.slice(0, -affix.length);
        changed = true;
      }
    }
  }
  return out;
}

export type LookalikeReason =
  | "homoglyph"
  | "separator"
  | "typo"
  | "affix";

export interface LookalikeMatch<T> {
  candidate: T;
  value: string;
  reason: LookalikeReason;
  /** Lower is closer. */
  distance: number;
}

const REASON_RANK: Readonly<Record<LookalikeReason, number>> = {
  separator: 0,
  homoglyph: 1,
  typo: 2,
  affix: 3,
};

/** Human explanation for a lookalike reason. */
export function describeLookalike(reason: LookalikeReason): string {
  switch (reason) {
    case "separator":
      return "Same letters with a different dot or underscore";
    case "homoglyph":
      return "Swaps in look-alike characters (like 0 for o or rn for m)";
    case "typo":
      return "One or two characters added, removed or swapped";
    case "affix":
      return "Adds a word like “official” or “backup” to the real name";
  }
}

/**
 * Classifies how `query` imitates `target`, or returns `null` if it does not look like it.
 * Identical values are not lookalikes.
 */
export function compareHandles(
  query: string,
  target: string,
): { reason: LookalikeReason; distance: number } | null {
  if (query === target) return null;

  const plainQuery = query.replace(/[._\-]/g, "");
  const plainTarget = target.replace(/[._\-]/g, "");
  if (plainQuery === plainTarget) return { reason: "separator", distance: 0 };
  if (fold(query) === fold(target)) return { reason: "homoglyph", distance: 0 };

  const distance = editDistance(plainQuery, plainTarget);
  const allowed = plainTarget.length <= 5 ? 1 : 2;
  if (distance <= allowed) return { reason: "typo", distance };
  if (skeleton(query) === skeleton(target)) return { reason: "typo", distance };

  const strippedQuery = stripAffixes(query);
  if (strippedQuery.length >= 4 && strippedQuery !== plainQuery) {
    if (strippedQuery === plainTarget || skeleton(strippedQuery) === skeleton(target)) {
      return { reason: "affix", distance: plainQuery.length - strippedQuery.length };
    }
  }
  return null;
}

/** All candidates `query` imitates, closest first. */
export function findLookalikes<T>(
  query: string,
  candidates: readonly T[],
  valueOf: (candidate: T) => string,
): LookalikeMatch<T>[] {
  const matches: LookalikeMatch<T>[] = [];
  for (const candidate of candidates) {
    const value = valueOf(candidate);
    const result = compareHandles(query, value);
    if (result) matches.push({ candidate, value, ...result });
  }
  return matches.sort(
    (a, b) => REASON_RANK[a.reason] - REASON_RANK[b.reason] || a.distance - b.distance,
  );
}

/**
 * Address poisoning: a different address that shares the leading and trailing characters a
 * person actually checks. The fixed chain prefix ("0x", "T", "bc1") is ignored.
 */
export function isPoisonedLookalike(query: string, target: string, visible = 4): boolean {
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  if (q === t) return false;
  const prefix = commonFixedPrefix(q, t);
  const qBody = q.slice(prefix);
  const tBody = t.slice(prefix);
  if (qBody.length < visible * 2 || tBody.length < visible * 2) return false;
  return qBody.slice(0, visible) === tBody.slice(0, visible) && q.slice(-visible) === t.slice(-visible);
}

function commonFixedPrefix(a: string, b: string): number {
  for (const prefix of ["0x", "bc1", "t"]) {
    if (a.startsWith(prefix) && b.startsWith(prefix)) return prefix.length;
  }
  return 0;
}
