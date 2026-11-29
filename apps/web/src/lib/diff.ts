export interface DiffSegment {
  text: string;
  /** True for characters that are not shared with the other string. */
  changed: boolean;
}

/**
 * Aligns two short strings (handles, addresses) by longest common subsequence and returns,
 * for each, which characters differ. Used to show buyers exactly what a copycat changed.
 */
export function diffChars(a: string, b: string): [DiffSegment[], DiffSegment[]] {
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }

  const keepA = new Array<boolean>(n).fill(false);
  const keepB = new Array<boolean>(m).fill(false);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      keepA[i++] = true;
      keepB[j++] = true;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      i++;
    } else {
      j++;
    }
  }
  return [segments(a, keepA), segments(b, keepB)];
}

/**
 * For addresses: the shared start and end stay plain and the whole middle is marked, which is how
 * address poisoning works (same first and last characters, a different address). EVM addresses are
 * compared case-insensitively, since checksums change letter case without changing the address.
 */
export function diffEnds(a: string, b: string): [DiffSegment[], DiffSegment[]] {
  const evm = /^0x/i.test(a) && /^0x/i.test(b);
  const x = evm ? a.toLowerCase() : a;
  const y = evm ? b.toLowerCase() : b;
  if (x === y) return [[{ text: a, changed: false }], [{ text: b, changed: false }]];
  let head = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) head++;
  let tail = 0;
  while (tail < x.length - head && tail < y.length - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
  const split = (value: string): DiffSegment[] =>
    [
      { text: value.slice(0, head), changed: false },
      { text: value.slice(head, value.length - tail), changed: true },
      { text: value.slice(value.length - tail), changed: false },
    ].filter((s) => s.text.length > 0);
  return [split(a), split(b)];
}

/** How many characters two strings are apart, for "1 character off". */
export function charactersApart(a: string, b: string): number {
  const count = (list: DiffSegment[]) => list.reduce((n, s) => n + (s.changed ? s.text.length : 0), 0);
  const [left, right] = diffChars(a, b);
  return Math.max(count(left), count(right));
}

function segments(value: string, kept: boolean[]): DiffSegment[] {
  const out: DiffSegment[] = [];
  for (let k = 0; k < value.length; k++) {
    const changed = !kept[k];
    const last = out[out.length - 1];
    if (last && last.changed === changed) last.text += value[k];
    else out.push({ text: value[k]!, changed });
  }
  return out;
}
