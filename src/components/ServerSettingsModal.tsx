"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Camera, Loader2, MessageCircle, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { ServerSettings } from "@/types/chat";
import {
  ACCEPT_IMAGE_STRING,
  compressImageToWebp,
  getCoverGradient,
  getMediaExtension,
  validateProfileImage,
} from "@/lib/utils";

interface ServerSettingsModalProps {
  settings: ServerSettings;
  adminId: string;
  onClose: () => void;
  onSave: (updates: {
    name: string;
    avatar_url: string | null;
    banner_url: string | null;
  }) => Promise<string | null>;
}

function uniqueImageName(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function ServerSettingsModal({
  settings,
  adminId,
  onClose,
  onSave,
}: ServerSettingsModalProps) {
  const supabase = useMemo(() => createClient(), []);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const avatarPreviewRef = useRef<string | null>(null);
  const bannerPreviewRef = useRef<string | null>(null);

  const [name, setName] = useState(settings.name || "[NERV]");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    settings.avatar_url ?? null
  );
  const [bannerUrl, setBannerUrl] = useState<string | null>(
    settings.banner_url ?? null
  );
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (avatarPreviewRef.current) URL.revokeObjectURL(avatarPreviewRef.current);
      if (bannerPreviewRef.current) URL.revokeObjectURL(bannerPreviewRef.current);
    };
  }, []);

  const busy = saving || uploadingAvatar || uploadingBanner;

  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, busy]);

  const uploadImage = async (file: File, kind: "avatar" | "banner") => {
    const validation = validateProfileImage(file);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setError(null);
    const previewUrl = URL.createObjectURL(file);
    const setUploading = kind === "avatar" ? setUploadingAvatar : setUploadingBanner;
    const setPreview = kind === "avatar" ? setAvatarPreview : setBannerPreview;
    const previewRef = kind === "avatar" ? avatarPreviewRef : bannerPreviewRef;

    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = previewUrl;
    setPreview(previewUrl);
    setUploading(true);

    // Storage RLS requires the first folder segment to be the uploader's auth.uid().
    const uploadFile = await compressImageToWebp(file);
    const ext = getMediaExtension(uploadFile);
    const path = `${adminId}/server/${kind}/${uniqueImageName()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("chat-media")
      .upload(path, uploadFile, {
        contentType: uploadFile.type || file.type,
        cacheControl: "3600",
        upsert: false,
      });

    setUploading(false);
    if (previewRef.current === previewUrl) {
      previewRef.current = null;
    }
    URL.revokeObjectURL(previewUrl);
    setPreview(null);

    if (uploadError) {
      setError(`Upload failed: ${uploadError.message}`);
      return;
    }

    const { data: publicData } = supabase.storage
      .from("chat-media")
      .getPublicUrl(path);

    if (kind === "avatar") {
      setAvatarUrl(publicData.publicUrl);
    } else {
      setBannerUrl(publicData.publicUrl);
    }
  };

  const handleFileChange = (
    e: ChangeEvent<HTMLInputElement>,
    kind: "avatar" | "banner"
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void uploadImage(file, kind);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Server name cannot be empty.");
      return;
    }
    if (busy) return;

    setError(null);
    setSaving(true);
    const err = await onSave({
      name: trimmed,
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

  const resolvedBanner = bannerPreview || bannerUrl;
  const resolvedAvatar = avatarPreview || avatarUrl;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-3 backdrop-blur-[3px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Server settings"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="nerv-scroll-thin max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-[28px] border border-strong bg-panel shadow-panel backdrop-blur-2xl">
        {/* Server Cover Banner */}
        <div
          className="relative h-32 w-full overflow-hidden transition-all"
          style={{ background: getCoverGradient("#0A84FF") }}
        >
          {resolvedBanner && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={resolvedBanner}
              alt="Server cover banner preview"
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-panel/75 via-transparent to-black/20" />

          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close server settings"
            className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white/90 backdrop-blur-md transition hover:bg-overlay hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={uploadingBanner}
              onClick={() => bannerInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md transition hover:bg-black/75 disabled:opacity-60"
            >
              {uploadingBanner ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              {uploadingBanner ? "Uploading banner…" : "Change Banner"}
            </button>

            {bannerUrl && !uploadingBanner && (
              <button
                type="button"
                onClick={() => setBannerUrl(null)}
                className="rounded-full bg-black/50 px-3 py-1.5 text-[11px] font-medium text-white/90 backdrop-blur-md transition hover:bg-danger/80 hover:text-white"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <input
          ref={bannerInputRef}
          type="file"
          accept={ACCEPT_IMAGE_STRING}
          onChange={(e) => handleFileChange(e, "banner")}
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

        {/* Server Icon */}
        <div className="px-5">
          <div className="-mt-9 mb-3 flex items-end justify-between gap-2">
            <div className="relative">
              <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-accent shadow-lg ring-4 ring-panel dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep">
                {resolvedAvatar ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={resolvedAvatar}
                    alt="Server icon preview"
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <MessageCircle className="h-7 w-7 text-white" strokeWidth={2.2} />
                )}
              </div>
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                title="Change server icon"
                aria-label="Change server icon"
                className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full border-2 border-panel bg-accent text-white shadow-md transition hover:bg-accent-deep disabled:opacity-60"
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
              disabled={uploadingAvatar}
              onClick={() => avatarInputRef.current?.click()}
              className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-hover px-3 py-1.5 text-[11px] font-medium text-secondary transition hover:bg-hover-strong hover:text-primary disabled:opacity-50"
            >
              Change Icon
            </button>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            {avatarUrl && !uploadingAvatar && (
              <button
                type="button"
                onClick={() => setAvatarUrl(null)}
                className="text-[11px] font-medium text-muted transition hover:text-danger-text"
              >
                Remove server icon
              </button>
            )}
            {uploadingAvatar && (
              <span className="text-[11px] text-accent-soft">
                Uploading server icon…
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 pb-5">
          <div>
            <label
              htmlFor="server-name"
              className="mb-1.5 block text-xs font-medium text-secondary"
            >
              Server Name
            </label>
            <input
              id="server-name"
              type="text"
              maxLength={32}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="[NERV]"
              className="w-full rounded-xl border border-subtle bg-input px-3.5 py-2.5 text-sm text-primary placeholder-faint outline-none transition focus:border-accent"
            />
            <p className="mt-1 text-[10px] text-faint">
              Shown in the sidebar header for everyone in the server.
            </p>
          </div>

          <p className="text-[10px] leading-relaxed text-faint">
            Icons and banners are uploaded to the chat-media bucket. GIFs up to
            7 MB, or JPEG, PNG, and WebP up to 6 MB.
          </p>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger-text"
            >
              {error}
            </div>
          )}

          <div className="-mx-5 -mb-5 flex items-center justify-end gap-2 border-t border-subtle bg-elevated px-5 py-3.5">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-full px-4 py-2 text-sm font-medium text-secondary transition hover:text-primary disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !name.trim()}
              className="inline-flex items-center gap-2 rounded-full bg-accent dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep px-5 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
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
