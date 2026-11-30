import { isHandlePlatform, PLATFORM_INFO, type RegistrySnapshot } from "@truevendor/core";

import type { Example } from "@/components/Checker";

/**
 * A copycat of `handle` that the lookalike engine must catch, and that the platform would accept:
 * Instagram handles can't start or end with a period, so only a separator inside the handle is swapped.
 */
export function copycatOf(handle: string): string {
  const inner = handle.slice(1, -1);
  if (inner.includes(".")) return handle[0] + inner.replace(".", "_") + handle.slice(-1);
  if (inner.includes("_")) return handle[0] + inner.replace("_", ".") + handle.slice(-1);
  if (handle.includes("m")) return handle.replace("m", "rn");
  return `${handle}_official`;
}

/** Same first and last 4 characters, everything between changed: address poisoning. */
export function poisonedCopyOf(address: string): string {
  const body = address.slice(2);
  const middle = body
    .slice(4, -4)
    .split("")
    .map((c) => (15 - Number.parseInt(c, 16)).toString(16))
    .join("");
  return `0x${body.slice(0, 4)}${middle}${body.slice(-4)}`;
}

/** Live examples drawn from the registry, covering each verdict a buyer can see. */
export function examplesFrom(snapshot: RegistrySnapshot): Example[] {
  for (const vendor of snapshot.vendors) {
    if (!vendor.nameCurrent) continue;
    const binding = vendor.bindings.find((b) => b.active && isHandlePlatform(b.platform));
    if (!binding) continue;
    const handle = `@${binding.display}`;
    const copycat = `@${copycatOf(binding.display)}`;
    // The counter's seg reads bare handles on Instagram or TikTok; other platforms go as links.
    const mode = binding.platform === "instagram" || binding.platform === "tiktok" ? binding.platform : undefined;
    const asQuery = (h: string) =>
      mode ? h : (PLATFORM_INFO[binding.platform].profileUrl?.(h.slice(1)).replace(/^https:\/\/(www\.)?/, "") ?? h);
    return [
      { label: handle, q: asQuery(handle), mode },
      { label: copycat, q: asQuery(copycat), mode },
      { label: "Look-alike wallet", q: asQuery(handle), payee: poisonedCopyOf(vendor.address), mode },
      { label: vendor.qieName, q: vendor.qieName },
    ];
  }
  return [];
}
