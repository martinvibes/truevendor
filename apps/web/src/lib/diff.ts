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
