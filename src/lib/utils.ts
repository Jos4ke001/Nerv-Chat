export const AVATAR_COLORS = [
  "#5865F2", // Blurple
  "#3BA55D", // Emerald
  "#EB459E", // Fuchsia
  "#FAA61A", // Amber
  "#1ABC9C", // Teal
  "#9B59B6", // Amethyst
  "#E67E22", // Sunset
  "#E74C3C", // Coral
] as const;

/** Curated outgoing bubble colors admins can pick per channel. */
export const CHAT_BUBBLE_COLORS = [
  { name: "Classic Blue", value: "#007AFF" },
  { name: "Emerald", value: "#10B981" },
  { name: "Violet", value: "#8B5CF6" },
  { name: "Rose", value: "#F43F5E" },
  { name: "Amber", value: "#F59E0B" },
  { name: "Monochrome", value: "#27272A" },
] as const;

/** Compact iMessage-style tapback emojis. */
export const TAPBACK_EMOJIS = ["❤️", "😂", "👍", "😮", "😢", "🔥"] as const;

/** Pick readable foreground text for a solid bubble background color. */
export function getBubbleTextColor(hex: string): string {
  const raw = (hex || "#007AFF").replace("#", "");
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return "#ffffff";

  // Relative luminance (WCAG) — use dark ink on brighter colors like Amber.
  const linear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return luminance > 0.42 ? "#1c1c1e" : "#ffffff";
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "?";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function slugifyChannelName(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function formatMessageTimestamp(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const time = date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

  if (isSameDay(date, now)) {
    return `Today at ${time}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(date, yesterday)) {
    return `Yesterday at ${time}`;
  }

  return `${date.toLocaleDateString([], {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  })} ${time}`;
}

export function formatCompactTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDateDivider(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  if (isSameDay(date, now)) return "Today";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(date, yesterday)) return "Yesterday";

  return date.toLocaleDateString([], {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function getDisplayName(
  profile: { display_name?: string | null; username?: string | null } | null | undefined
): string {
  if (!profile) return "Friend";
  return profile.display_name?.trim() || profile.username?.trim() || "Friend";
}

export const MAX_MEDIA_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

export const ALLOWED_MEDIA_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "video/mp4",
  "video/webm",
  "video/quicktime",
] as const;

export const ACCEPT_MEDIA_STRING = ALLOWED_MEDIA_TYPES.join(",");

export const ALLOWED_IMAGE_TYPES = ALLOWED_MEDIA_TYPES.filter((type) =>
  type.startsWith("image/")
);

export const ACCEPT_IMAGE_STRING = ALLOWED_IMAGE_TYPES.join(",");

/** Subtle Apple-style cover gradient derived from a member's avatar color. */
export function getCoverGradient(color: string): string {
  const raw = (color || "#0A84FF").replace("#", "");
  const hex =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);

  if ([r, g, b].some((v) => Number.isNaN(v))) {
    return "linear-gradient(135deg, rgba(10,132,255,0.42), rgba(88,101,242,0.14) 60%, rgba(13,13,15,0.7))";
  }

  return `linear-gradient(135deg, rgba(${r}, ${g}, ${b}, 0.45) 0%, rgba(${r}, ${g}, ${b}, 0.16) 55%, rgba(13, 13, 15, 0.72) 100%)`;
}

export function validateProfileImage(
  file: File
): { ok: true } | { ok: false; error: string } {
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return {
      ok: false,
      error: "Choose a JPEG, PNG, GIF, or WebP image.",
    };
  }

  if (file.size > MAX_MEDIA_SIZE_BYTES) {
    return {
      ok: false,
      error: `Image is ${formatFileSize(file.size)}. Maximum allowed size is 50 MB.`,
    };
  }

  return { ok: true };
}

export type MediaAttachmentType = "image" | "video";

const MIME_EXTENSION_MAP: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getMediaExtension(file: File): string {
  const fromMime = MIME_EXTENSION_MAP[file.type];
  if (fromMime) return fromMime;
  const parts = file.name.split(".");
  const ext = parts.length > 1 ? parts.pop()?.toLowerCase() : "";
  return ext && /^[a-z0-9]{2,5}$/.test(ext) ? ext : "bin";
}

export function validateMediaFile(
  file: File
): { ok: true; type: MediaAttachmentType } | { ok: false; error: string } {
  const isAllowed = (ALLOWED_MEDIA_TYPES as readonly string[]).includes(
    file.type
  );
  if (!isAllowed) {
    return {
      ok: false,
      error:
        "Unsupported file type. Only JPEG, PNG, GIF, WebP, MP4, WebM, and MOV files are allowed.",
    };
  }

  if (file.size > MAX_MEDIA_SIZE_BYTES) {
    return {
      ok: false,
      error: `File is ${formatFileSize(file.size)}. Maximum allowed size is 50 MB.`,
    };
  }

  return {
    ok: true,
    type: file.type.startsWith("video/") ? "video" : "image",
  };
}

/** Feed posts accept still images / GIFs only (no videos) and cap uploads at 15 MB. */
export const MAX_FEED_IMAGE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export const FEED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
] as const;

export const FEED_IMAGE_ACCEPT = FEED_IMAGE_MIME_TYPES.join(",");

export function validateFeedImage(
  file: File
): { ok: true } | { ok: false; error: string } {
  if (!(FEED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return {
      ok: false,
      error:
        "Feed posts only accept JPEG, PNG, GIF, or WebP images. Videos aren't allowed in the Feed.",
    };
  }

  if (file.size > MAX_FEED_IMAGE_SIZE_BYTES) {
    return {
      ok: false,
      error: `Image is ${formatFileSize(file.size)}. Feed images must be 15 MB or smaller.`,
    };
  }

  return { ok: true };
}

/**
 * Gravity-style hot ranking used by the Feed's "For You" tab:
 * (likes * 2 + comments * 3 + reposts * 4 + 1) / Math.pow(hoursSincePosted + 2, 1.5)
 */
export function calculateFeedHotScore(
  post: { created_at: string },
  likeCount: number,
  commentCount: number,
  repostCount: number = 0,
  nowMs: number = Date.now()
): number {
  const postedMs = new Date(post.created_at).getTime();
  const hoursSincePosted = Number.isNaN(postedMs)
    ? 0
    : Math.max(0, (nowMs - postedMs) / 3_600_000);
  return (
    (likeCount * 2 + commentCount * 3 + repostCount * 4 + 1) /
    Math.pow(hoursSincePosted + 2, 1.5)
  );
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  const time = date.getTime();
  if (Number.isNaN(time)) return "";

  const diffMs = Math.max(0, Date.now() - time);
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year:
      date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}
