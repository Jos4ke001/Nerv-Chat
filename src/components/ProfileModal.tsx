"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Camera, Loader2, LogOut, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/chat";
import {
  ACCEPT_IMAGE_STRING,
  AVATAR_COLORS,
  getCoverGradient,
  getDisplayName,
  getMediaExtension,
  validateProfileImage,
} from "@/lib/utils";
import { Avatar } from "./Avatar";

interface ProfileModalProps {
  profile: Profile;
  email: string;
  onClose: () => void;
  onSave: (updates: {
    display_name: string;
    avatar_color: string;
    bio: string;
    avatar_url: string | null;
    banner_url: string | null;
  }) => Promise<string | null>;
  onSignOut: () => Promise<void>;
}

function uniqueImageName(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function ProfileModal({
  profile,
  email,
  onClose,
  onSave,
  onSignOut,
}: ProfileModalProps) {
  const supabase = useMemo(() => createClient(), []);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState(getDisplayName(profile));
  const [avatarColor, setAvatarColor] = useState(profile.avatar_color);
  const [bio, setBio] = useState(profile.bio?.trim() || "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    profile.avatar_url ?? null
  );
  const [bannerUrl, setBannerUrl] = useState<string | null>(
    profile.banner_url ?? null
  );
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
      if (coverPreview) URL.revokeObjectURL(coverPreview);
    };
  }, [avatarPreview, coverPreview]);

  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, saving]);

  const uploadImage = async (file: File, kind: "avatar" | "cover") => {
    const validation = validateProfileImage(file);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setError(null);
    const previewUrl = URL.createObjectURL(file);
    const setUploading = kind === "avatar" ? setUploadingAvatar : setUploadingCover;
    const setPreview = kind === "avatar" ? setAvatarPreview : setCoverPreview;

    setPreview(previewUrl);
    setUploading(true);

    const ext = getMediaExtension(file);
    const path = `${profile.id}/${kind}/${uniqueImageName()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("chat-media")
      .upload(path, file, {
        contentType: file.type,
        cacheControl: "3600",
        upsert: false,
      });

    setUploading(false);

    if (uploadError) {
      setPreview(null);
      setError(`Upload failed: ${uploadError.message}`);
      return;
    }

    const { data: publicData } = supabase.storage
      .from("chat-media")
      .getPublicUrl(path);

    setPreview(null);
    if (kind === "avatar") {
      setAvatarUrl(publicData.publicUrl);
    } else {
      setBannerUrl(publicData.publicUrl);
    }
  };

  const handleFileChange = (
    e: ChangeEvent<HTMLInputElement>,
    kind: "avatar" | "cover"
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void uploadImage(file, kind);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      setError("Display name cannot be empty.");
      return;
    }
    if (uploadingAvatar || uploadingCover) return;

    setError(null);
    setSaving(true);
    const err = await onSave({
      display_name: trimmed,
      avatar_color: avatarColor,
      bio: bio.trim(),
      avatar_url: avatarUrl,
      banner_url: bannerUrl,
    });
    setSaving(false);

    if (err) {
      setError(err);
    } else {
      onClose();
    }
  };

  const resolvedCover = coverPreview || bannerUrl;
  const resolvedAvatar = avatarPreview || avatarUrl;
  const busy = saving || uploadingAvatar || uploadingCover;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-[3px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Profile settings"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="nerv-scroll-thin max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-[28px] border border-white/[0.12] bg-[#1C1C1E]/95 shadow-2xl backdrop-blur-2xl">
        {/* Cover Picture */}
        <div
          className="relative h-32 w-full overflow-hidden transition-all"
          style={{ background: getCoverGradient(avatarColor) }}
        >
          {resolvedCover && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={resolvedCover}
              alt="Cover preview"
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#1C1C1E]/75 via-transparent to-black/20" />

          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close profile settings"
            className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white/90 backdrop-blur-md transition hover:bg-black/70 hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={uploadingCover}
              onClick={() => coverInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md transition hover:bg-black/75 disabled:opacity-60"
            >
              {uploadingCover ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              {uploadingCover ? "Uploading cover…" : "Change Cover"}
            </button>

            {bannerUrl && !uploadingCover && (
              <button
                type="button"
                onClick={() => setBannerUrl(null)}
                className="rounded-full bg-black/50 px-3 py-1.5 text-[11px] font-medium text-white/90 backdrop-blur-md transition hover:bg-[#FF453A]/80 hover:text-white"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <input
          ref={coverInputRef}
          type="file"
          accept={ACCEPT_IMAGE_STRING}
          onChange={(e) => handleFileChange(e, "cover")}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />
        <input
          ref={avatarInputRef}
          type="file"
          accept={ACCEPT_IMAGE_STRING}
          onChange={(e) => handleFileChange(e, "avatar")}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />

        <div className="px-5">
          {/* Profile Picture */}
          <div className="-mt-9 mb-3 flex items-end justify-between gap-2">
            <div className="relative">
              <div className="rounded-full bg-[#1C1C1E] p-1 shadow-lg">
                <Avatar
                  name={displayName || profile.username}
                  color={avatarColor}
                  src={resolvedAvatar}
                  size="lg"
                  online
                  showStatus
                  ringColor="#1C1C1E"
                />
              </div>
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                title="Change profile picture"
                aria-label="Change profile picture"
                className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#1C1C1E] bg-[#0A84FF] text-white shadow-md transition hover:bg-[#0071E3] disabled:opacity-60"
              >
                {uploadingAvatar ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              disabled={busy}
              className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-[#FF453A]/15 px-3.5 py-1.5 text-xs font-medium text-[#FF8A82] transition hover:bg-[#FF453A] hover:text-white disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log Out
            </button>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            {avatarUrl && !uploadingAvatar && (
              <button
                type="button"
                onClick={() => setAvatarUrl(null)}
                className="text-[11px] font-medium text-[#8E8E93] transition hover:text-[#FF8A82]"
              >
                Remove profile photo
              </button>
            )}
            {uploadingAvatar && (
              <span className="text-[11px] text-[#64B5FF]">
                Uploading profile photo…
              </span>
            )}
          </div>

          <div className="mb-4 rounded-2xl border border-white/[0.06] bg-[#141416]/80 px-3.5 py-2.5">
            <p className="text-base font-bold text-[#F5F5F7]">
              {displayName || profile.username}
            </p>
            <p className="text-xs text-[#8E8E93]">
              @{profile.username} • {email}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 pb-5">
          <div>
            <label
              htmlFor="profile-display-name"
              className="mb-1.5 block text-xs font-medium text-[#AEAEB2]"
            >
              Display Name
            </label>
            <input
              id="profile-display-name"
              type="text"
              maxLength={32}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-white/[0.08] bg-[#141416] px-3.5 py-2.5 text-sm text-[#F5F5F7] outline-none transition focus:border-[#0A84FF]"
            />
          </div>

          <div>
            <label
              htmlFor="profile-bio"
              className="mb-1.5 block text-xs font-medium text-[#AEAEB2]"
            >
              Bio
            </label>
            <textarea
              id="profile-bio"
              rows={3}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell your friends a little about yourself..."
              className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#141416] px-3.5 py-2.5 text-sm text-[#F5F5F7] placeholder-[#636366] outline-none transition focus:border-[#0A84FF]"
            />
            <p className="mt-1 text-right text-[10px] text-[#636366]">
              {bio.length}/240
            </p>
          </div>

          <div>
            <span className="mb-2 block text-xs font-medium text-[#AEAEB2]">
              Avatar Color
            </span>
            <p className="mb-2 text-[11px] text-[#636366]">
              Used as the fallback background when no cover photo is set.
            </p>
            <div className="flex flex-wrap gap-2.5">
              {AVATAR_COLORS.map((color) => {
                const selected = avatarColor === color;
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setAvatarColor(color)}
                    aria-label={`Pick avatar color ${color}`}
                    className={`h-8 w-8 rounded-full transition ${
                      selected
                        ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#1C1C1E]"
                        : "opacity-80 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: color }}
                  />
                );
              })}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#FF453A]/35 bg-[#FF453A]/15 px-3 py-2 text-xs text-[#FF8A82]"
            >
              {error}
            </div>
          )}

          <div className="-mx-5 -mb-5 flex items-center justify-end gap-2 border-t border-white/[0.06] bg-[#161618] px-5 py-3.5">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-full px-4 py-2 text-sm font-medium text-[#AEAEB2] transition hover:text-[#F5F5F7] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-[#0A84FF] to-[#0066CC] px-5 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
