"use client";

import { useEffect, useState } from "react";
import {
  Check,
  ChevronRight,
  Link2,
  MoreHorizontal,
  Pencil,
  Shield,
  ShieldOff,
  UserX,
  Users,
  Volume2,
  X,
} from "lucide-react";
import type { Profile } from "@/types/chat";
import { getCoverGradient, getDisplayName } from "@/lib/utils";
import { getProfileTheme } from "@/lib/profileThemes";
import { Avatar } from "./Avatar";

interface RoomInfoSheetProps {
  isOpen: boolean;
  onClose: () => void;
  channelName: string | null;
  channelTopic: string | null;
  serverBannerUrl?: string | null;
  onlineMembers: Profile[];
  offlineMembers: Profile[];
  currentUserId: string;
  isAdmin: boolean;
  voiceChannelNameByUserId: Map<string, string>;
  selectedMemberId: string | null;
  onSelectMember: (member: Profile) => void;
  onAdminRename?: (member: Profile) => void;
  onAdminKick?: (member: Profile) => void;
  onAdminToggleRole?: (member: Profile) => void;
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
  serverBannerUrl,
  onlineMembers,
  offlineMembers,
  currentUserId,
  isAdmin,
  voiceChannelNameByUserId,
  selectedMemberId,
  onSelectMember,
  onAdminRename,
  onAdminKick,
  onAdminToggleRole,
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
    const theme = getProfileTheme(member.profile_theme);
    const isThemed = theme.id !== "default";

    return (
      <div
        key={member.id}
        data-room-info-menu={isMenuOpen ? "true" : undefined}
        className={`group relative flex items-center gap-1 rounded-2xl transition ${
          isThemed ? "border" : ""
        } ${
          isSelected
            ? "bg-hover-strong ring-1 ring-accent/35"
            : "hover:bg-hover"
        } ${isOnline ? "" : "opacity-65 hover:opacity-100"}`}
        style={
          isThemed
            ? {
                borderColor: theme.borderColor,
                backgroundImage: theme.cardTint,
              }
            : undefined
        }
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
            ringColor={isThemed ? theme.borderColor : "var(--bg-panel)"}
          />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-[14px] font-semibold text-primary">
                {displayName}
              </span>
              {isSelf && (
                <span className="text-[11px] font-normal text-muted">
                  (you)
                </span>
              )}
              {isMemberAdmin && (
                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                  style={theme.badge}
                >
                  <Shield className="h-2.5 w-2.5" />
                  Admin
                </span>
              )}
              {isThemed && (
                <span
                  title={`${theme.name} profile theme`}
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{
                    backgroundColor: theme.accentColor,
                    boxShadow: `0 0 8px ${theme.accentColor}`,
                  }}
                />
              )}
            </div>
            <p
              className={`mt-0.5 flex items-center gap-1 truncate text-[12px] ${
                voiceChannelName
                  ? "text-online-soft"
                  : bioText
                    ? "text-secondary"
                    : isOnline
                      ? "text-muted"
                      : "text-faint"
              }`}
            >
              {voiceChannelName && (
                <Volume2 className="h-3 w-3 shrink-0" />
              )}
              <span className="truncate">{subtext}</span>
            </p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-faint opacity-0 transition group-hover:opacity-100" />
        </button>

        {isAdmin &&
          (onAdminRename || onAdminKick || onAdminToggleRole) && (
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
              className={`rounded-full p-1 text-muted transition hover:bg-hover-strong hover:text-primary ${
                isMenuOpen
                  ? "bg-hover-strong text-primary opacity-100"
                  : "opacity-0 group-hover:opacity-100 focus:opacity-100"
              }`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {isMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-full z-30 mt-1 w-52 overflow-hidden rounded-xl border border-strong bg-panel p-1 shadow-2xl backdrop-blur-xl"
              >
                {onAdminToggleRole && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      onAdminToggleRole(member);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-primary transition hover:bg-active hover:text-accent"
                  >
                    {isMemberAdmin ? (
                      <ShieldOff className="h-3.5 w-3.5 text-accent" />
                    ) : (
                      <Shield className="h-3.5 w-3.5 text-accent" />
                    )}
                    {isMemberAdmin ? "Remove Admin" : "Make Admin"}
                  </button>
                )}
                {(onAdminToggleRole || onAdminRename) &&
                  (onAdminRename || onAdminKick) && (
                    <div className="my-1 border-t border-subtle" />
                  )}
                {onAdminRename && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      onAdminRename(member);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-primary transition hover:bg-hover-strong"
                  >
                    <Pencil className="h-3.5 w-3.5 text-accent" />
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
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-danger-text transition hover:bg-danger-soft"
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
      className="fixed inset-0 z-50 flex justify-end gap-[10px] bg-overlay p-[10px] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Room info and members"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col overflow-hidden rounded-2xl border border-strong bg-panel shadow-panel backdrop-blur-2xl">
        {/* Room Info Cover */}
        <div
          className="relative h-28 shrink-0 overflow-hidden"
          style={{ background: getCoverGradient("#0A84FF") }}
        >
          {serverBannerUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={serverBannerUrl}
              alt="Server cover banner"
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-panel via-transparent to-black/20" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room info"
            className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white/90 backdrop-blur-md transition hover:bg-black/65 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="absolute bottom-3 left-5 right-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/80">
              Room Info
            </p>
            <h2 className="mt-0.5 truncate text-xl font-bold tracking-tight text-primary">
              #{channelName ?? "rooms"}
            </h2>
          </div>
        </div>

        {/* Room Summary */}
        <div className="shrink-0 px-5 pb-4 pt-1">
          {channelTopic && (
            <p className="text-xs leading-relaxed text-secondary">
              {channelTopic}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-hover px-3 py-1 text-[11px] font-medium text-body">
              <Users className="h-3 w-3 text-secondary" />
              {totalCount} {totalCount === 1 ? "member" : "members"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-voice-active px-3 py-1 text-[11px] font-medium text-online-soft">
              <span className="h-1.5 w-1.5 rounded-full bg-online" />
              {onlineMembers.length} online
            </span>
            {onCopyInvite && (
              <button
                type="button"
                onClick={onCopyInvite}
                className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-subtle bg-hover px-3 py-1 text-[11px] font-medium text-secondary transition hover:bg-hover-strong hover:text-primary"
              >
                {inviteCopied ? (
                  <Check className="h-3 w-3 text-online" />
                ) : (
                  <Link2 className="h-3 w-3" />
                )}
                Invite
              </button>
            )}
          </div>
        </div>

        {/* Online first, then Offline */}
        <div className="nerv-scroll-thin flex-1 overflow-y-auto border-t border-subtle px-3 py-3">
          <section>
            <div className="mb-1.5 flex items-center gap-2 px-2.5">
              <span className="h-1.5 w-1.5 rounded-full bg-online" />
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Online — {onlineMembers.length}
              </h3>
            </div>
            {onlineMembers.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-faint">
                No one online right now.
              </p>
            ) : (
              <div className="space-y-0.5">
                {onlineMembers.map((member) => renderMemberRow(member, true))}
              </div>
            )}
          </section>

          {offlineMembers.length > 0 && (
            <section className="mt-4 border-t border-subtle pt-3">
              <div className="mb-1.5 flex items-center gap-2 px-2.5">
                <span className="h-1.5 w-1.5 rounded-full bg-faint" />
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-faint">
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
