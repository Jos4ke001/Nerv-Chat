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
import { getDisplayName } from "@/lib/utils";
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label={`${displayName} profile`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xs overflow-hidden rounded-2xl border border-white/10 bg-[#161618]/95 shadow-2xl backdrop-blur-xl">
        {/* Accent Banner */}
        <div
          className="relative h-20 w-full"
          style={{ backgroundColor: accentColor }}
        >
          <div className="absolute inset-0 bg-gradient-to-t from-[#161618]/65 via-transparent to-black/15" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile card"
            className="absolute right-3 top-3 rounded-full bg-black/45 p-1.5 text-white/90 transition hover:bg-black/70 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="px-4 pb-4">
          {/* Avatar + Status Pill */}
          <div className="-mt-9 mb-3 flex items-end justify-between gap-2">
            <div className="rounded-full bg-[#161618] p-1">
              <Avatar
                name={displayName}
                color={accentColor}
                size="lg"
                online={isOnline}
                showStatus
                ringColor="#161618"
              />
            </div>

            <span
              className={`mb-1 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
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

          {/* Identity Block */}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="truncate text-base font-bold tracking-tight text-[#F5F5F7]">
                {displayName}
              </h2>
              {isSelf && (
                <span className="text-xs font-normal text-[#8E8E93]">
                  (you)
                </span>
              )}
              {isMemberAdmin && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#0A84FF]/35 bg-[#0A84FF]/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#64B5FF]">
                  <Shield className="h-2.5 w-2.5" />
                  ADMIN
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

          {/* Custom Bio / Status */}
          <div className="mt-3 space-y-2.5 rounded-xl border border-white/[0.06] bg-[#0D0D0F]/80 p-3">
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
                About
              </p>
              {bioText ? (
                <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[#E5E5EA]">
                  {bioText}
                </p>
              ) : (
                <p className="text-xs italic text-[#636366]">
                  No custom bio yet.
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
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-[#0A84FF] to-[#0066CC] px-3 py-2 text-xs font-medium text-white transition hover:brightness-110"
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
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.05] px-3 py-2 text-xs font-medium text-[#F5F5F7] transition hover:bg-white/[0.1]"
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
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#FF453A]/30 bg-[#FF453A]/12 px-3 py-2 text-xs font-medium text-[#FF8A82] transition hover:bg-[#FF453A] hover:text-white"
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
