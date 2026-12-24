"use client";

import { Shield, Users, Volume2, X } from "lucide-react";
import type { Profile } from "@/types/chat";
import { getDisplayName } from "@/lib/utils";
import { Avatar } from "./Avatar";

interface MemberListPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onlineMembers: Profile[];
  offlineMembers: Profile[];
  currentUserId: string;
  voiceChannelNameByUserId: Map<string, string>;
  selectedMemberId: string | null;
  onSelectMember: (member: Profile) => void;
}

export function MemberListPanel({
  isOpen,
  onClose,
  onlineMembers,
  offlineMembers,
  currentUserId,
  voiceChannelNameByUserId,
  selectedMemberId,
  onSelectMember,
}: MemberListPanelProps) {
  const totalCount = onlineMembers.length + offlineMembers.length;

  const renderMemberRow = (member: Profile, isOnline: boolean) => {
    const displayName = getDisplayName(member);
    const isSelf = member.id === currentUserId;
    const isMemberAdmin = member.role === "admin";
    const isSelected = selectedMemberId === member.id;
    const voiceChannelName = voiceChannelNameByUserId.get(member.id) ?? null;
    const customSubtext = member.status?.trim() || member.bio?.trim() || "";
    const subtext =
      customSubtext ||
      (voiceChannelName
        ? `In ${voiceChannelName}`
        : isOnline
          ? "Active"
          : `@${member.username}`);

    return (
      <button
        key={member.id}
        type="button"
        onClick={() => onSelectMember(member)}
        aria-label={`View profile for ${displayName}`}
        className={`group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
          isSelected
            ? "bg-white/[0.1] opacity-100 ring-1 ring-[#0A84FF]/40"
            : isOnline
              ? "hover:bg-white/[0.06]"
              : "opacity-60 hover:bg-white/[0.05] hover:opacity-95"
        }`}
      >
        <Avatar
          name={displayName}
          color={member.avatar_color}
          size="sm"
          online={isOnline}
          showStatus
          ringColor="#161618"
        />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1.5">
            <span
              className={`truncate text-[13px] font-medium ${
                isOnline ? "text-[#F5F5F7]" : "text-[#E5E5EA]"
              }`}
            >
              {displayName}
            </span>
            {isSelf && (
              <span className="shrink-0 text-[10px] font-normal text-[#8E8E93]">
                (you)
              </span>
            )}
            {isMemberAdmin && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[#0A84FF]/35 bg-[#0A84FF]/15 px-1 py-px text-[9px] font-bold uppercase tracking-wider text-[#64B5FF]">
                <Shield className="h-2.5 w-2.5" />
                ADMIN
              </span>
            )}
          </div>
          <p
            className={`mt-0.5 flex items-center gap-1 truncate text-[11px] ${
              voiceChannelName
                ? "text-[#30D158]"
                : customSubtext
                  ? "text-[#AEAEB2]"
                  : isOnline
                    ? "text-[#30D158]"
                    : "text-[#8E8E93]"
            }`}
          >
            {voiceChannelName && <Volume2 className="h-3 w-3 shrink-0" />}
            <span className="truncate">{subtext}</span>
          </p>
        </div>
      </button>
    );
  };

  return (
    <>
      {/* Mobile / Tablet Drawer Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Collapsible Right-Hand Drawer / Sidebar */}
      <div
        className={`fixed inset-y-0 right-0 z-40 h-full transition-all duration-200 lg:static lg:z-auto lg:overflow-hidden ${
          isOpen
            ? "w-72 translate-x-0 opacity-100 shadow-2xl lg:shadow-none"
            : "pointer-events-none w-72 translate-x-full opacity-0 lg:w-0 lg:translate-x-0"
        }`}
        aria-hidden={!isOpen}
      >
        <aside className="flex h-full w-72 shrink-0 flex-col border-l border-white/[0.08] bg-[#161618]/90 backdrop-blur-xl">
          {/* Header */}
          <div className="safe-top flex h-14 shrink-0 items-center justify-between border-b border-white/[0.06] px-4">
            <div className="flex min-w-0 items-center gap-2">
              <Users className="h-4 w-4 shrink-0 text-[#0A84FF]" />
              <h2 className="truncate text-sm font-semibold text-[#F5F5F7]">
                Members
              </h2>
              <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-[#AEAEB2]">
                {totalCount}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close member list"
              title="Close member list"
              className="rounded-full p-1.5 text-[#8E8E93] transition hover:bg-white/[0.08] hover:text-[#F5F5F7]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Online / Offline Groups */}
          <div className="nerv-scroll-thin flex-1 space-y-5 overflow-y-auto px-3 py-4">
            {/* Online */}
            <section>
              <div className="mb-1.5 flex items-center gap-1.5 px-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#30D158]" />
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                  Online — {onlineMembers.length}
                </h3>
              </div>
              {onlineMembers.length === 0 ? (
                <p className="px-2 py-2 text-xs text-[#636366]">
                  No one online right now.
                </p>
              ) : (
                <div className="space-y-0.5">
                  {onlineMembers.map((member) => renderMemberRow(member, true))}
                </div>
              )}
            </section>

            {/* Offline */}
            {offlineMembers.length > 0 && (
              <section className="border-t border-white/[0.06] pt-4">
                <div className="mb-1.5 flex items-center gap-1.5 px-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#636366]" />
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#636366]">
                    Offline — {offlineMembers.length}
                  </h3>
                </div>
                <div className="space-y-0.5">
                  {offlineMembers.map((member) =>
                    renderMemberRow(member, false)
                  )}
                </div>
              </section>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
