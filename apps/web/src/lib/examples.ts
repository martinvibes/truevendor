import { isHandlePlatform, type RegistrySnapshot } from "@truevendor/core";

import type { Example } from "@/components/Checker";

/** A copycat of `handle` that the lookalike engine must catch. */
export function copycatOf(handle: string): string {
  if (handle.includes(".")) return handle.replace(".", "_");
  if (handle.includes("_")) return handle.replace("_", ".");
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
    return [
      { label: handle, q: handle },
      { label: `@${copycatOf(binding.display)}`, q: `@${copycatOf(binding.display)}` },
      { label: "Look-alike wallet", q: handle, payee: poisonedCopyOf(vendor.address) },
      { label: vendor.qieName, q: vendor.qieName },
    ];
  }
  return [];
}
