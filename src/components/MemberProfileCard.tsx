"use client";

import { useEffect } from "react";
import {
  Calendar,
  Palette,
  Pencil,
  Shield,
  ShieldOff,
  UserX,
  Volume2,
  X,
} from "lucide-react";
import type { Profile } from "@/types/chat";
import { getCoverGradient, getDisplayName } from "@/lib/utils";
import { getProfileTheme } from "@/lib/profileThemes";
import { Avatar } from "./Avatar";

interface MemberProfileCardProps {
  member: Profile;
  isOnline: boolean;
  isSelf: boolean;
  isViewerAdmin: boolean;
  voiceChannelName?: string | null;
  onClose: () => void;
  onEditOwnProfile?: () => void;
  onAdminRename?: (member: Profile) => void;
  onAdminKick?: (member: Profile) => void;
  onAdminToggleRole?: (member: Profile) => void;
}

function formatMemberSince(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function MemberProfileCard({
  member,
  isOnline,
  isSelf,
  isViewerAdmin,
  voiceChannelName,
  onClose,
  onEditOwnProfile,
  onAdminRename,
  onAdminKick,
  onAdminToggleRole,
}: MemberProfileCardProps) {
  const displayName = getDisplayName(member);
  const isMemberAdmin = member.role === "admin";
  const statusText = member.status?.trim() || "";
  const bioText = member.bio?.trim() || "";
  const accentColor = member.avatar_color || "#0A84FF";
  const theme = getProfileTheme(member.profile_theme);

  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const showActions = isSelf || isViewerAdmin;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-overlay p-3 backdrop-blur-[4px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${displayName} profile`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="nerv-scroll-thin max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-[28px] border bg-panel shadow-panel backdrop-blur-2xl"
        style={{
          borderColor: theme.borderColor,
          backgroundImage: theme.cardTint,
          boxShadow: theme.cardGlow,
        }}
      >
        {/* Full-bleed Cover Picture */}
        <div
          className="relative h-36 w-full overflow-hidden"
          style={{ background: getCoverGradient(accentColor) }}
        >
          {member.banner_url && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={member.banner_url}
              alt={`${displayName} cover`}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-panel/80 via-transparent to-black/20" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile card"
            className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white/90 backdrop-blur-md transition hover:bg-black/70 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pb-5">
          {/* Profile Picture + Presence */}
          <div className="-mt-11 mb-3 flex items-end justify-between gap-2">
            <div className="rounded-full bg-panel p-1 shadow-lg">
              <Avatar
                name={displayName}
                color={accentColor}
                src={member.avatar_url}
                size="lg"
                online={isOnline}
                showStatus
                ringColor="var(--bg-panel)"
              />
            </div>

            <span
              className={`mb-1 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md ${
                isOnline
                  ? "border-online/30 bg-voice-active text-online-soft"
                  : "border-subtle bg-hover text-muted"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isOnline ? "bg-online" : "bg-faint"
                }`}
              />
              {isOnline ? "Online" : "Offline"}
            </span>
          </div>

          {/* Identity */}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="truncate text-xl font-bold tracking-tight text-primary">
                {displayName}
              </h2>
              {isSelf && (
                <span className="text-xs font-normal text-muted">
                  (you)
                </span>
              )}
              {isMemberAdmin && (
                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                  style={theme.badge}
                >
                  <Shield className="h-2.5 w-2.5" />
                  Admin
                </span>
              )}
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                style={theme.badge}
                title={`${theme.name} profile theme`}
              >
                <Palette className="h-2.5 w-2.5" />
                {theme.name}
              </span>
            </div>
            <p className="text-xs text-muted">@{member.username}</p>
          </div>

          {/* Voice Presence */}
          {voiceChannelName && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-online/25 bg-voice-active px-3 py-2 text-xs text-online-soft">
              <Volume2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                In voice:{" "}
                <strong className="font-semibold text-primary">
                  {voiceChannelName}
                </strong>
              </span>
            </div>
          )}

          {/* Bio & Details */}
          <div className="mt-3 space-y-2.5 rounded-2xl border border-subtle bg-elevated/80 p-3.5">
            {statusText && (
              <div>
                <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Status
                </p>
                <p className="text-xs leading-relaxed text-body">
                  {statusText}
                </p>
              </div>
            )}

            <div>
              <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Bio
              </p>
              {bioText ? (
                <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-body">
                  {bioText}
                </p>
              ) : (
                <p className="text-xs italic text-faint">
                  No bio yet.
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 border-t border-subtle pt-2 text-[11px] text-muted">
              <Calendar className="h-3 w-3 shrink-0" />
              <span>Member since {formatMemberSince(member.created_at)}</span>
            </div>
          </div>

          {/* Actions */}
          {showActions && (
            <div className="mt-3 flex flex-col gap-1.5">
              {isSelf && onEditOwnProfile && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditOwnProfile();
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-full bg-accent dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep px-3 py-2.5 text-xs font-semibold text-white transition hover:brightness-110"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Profile
                </button>
              )}

              {isViewerAdmin && onAdminToggleRole && !isSelf && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAdminToggleRole(member);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-full border border-accent/30 bg-active px-3 py-2.5 text-xs font-medium text-accent transition hover:bg-accent/20"
                >
                  {isMemberAdmin ? (
                    <ShieldOff className="h-3.5 w-3.5" />
                  ) : (
                    <Shield className="h-3.5 w-3.5" />
                  )}
                  {isMemberAdmin ? "Remove Admin" : "Make Admin"}
                </button>
              )}

              {isViewerAdmin && onAdminRename && !isSelf && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAdminRename(member);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-full border border-subtle bg-hover px-3 py-2.5 text-xs font-medium text-primary transition hover:bg-hover-strong"
                >
                  <Pencil className="h-3.5 w-3.5 text-accent" />
                  Change Display Name
                </button>
              )}

              {isViewerAdmin && onAdminKick && !isSelf && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAdminKick(member);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-full border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs font-medium text-danger-text transition hover:bg-danger hover:text-white"
                >
                  <UserX className="h-3.5 w-3.5" />
                  Kick / Remove Member
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
