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
