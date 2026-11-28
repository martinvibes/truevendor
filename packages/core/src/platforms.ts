/**
 * Sales channels a vendor can bind. The numeric index must match the Solidity enum
 * `ITrueVendorRegistry.Platform`.
 */
export const PLATFORMS = ["instagram", "tiktok", "x", "facebook", "telegram", "whatsapp"] as const;
export type Platform = (typeof PLATFORMS)[number];

/** Platforms whose identifier is a username (as opposed to a phone number). */
export type HandlePlatform = Exclude<Platform, "whatsapp">;

export interface PlatformInfo {
  readonly id: Platform;
  readonly label: string;
  /** Solidity enum index. */
  readonly index: number;
  /** Whether the subject is a private commitment rather than a public handle. */
  readonly isPrivate: boolean;
  /** Allowed handle pattern after normalisation (public platforms only). */
  readonly pattern?: RegExp;
  readonly profileUrl?: (handle: string) => string;
}

export const PLATFORM_INFO: Readonly<Record<Platform, PlatformInfo>> = {
  instagram: {
    id: "instagram",
    label: "Instagram",
    index: 0,
    isPrivate: false,
    // 1–30 chars, letters/digits/periods/underscores, no leading/trailing/consecutive periods.
    pattern: /^(?!.*\.\.)(?!\.)(?!.*\.$)[a-z0-9._]{1,30}$/,
    profileUrl: (h) => `https://www.instagram.com/${h}/`,
  },
  tiktok: {
    id: "tiktok",
    label: "TikTok",
    index: 1,
    isPrivate: false,
    pattern: /^(?!.*\.$)[a-z0-9._]{2,24}$/,
    profileUrl: (h) => `https://www.tiktok.com/@${h}`,
  },
  x: {
    id: "x",
    label: "X",
    index: 2,
    isPrivate: false,
    pattern: /^[a-z0-9_]{1,15}$/,
    profileUrl: (h) => `https://x.com/${h}`,
  },
  facebook: {
    id: "facebook",
    label: "Facebook",
    index: 3,
    isPrivate: false,
    pattern: /^[a-z0-9.]{5,32}$/,
    profileUrl: (h) => `https://www.facebook.com/${h}`,
  },
  telegram: {
    id: "telegram",
    label: "Telegram",
    index: 4,
    isPrivate: false,
    pattern: /^[a-z][a-z0-9_]{4,31}$/,
    profileUrl: (h) => `https://t.me/${h}`,
  },
  whatsapp: {
    id: "whatsapp",
    label: "WhatsApp",
    index: 5,
    isPrivate: true,
  },
};

export function platformFromIndex(index: number): Platform {
  const platform = PLATFORMS[index];
  if (!platform) throw new RangeError(`Unknown platform index ${index}`);
  return platform;
}

export function isHandlePlatform(platform: Platform): platform is HandlePlatform {
  return !PLATFORM_INFO[platform].isPrivate;
}

/** Lowercases and strips a leading "@" and surrounding whitespace. */
export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

/** Whether `handle` (already normalised) is valid for `platform`. */
export function isValidHandle(platform: HandlePlatform, handle: string): boolean {
  return PLATFORM_INFO[platform].pattern?.test(handle) ?? false;
}
