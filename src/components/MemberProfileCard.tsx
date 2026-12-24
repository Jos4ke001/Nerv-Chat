"use client";

import { useEffect } from "react";
import {
  Calendar,
  Pencil,
  Shield,
  UserX,
  Volume2,
  X,
} from "lucide-react";
import type { Profile } from "@/types/chat";
import { getCoverGradient, getDisplayName } from "@/lib/utils";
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
}: MemberProfileCardProps) {
  const displayName = getDisplayName(member);
  const isMemberAdmin = member.role === "admin";
  const statusText = member.status?.trim() || "";
  const bioText = member.bio?.trim() || "";
  const accentColor = member.avatar_color || "#0A84FF";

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
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-3 backdrop-blur-[4px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${displayName} profile`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nerv-scroll-thin max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-[28px] border border-white/[0.12] bg-[#1C1C1E]/95 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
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
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#1C1C1E]/80 via-black/10 to-black/20" />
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
            <div className="rounded-full bg-[#1C1C1E] p-1 shadow-lg">
              <Avatar
                name={displayName}
                color={accentColor}
                src={member.avatar_url}
                size="lg"
                online={isOnline}
                showStatus
                ringColor="#1C1C1E"
              />
            </div>

            <span
              className={`mb-1 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md ${
                isOnline
                  ? "border-[#30D158]/30 bg-[#30D158]/15 text-[#66E383]"
                  : "border-white/[0.08] bg-white/[0.05] text-[#8E8E93]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isOnline ? "bg-[#30D158]" : "bg-[#636366]"
                }`}
              />
              {isOnline ? "Online" : "Offline"}
            </span>
          </div>

          {/* Identity */}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="truncate text-xl font-bold tracking-tight text-[#F5F5F7]">
                {displayName}
              </h2>
              {isSelf && (
                <span className="text-xs font-normal text-[#8E8E93]">
                  (you)
                </span>
              )}
              {isMemberAdmin && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#0A84FF]/25 bg-[#0A84FF]/12 px-2 py-0.5 text-[10px] font-medium text-[#7CC0FF]">
                  <Shield className="h-2.5 w-2.5" />
                  Admin
                </span>
              )}
            </div>
            <p className="text-xs text-[#8E8E93]">@{member.username}</p>
          </div>

          {/* Voice Presence */}
          {voiceChannelName && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#30D158]/25 bg-[#30D158]/10 px-3 py-2 text-xs text-[#66E383]">
              <Volume2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                In voice:{" "}
                <strong className="font-semibold text-[#F5F5F7]">
                  {voiceChannelName}
                </strong>
              </span>
            </div>
          )}

          {/* Bio & Details */}
          <div className="mt-3 space-y-2.5 rounded-2xl border border-white/[0.06] bg-[#141416]/80 p-3.5">
            {statusText && (
              <div>
                <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                  Status
                </p>
                <p className="text-xs leading-relaxed text-[#E5E5EA]">
                  {statusText}
                </p>
              </div>
            )}

            <div>
              <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                Bio
              </p>
              {bioText ? (
                <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[#E5E5EA]">
                  {bioText}
                </p>
              ) : (
                <p className="text-xs italic text-[#636366]">
                  No bio yet.
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 border-t border-white/[0.06] pt-2 text-[11px] text-[#8E8E93]">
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
                  className="flex w-full items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-[#0A84FF] to-[#0066CC] px-3 py-2.5 text-xs font-semibold text-white transition hover:brightness-110"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Profile
                </button>
              )}

              {isViewerAdmin && onAdminRename && !isSelf && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAdminRename(member);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.05] px-3 py-2.5 text-xs font-medium text-[#F5F5F7] transition hover:bg-white/[0.1]"
                >
                  <Pencil className="h-3.5 w-3.5 text-[#0A84FF]" />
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
                  className="flex w-full items-center justify-center gap-1.5 rounded-full border border-[#FF453A]/30 bg-[#FF453A]/12 px-3 py-2.5 text-xs font-medium text-[#FF8A82] transition hover:bg-[#FF453A] hover:text-white"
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
