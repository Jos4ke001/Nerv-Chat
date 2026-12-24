"use client";

import { useEffect, useState } from "react";
import {
  Check,
  ChevronRight,
  Link2,
  MoreHorizontal,
  Pencil,
  Shield,
  UserX,
  Users,
  Volume2,
  X,
} from "lucide-react";
import type { Profile } from "@/types/chat";
import { getCoverGradient, getDisplayName } from "@/lib/utils";
import { Avatar } from "./Avatar";

interface RoomInfoSheetProps {
  isOpen: boolean;
  onClose: () => void;
  channelName: string | null;
  channelTopic: string | null;
  onlineMembers: Profile[];
  offlineMembers: Profile[];
  currentUserId: string;
  isAdmin: boolean;
  voiceChannelNameByUserId: Map<string, string>;
  selectedMemberId: string | null;
  onSelectMember: (member: Profile) => void;
  onAdminRename?: (member: Profile) => void;
  onAdminKick?: (member: Profile) => void;
  onCopyInvite?: () => void;
  inviteCopied?: boolean;
  /** Avoid closing the sheet when a profile card above it handles Escape. */
  suppressEscape?: boolean;
}

export function RoomInfoSheet({
  isOpen,
  onClose,
  channelName,
  channelTopic,
  onlineMembers,
  offlineMembers,
  currentUserId,
  isAdmin,
  voiceChannelNameByUserId,
  selectedMemberId,
  onSelectMember,
  onAdminRename,
  onAdminKick,
  onCopyInvite,
  inviteCopied = false,
  suppressEscape = false,
}: RoomInfoSheetProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const totalCount = onlineMembers.length + offlineMembers.length;

  useEffect(() => {
    if (!isOpen) {
      setOpenMenuId(null);
      return;
    }

    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (openMenuId) {
        setOpenMenuId(null);
        return;
      }
      if (!suppressEscape) onClose();
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-room-info-menu]")) return;
      setOpenMenuId(null);
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [isOpen, openMenuId, onClose, suppressEscape]);

  if (!isOpen) return null;

  const renderMemberRow = (member: Profile, isOnline: boolean) => {
    const displayName = getDisplayName(member);
    const isSelf = member.id === currentUserId;
    const isMemberAdmin = member.role === "admin";
    const isSelected = selectedMemberId === member.id;
    const isMenuOpen = openMenuId === member.id;
    const voiceChannelName = voiceChannelNameByUserId.get(member.id) ?? null;
    const bioText = member.bio?.trim() || member.status?.trim() || "";
    const subtext = voiceChannelName
      ? `In ${voiceChannelName}`
      : bioText || (isOnline ? "Active now" : `@${member.username}`);

    return (
      <div
        key={member.id}
        data-room-info-menu={isMenuOpen ? "true" : undefined}
        className={`group relative flex items-center gap-1 rounded-2xl transition ${
          isSelected
            ? "bg-white/[0.1] ring-1 ring-[#0A84FF]/35"
            : "hover:bg-white/[0.06]"
        } ${isOnline ? "" : "opacity-65 hover:opacity-100"}`}
      >
        <button
          type="button"
          onClick={() => {
            setOpenMenuId(null);
            onSelectMember(member);
          }}
          aria-label={`View profile for ${displayName}`}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left"
        >
          <Avatar
            name={displayName}
            color={member.avatar_color}
            src={member.avatar_url}
            size="md"
            online={isOnline}
            showStatus
            ringColor="#1C1C1E"
          />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-[14px] font-semibold text-[#F5F5F7]">
                {displayName}
              </span>
              {isSelf && (
                <span className="text-[11px] font-normal text-[#8E8E93]">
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
            <p
              className={`mt-0.5 flex items-center gap-1 truncate text-[12px] ${
                voiceChannelName
                  ? "text-[#66E383]"
                  : bioText
                    ? "text-[#AEAEB2]"
                    : isOnline
                      ? "text-[#8E8E93]"
                      : "text-[#636366]"
              }`}
            >
              {voiceChannelName && (
                <Volume2 className="h-3 w-3 shrink-0" />
              )}
              <span className="truncate">{subtext}</span>
            </p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#636366] opacity-0 transition group-hover:opacity-100" />
        </button>

        {isAdmin && (onAdminRename || onAdminKick) && (
          <div className="relative shrink-0 pr-1.5" data-room-info-menu="true">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpenMenuId((prev) => (prev === member.id ? null : member.id));
              }}
              aria-label={`Manage ${displayName}`}
              aria-expanded={isMenuOpen}
              title={`Manage ${displayName}`}
              className={`rounded-full p-1 text-[#8E8E93] transition hover:bg-white/[0.1] hover:text-[#F5F5F7] ${
                isMenuOpen
                  ? "bg-white/[0.1] text-[#F5F5F7] opacity-100"
                  : "opacity-0 group-hover:opacity-100 focus:opacity-100"
              }`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {isMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-full z-30 mt-1 w-48 overflow-hidden rounded-xl border border-white/10 bg-[#2C2C2E] p-1 shadow-2xl backdrop-blur-xl"
              >
                {onAdminRename && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      onAdminRename(member);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#F5F5F7] transition hover:bg-white/[0.08]"
                  >
                    <Pencil className="h-3.5 w-3.5 text-[#0A84FF]" />
                    Change Display Name
                  </button>
                )}
                {onAdminKick && !isSelf && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      onAdminKick(member);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#FF8A82] transition hover:bg-[#FF453A]/15"
                  >
                    <UserX className="h-3.5 w-3.5" />
                    Kick / Remove Member
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Room info and members"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-[28px] border border-white/[0.12] bg-[#1C1C1E]/95 shadow-[0_24px_80px_rgba(0,0,0,0.6)] backdrop-blur-2xl">
        {/* Room Info Cover */}
        <div
          className="relative h-28 shrink-0 overflow-hidden"
          style={{ background: getCoverGradient("#0A84FF") }}
        >
          <div className="absolute inset-0 bg-gradient-to-t from-[#1C1C1E] via-transparent to-black/10" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room info"
            className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white/90 backdrop-blur-md transition hover:bg-black/65 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="absolute bottom-3 left-5 right-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/65">
              Room Info
            </p>
            <h2 className="mt-0.5 truncate text-xl font-bold tracking-tight text-[#F5F5F7]">
              #{channelName ?? "rooms"}
            </h2>
          </div>
        </div>

        {/* Room Summary */}
        <div className="shrink-0 px-5 pb-4 pt-1">
          {channelTopic && (
            <p className="text-xs leading-relaxed text-[#AEAEB2]">
              {channelTopic}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1 text-[11px] font-medium text-[#E5E5EA]">
              <Users className="h-3 w-3 text-[#AEAEB2]" />
              {totalCount} {totalCount === 1 ? "member" : "members"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#30D158]/12 px-3 py-1 text-[11px] font-medium text-[#66E383]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#30D158]" />
              {onlineMembers.length} online
            </span>
            {onCopyInvite && (
              <button
                type="button"
                onClick={onCopyInvite}
                className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-[#AEAEB2] transition hover:bg-white/[0.1] hover:text-[#F5F5F7]"
              >
                {inviteCopied ? (
                  <Check className="h-3 w-3 text-[#30D158]" />
                ) : (
                  <Link2 className="h-3 w-3" />
                )}
                Invite
              </button>
            )}
          </div>
        </div>

        {/* Online first, then Offline */}
        <div className="nerv-scroll-thin flex-1 overflow-y-auto border-t border-white/[0.08] px-3 py-3">
          <section>
            <div className="mb-1.5 flex items-center gap-2 px-2.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#30D158]" />
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                Online — {onlineMembers.length}
              </h3>
            </div>
            {onlineMembers.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-[#636366]">
                No one online right now.
              </p>
            ) : (
              <div className="space-y-0.5">
                {onlineMembers.map((member) => renderMemberRow(member, true))}
              </div>
            )}
          </section>

          {offlineMembers.length > 0 && (
            <section className="mt-4 border-t border-white/[0.06] pt-3">
              <div className="mb-1.5 flex items-center gap-2 px-2.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#636366]" />
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#636366]">
                  Offline — {offlineMembers.length}
                </h3>
              </div>
              <div className="space-y-0.5">
                {offlineMembers.map((member) => renderMemberRow(member, false))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
