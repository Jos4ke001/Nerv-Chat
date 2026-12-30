"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type ClipboardEvent,
  type CSSProperties,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Hash,
  Image as ImageIcon,
  Link2,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Newspaper,
  Paintbrush,
  Paperclip,
  Pencil,
  Plus,
  Reply,
  Settings,
  Shield,
  ShieldOff,
  Smile,
  Trash2,
  Users,
  UserX,
  Volume2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getProfileTheme } from "@/lib/profileThemes";
import type {
  Channel,
  ChatMessage,
  FeedPost,
  MessageReaction,
  PresenceMember,
  Profile,
  ServerSettings,
  SharedFeedPostSnapshot,
} from "@/types/chat";
import {
  ACCEPT_IMAGE_STRING,
  ACCEPT_MEDIA_STRING,
  CHAT_BUBBLE_COLORS,
  compressImageToWebp,
  formatCompactTime,
  formatDateDivider,
  formatFileSize,
  formatRelativeTime,
  getBubbleTextColor,
  getDisplayName,
  getMediaExtension,
  isSameDay,
  slugifyChannelName,
  TAPBACK_EMOJIS,
  validateMediaFile,
  validateWallpaperImage,
  type MediaAttachmentType,
} from "@/lib/utils";
import { Avatar } from "./Avatar";
import { CreateChannelModal } from "./CreateChannelModal";
import { FeedView } from "./FeedView";
import { RoomInfoSheet } from "./RoomInfoSheet";
import { MemberProfileCard } from "./MemberProfileCard";
import { ProfileModal } from "./ProfileModal";
import { ServerSettingsModal } from "./ServerSettingsModal";
import { ThemeToggle } from "./ThemeToggle";
import { VoiceRoom } from "./VoiceRoom";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface ChatWorkspaceProps {
  initialProfile: Profile;
  userEmail: string;
  onSignOut: () => Promise<void>;
  onProfileUpdated: (profile: Profile) => void;
}

const GROUP_WINDOW_MS = 5 * 60 * 1000;
const DEFAULT_CHANNEL_POSITION = 10;
const GROUP_POSITION_STEP = 10;

function getChannelPosition(channel: Channel): number {
  const position = channel.position;
  return typeof position === "number" && Number.isFinite(position)
    ? position
    : DEFAULT_CHANNEL_POSITION;
}

function getGroupPosition(list: Channel[]): number {
  if (list.length === 0) return DEFAULT_CHANNEL_POSITION;
  let min = getChannelPosition(list[0]);
  for (let i = 1; i < list.length; i += 1) {
    min = Math.min(min, getChannelPosition(list[i]));
  }
  return min;
}

function groupTextChannels(channels: Channel[]): Array<[string, Channel[]]> {
  const groups = new Map<string, Channel[]>();
  for (const channel of channels) {
    if (channel.type === "voice") continue;
    const category = channel.category || "ROOMS";
    const list = groups.get(category);
    if (list) list.push(channel);
    else groups.set(category, [channel]);
  }

  return Array.from(groups.entries())
    .map(([category, list]): [string, Channel[]] => [
      category,
      [...list].sort(
        (a, b) =>
          getChannelPosition(a) - getChannelPosition(b) ||
          (a.created_at ?? "").localeCompare(b.created_at ?? "") ||
          a.name.localeCompare(b.name)
      ),
    ])
    .sort(
      ([categoryA, listA], [categoryB, listB]) =>
        getGroupPosition(listA) - getGroupPosition(listB) ||
        categoryA.localeCompare(categoryB)
    );
}

function subscribeStandalone(callback: () => void) {
  const mql = window.matchMedia("(display-mode: standalone)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getStandaloneSnapshot(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone ===
      true
  );
}

function getServerStandaloneSnapshot(): boolean {
  return false;
}

function groupReactions(
  reactions: MessageReaction[],
  currentUserId: string
): { emoji: string; count: number; mine: boolean }[] {
  const grouped = new Map<
    string,
    { emoji: string; count: number; mine: boolean }
  >();
  for (const reaction of reactions) {
    const entry = grouped.get(reaction.emoji) ?? {
      emoji: reaction.emoji,
      count: 0,
      mine: false,
    };
    entry.count += 1;
    if (reaction.user_id === currentUserId) entry.mine = true;
    grouped.set(reaction.emoji, entry);
  }
  return Array.from(grouped.values()).sort((a, b) => {
    const ia = (TAPBACK_EMOJIS as readonly string[]).indexOf(a.emoji);
    const ib = (TAPBACK_EMOJIS as readonly string[]).indexOf(b.emoji);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}

function FeedPostPreviewCard({
  snapshot,
  imageUrl,
  profileMap,
  onOpenImage,
}: {
  snapshot: SharedFeedPostSnapshot;
  imageUrl?: string | null;
  profileMap: Map<string, Profile>;
  onOpenImage: (url: string, alt: string) => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const liveAuthor = profileMap.get(snapshot.user_id);
  const authorName = getDisplayName(
    liveAuthor ?? {
      display_name: snapshot.author_name,
      username: snapshot.author_username,
    }
  );
  const authorColor = liveAuthor?.avatar_color || snapshot.author_color || "#0A84FF";
  const authorAvatar = liveAuthor?.avatar_url ?? snapshot.author_avatar_url ?? null;
  const username = liveAuthor?.username ?? snapshot.author_username ?? null;
  const text = (snapshot.content ?? "").trim();
  const showImage = Boolean(imageUrl) && !imageFailed;

  return (
    <div className="w-[min(78vw,340px)] max-w-full overflow-hidden rounded-2xl border border-strong bg-panel text-left text-primary shadow-sm">
      <div className="flex items-center gap-2 border-b border-subtle px-3 py-2">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-active text-accent">
          <Newspaper className="h-3 w-3" />
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
          Shared from Feed
        </span>
      </div>

      <div className="px-3 pb-3 pt-2.5">
        <div className="flex items-center gap-2">
          <Avatar
            name={authorName}
            color={authorColor}
            src={authorAvatar}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-primary">
              {authorName}
            </p>
            <p className="truncate text-[10px] text-muted">
              {username ? `@${username} · ` : ""}
              {formatRelativeTime(snapshot.created_at)}
            </p>
          </div>
        </div>

        {text && (
          <p className="mt-2 line-clamp-4 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-body">
            {text}
          </p>
        )}

        {showImage && imageUrl && (
          <button
            type="button"
            onClick={() =>
              onOpenImage(imageUrl, text || `Photo from ${authorName}`)
            }
            title="Click to view full size"
            className="group/feedimg mt-2.5 block w-full overflow-hidden rounded-xl border border-subtle bg-black/5 focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt={text || `Photo from ${authorName}`}
              loading="lazy"
              onError={() => setImageFailed(true)}
              className="block max-h-64 w-full object-cover transition duration-150 group-hover/feedimg:brightness-95"
            />
          </button>
        )}

        {!text && !showImage && (
          <p className="mt-2 text-xs italic text-muted">
            The original post is no longer available.
          </p>
        )}
      </div>
    </div>
  );
}

export function ChatWorkspace({
  initialProfile,
  userEmail,
  onSignOut,
  onProfileUpdated,
}: ChatWorkspaceProps) {
  const supabase = useMemo(() => createClient(), []);
  const profile = initialProfile;

  const [viewMode, setViewMode] = useState<"chat" | "feed">("chat");
  const [profiles, setProfiles] = useState<Profile[]>([initialProfile]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [activeVoiceChannelId, setActiveVoiceChannelId] = useState<
    string | null
  >(null);
  const [messagesByChannel, setMessagesByChannel] = useState<
    Record<string, ChatMessage[]>
  >({});
  const [reactionsByMessage, setReactionsByMessage] = useState<
    Record<string, MessageReaction[]>
  >({});
  const [unreadChannels, setUnreadChannels] = useState<Set<string>>(new Set());
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(
    () => new Set([initialProfile.id])
  );
  const [voicePresenceByChannel, setVoicePresenceByChannel] = useState<
    Record<string, PresenceMember[]>
  >({});
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});

  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [composerText, setComposerText] = useState("");
  const [pendingAttachment, setPendingAttachment] = useState<{
    file: File;
    previewUrl: string;
    type: MediaAttachmentType;
  } | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    alt: string;
  } | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    tone: "info" | "error";
  } | null>(null);

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);

  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(
    new Set()
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [roomInfoOpen, setRoomInfoOpen] = useState(false);
  const [selectedProfileMember, setSelectedProfileMember] =
    useState<Profile | null>(null);
  const [showCreateChannel, setShowCreateChannel] = useState<{
    category: string;
    type?: "text" | "voice";
  } | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showServerSettings, setShowServerSettings] = useState(false);
  const [savingServerSettings, setSavingServerSettings] = useState(false);
  const [serverSettings, setServerSettings] = useState<ServerSettings>({
    id: 1,
    name: "[NERV]",
    avatar_url: null,
    banner_url: null,
  });

  // Admin: channel management
  const [renamingChannelId, setRenamingChannelId] = useState<string | null>(
    null
  );
  const [renameChannelValue, setRenameChannelValue] = useState("");
  const [savingChannelRename, setSavingChannelRename] = useState(false);
  const [channelToDelete, setChannelToDelete] = useState<Channel | null>(null);
  const [deletingChannel, setDeletingChannel] = useState(false);

  // Admin: category/group management
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [renamingCategoryName, setRenamingCategoryName] = useState<string | null>(
    null
  );
  const [renameCategoryValue, setRenameCategoryValue] = useState("");
  const [savingCategoryRename, setSavingCategoryRename] = useState(false);
  const [categoryToDelete, setCategoryToDelete] = useState<string | null>(null);
  const [deletingCategory, setDeletingCategory] = useState(false);
  const [movingCategory, setMovingCategory] = useState<string | null>(null);

  // Admin: member management
  const [openMemberMenuId, setOpenMemberMenuId] = useState<string | null>(null);
  const [memberToRename, setMemberToRename] = useState<Profile | null>(null);
  const [memberNicknameValue, setMemberNicknameValue] = useState("");
  const [savingMemberRename, setSavingMemberRename] = useState(false);
  const [memberToKick, setMemberToKick] = useState<Profile | null>(null);
  const [kickingMember, setKickingMember] = useState(false);
  const [togglingRoleId, setTogglingRoleId] = useState<string | null>(null);

  // Admin: channel appearance (wallpaper + bubble color)
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingWallpaper, setUploadingWallpaper] = useState(false);
  const [savingChannelAppearance, setSavingChannelAppearance] =
    useState(false);

  // Emoji tapback reactions
  const [openReactionPickerId, setOpenReactionPickerId] = useState<
    string | null
  >(null);
  const [showInstallTip, setShowInstallTip] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [showJumpButton, setShowJumpButton] = useState(false);
  const [screenShareHost, setScreenShareHost] = useState<HTMLDivElement | null>(
    null
  );
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const isStandalone = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneSnapshot,
    getServerStandaloneSnapshot
  );

  const activeChannelIdRef = useRef<string | null>(null);
  const activeVoiceChannelIdRef = useRef<string | null>(null);
  const viewModeRef = useRef<"chat" | "feed">(viewMode);
  const profileRef = useRef<Profile>(profile);
  const globalChannelRef = useRef<RealtimeChannel | null>(null);
  const globalChannelSubscribedRef = useRef(false);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const pendingPreviewUrlRef = useRef<string | null>(null);
  const typingChannelRef = useRef<RealtimeChannel | null>(null);
  const lastTypingBroadcastRef = useRef<number>(0);
  const typingTimeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const isNearBottomRef = useRef(true);

  useEffect(() => {
    activeChannelIdRef.current = activeChannelId;
  }, [activeChannelId]);

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  useEffect(() => {
    activeVoiceChannelIdRef.current = activeVoiceChannelId;
  }, [activeVoiceChannelId]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const showToast = useCallback(
    (message: string, tone: "info" | "error" = "info") => {
      setToast({ message, tone });
      const duration = tone === "error" ? 4200 : 2600;
      window.setTimeout(() => {
        setToast((prev) => (prev?.message === message ? null : prev));
      }, duration);
    },
    []
  );

  // Keep latest preview URL ref for cleanup on unmount
  useEffect(() => {
    pendingPreviewUrlRef.current = pendingAttachment?.previewUrl ?? null;
  }, [pendingAttachment]);

  useEffect(() => {
    return () => {
      if (pendingPreviewUrlRef.current) {
        URL.revokeObjectURL(pendingPreviewUrlRef.current);
      }
    };
  }, []);

  // Close image lightbox on Escape
  useEffect(() => {
    if (!lightboxImage) return;
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setLightboxImage(null);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [lightboxImage]);

  const clearPendingAttachment = useCallback(() => {
    setPendingAttachment((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const stageMediaFile = useCallback(
    (file: File) => {
      const validation = validateMediaFile(file);
      if (!validation.ok) {
        showToast(validation.error, "error");
        return;
      }

      const previewUrl = URL.createObjectURL(file);
      setPendingAttachment((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewUrl);
        return {
          file,
          previewUrl,
          type: validation.type,
        };
      });
      setChatError(null);
      setTimeout(() => composerRef.current?.focus(), 40);
    },
    [showToast]
  );

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) stageMediaFile(file);
    e.target.value = "";
  };

  const handleComposerPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === "file") {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          stageMediaFile(file);
          return;
        }
      }
    }
  };

  const handleDragEnter = (e: DragEvent<HTMLElement>) => {
    if (!activeChannelId) return;
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingOver(true);
  };

  const handleDragOver = (e: DragEvent<HTMLElement>) => {
    if (!activeChannelId) return;
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (e: DragEvent<HTMLElement>) => {
    if (!activeChannelId) return;
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingOver(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    if (!activeChannelId) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);

    const file = e.dataTransfer.files?.[0];
    if (file) {
      stageMediaFile(file);
    }
  };

  // Open the Feed directly when arriving from a copied post link (?post=...#feed)
  useEffect(() => {
    const linkedPostId = new URLSearchParams(window.location.search).get("post");
    if (linkedPostId) setViewMode("feed");
  }, []);

  // PWA install prompt listener
  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () =>
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
  }, []);

  const handleInstallClick = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      if (outcome === "accepted") {
        setInstallPrompt(null);
        showToast("[NERV] installed!");
      }
      return;
    }
    setShowInstallTip(true);
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setInviteCopied(true);
      showToast("Invite link copied — share it with your friends!");
      setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      showToast("Copy the URL from your browser address bar to invite friends.");
    }
  };

  // Profile lookup map
  const profileMap = useMemo(() => {
    const map = new Map<string, Profile>();
    for (const p of profiles) map.set(p.id, p);
    map.set(profile.id, profile);
    return map;
  }, [profiles, profile]);

  // Initial load of channels + profiles
  useEffect(() => {
    let active = true;

    async function loadInitial() {
      setLoadingChannels(true);
      const [channelsRes, profilesRes, serverSettingsRes] = await Promise.all([
        supabase
          .from("channels")
          .select("*")
          .order("position", { ascending: true })
          .order("category", { ascending: true })
          .order("created_at", { ascending: true }),
        supabase
          .from("profiles")
          .select("*")
          .order("username", { ascending: true }),
        supabase
          .from("server_settings")
          .select("id, name, avatar_url, banner_url")
          .eq("id", 1)
          .maybeSingle(),
      ]);

      if (!active) return;

      if (!serverSettingsRes.error && serverSettingsRes.data) {
        setServerSettings({
          id: 1,
          name: serverSettingsRes.data.name || "[NERV]",
          avatar_url: serverSettingsRes.data.avatar_url ?? null,
          banner_url: serverSettingsRes.data.banner_url ?? null,
        });
      }

      if (profilesRes.error) {
        setChatError(
          `Could not load profiles: ${profilesRes.error.message}. Did you run supabase/schema.sql?`
        );
      } else if (profilesRes.data) {
        setProfiles(profilesRes.data as Profile[]);
      }

      if (channelsRes.error) {
        setChatError(
          `Could not load channels: ${channelsRes.error.message}. Did you run supabase/schema.sql?`
        );
      } else if (channelsRes.data) {
        const list = channelsRes.data as Channel[];
        setChannels(list);
        const firstTextChannel = groupTextChannels(list)[0]?.[1][0];
        if (firstTextChannel) {
          setActiveChannelId((prev) => prev ?? firstTextChannel.id);
        }
      }

      setLoadingChannels(false);
    }

    loadInitial();
    return () => {
      active = false;
    };
  }, [supabase]);

  // Scroll helpers
  const scrollToBottom = useCallback((smooth = false) => {
    const el = messagesScrollRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
    isNearBottomRef.current = true;
    setShowJumpButton(false);
  }, []);

  const scrollToMessage = useCallback((messageId: string) => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const target = el.querySelector<HTMLElement>(`[data-message-id="${messageId}"]`);
    if (!target) {
      showToast("Original message isn't loaded in this view yet.");
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessageId(messageId);
    window.setTimeout(() => {
      setHighlightedMessageId((prev) => (prev === messageId ? null : prev));
    }, 1600);
  }, [showToast]);

  const handleScroll = useCallback(() => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom < 120;
    isNearBottomRef.current = near;
    if (near) {
      setShowJumpButton(false);
    }
  }, []);

  // Fetch messages when active channel changes
  useEffect(() => {
    if (!activeChannelId) return;
    let active = true;
    const channelId = activeChannelId;

    async function loadMessages() {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("channel_id", channelId)
        .order("created_at", { ascending: false })
        .limit(100);

      if (!active) return;

      if (error) {
        setChatError(`Failed to load messages: ${error.message}`);
        setLoadingMessages(false);
        return;
      }

      const ordered = ((data ?? []) as ChatMessage[]).reverse();
      const messageIds = ordered.map((m) => m.id);

      const replyToIds = Array.from(
        new Set(
          ordered
            .map((m) => m.reply_to_id)
            .filter((id): id is string => Boolean(id))
        )
      );

      const [{ data: reactionData }, { data: replyData }] = await Promise.all([
        messageIds.length > 0
          ? supabase
              .from("message_reactions")
              .select("*")
              .in("message_id", messageIds)
          : Promise.resolve({ data: [] as unknown[] }),
        replyToIds.length > 0
          ? supabase
              .from("messages")
              .select("id, content, user_id, attachment_type, attachment_url")
              .in("id", replyToIds)
          : Promise.resolve({ data: [] as unknown[] }),
      ]);

      if (!active) return;

      const replyMap = new Map<string, NonNullable<ChatMessage["reply_to"]>>();
      for (const row of (replyData ?? []) as NonNullable<ChatMessage["reply_to"]>[]) {
        replyMap.set(row.id, row);
      }
      const hydrated = ordered.map((m) =>
        m.reply_to_id ? { ...m, reply_to: replyMap.get(m.reply_to_id) ?? null } : m
      );

      if (reactionData) {
        const grouped: Record<string, MessageReaction[]> = {};
        for (const reaction of reactionData as MessageReaction[]) {
          const list = grouped[reaction.message_id] ?? [];
          list.push(reaction);
          grouped[reaction.message_id] = list;
        }
        setReactionsByMessage((prev) => ({ ...prev, ...grouped }));
      }

      setMessagesByChannel((prev) => ({
        ...prev,
        [channelId]: hydrated,
      }));
      setLoadingMessages(false);
      requestAnimationFrame(() => scrollToBottom(false));
    }

    loadMessages();
    return () => {
      active = false;
    };
  }, [activeChannelId, supabase, scrollToBottom]);

  const activeMessages = useMemo(
    () => (activeChannelId ? messagesByChannel[activeChannelId] ?? [] : []),
    [activeChannelId, messagesByChannel]
  );

  // Auto-scroll when switching channels or loading initial messages
  useEffect(() => {
    if (!loadingMessages && activeChannelId) {
      requestAnimationFrame(() => scrollToBottom(false));
    }
  }, [activeChannelId, loadingMessages, scrollToBottom]);

  // Return to the latest message after viewing the Feed if the user was at the bottom
  useEffect(() => {
    if (viewMode !== "chat" || !activeChannelId || !isNearBottomRef.current) {
      return;
    }
    const frame = requestAnimationFrame(() => scrollToBottom(false));
    return () => cancelAnimationFrame(frame);
  }, [viewMode, activeChannelId, scrollToBottom]);

  // Clear reply state when switching channels
  useEffect(() => {
    setReplyingTo(null);
  }, [activeChannelId]);

  // Global Realtime subscription: messages, channels, profiles, and online presence
  useEffect(() => {
    const globalChannel = supabase.channel("hearth:workspace", {
      config: {
        presence: {
          key: profile.id,
        },
      },
    });
    globalChannelRef.current = globalChannel;

    globalChannel
      .on("presence", { event: "sync" }, () => {
        const state = globalChannel.presenceState() as Record<
          string,
          PresenceMember[]
        >;
        const online = new Set<string>(Object.keys(state));
        online.add(profile.id);
        setOnlineUserIds(online);

        const byVoiceChannel: Record<string, PresenceMember[]> = {};
        for (const [key, presences] of Object.entries(state)) {
          const latest = presences[presences.length - 1];
          const voiceChannelId = latest?.voice_channel_id;
          if (!voiceChannelId) continue;

          const uid = latest.user_id || key;
          const list = byVoiceChannel[voiceChannelId] ?? [];
          if (!list.some((m) => m.user_id === uid)) {
            list.push({
              user_id: uid,
              username: latest.username ?? "",
              display_name: latest.display_name ?? "",
              avatar_color: latest.avatar_color ?? "#0A84FF",
              avatar_url: latest.avatar_url ?? null,
              online_at: latest.online_at ?? "",
              voice_channel_id: voiceChannelId,
            });
            byVoiceChannel[voiceChannelId] = list;
          }
        }
        setVoicePresenceByChannel(byVoiceChannel);
      })
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        (payload: { new: Record<string, unknown> }) => {
          const incoming = payload.new as unknown as ChatMessage;
          setMessagesByChannel((prev) => {
            const existing = prev[incoming.channel_id] ?? [];
            if (existing.some((m) => m.id === incoming.id)) return prev;

            // Hydrate reply preview from locally known messages when possible.
            let replyTo = incoming.reply_to ?? null;
            if (!replyTo && incoming.reply_to_id) {
              for (const list of Object.values(prev)) {
                const found = list.find((m) => m.id === incoming.reply_to_id);
                if (found) {
                  replyTo = {
                    id: found.id,
                    content: found.content,
                    user_id: found.user_id,
                    attachment_type: found.attachment_type ?? null,
                    attachment_url: found.attachment_url ?? null,
                  };
                  break;
                }
              }
            }
            const nextIncoming = replyTo ? { ...incoming, reply_to: replyTo } : incoming;

            // Also backfill any existing messages that reference this one as a reply.
            const next: Record<string, ChatMessage[]> = {};
            for (const [cid, list] of Object.entries(prev)) {
              next[cid] = list.map((m) =>
                m.reply_to_id === incoming.id && !m.reply_to
                  ? {
                      ...m,
                      reply_to: {
                        id: incoming.id,
                        content: incoming.content,
                        user_id: incoming.user_id,
                        attachment_type: incoming.attachment_type ?? null,
                        attachment_url: incoming.attachment_url ?? null,
                      },
                    }
                  : m
              );
            }

            return {
              ...next,
              [incoming.channel_id]: [...(next[incoming.channel_id] ?? existing), nextIncoming],
            };
          });

          if (incoming.channel_id === activeChannelIdRef.current) {
            if (
              viewModeRef.current === "chat" &&
              (isNearBottomRef.current || incoming.user_id === profile.id)
            ) {
              requestAnimationFrame(() => scrollToBottom(true));
            } else if (!isNearBottomRef.current) {
              setShowJumpButton(true);
            }
            setTypingUsers((prev) => {
              if (!prev[incoming.user_id]) return prev;
              const next = { ...prev };
              delete next[incoming.user_id];
              return next;
            });
          } else {
            setUnreadChannels((prev) => {
              const next = new Set(prev);
              next.add(incoming.channel_id);
              return next;
            });
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages" },
        (payload: { new: Record<string, unknown> }) => {
          const updated = payload.new as unknown as ChatMessage;
          setMessagesByChannel((prev) => {
            const existing = prev[updated.channel_id];
            if (!existing) return prev;
            return {
              ...prev,
              [updated.channel_id]: existing.map((m) =>
                m.id === updated.id ? { ...m, ...updated } : m
              ),
            };
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "messages" },
        (payload: { old: Record<string, unknown> }) => {
          const deletedId = String(payload.old.id ?? "");
          if (!deletedId) return;
          setMessagesByChannel((prev) => {
            const next: Record<string, ChatMessage[]> = {};
            let changed = false;
            for (const [cid, list] of Object.entries(prev)) {
              const filtered = list.filter((m) => m.id !== deletedId);
              if (filtered.length !== list.length) changed = true;
              next[cid] = filtered;
            }
            return changed ? next : prev;
          });
          setReactionsByMessage((prev) => {
            if (!prev[deletedId]) return prev;
            const next = { ...prev };
            delete next[deletedId];
            return next;
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "message_reactions" },
        (payload: { new: Record<string, unknown> }) => {
          const incoming = payload.new as unknown as MessageReaction;
          setReactionsByMessage((prev) => {
            const existing = prev[incoming.message_id] ?? [];
            if (existing.some((r) => r.id === incoming.id)) return prev;
            return {
              ...prev,
              [incoming.message_id]: [...existing, incoming],
            };
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "message_reactions" },
        (payload: { new: Record<string, unknown> }) => {
          const updated = payload.new as unknown as MessageReaction;
          setReactionsByMessage((prev) => {
            const existing = prev[updated.message_id] ?? [];
            return {
              ...prev,
              [updated.message_id]: existing.map((r) =>
                r.id === updated.id ? updated : r
              ),
            };
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "message_reactions" },
        (payload: { old: Record<string, unknown> }) => {
          const deletedId = String(payload.old.id ?? "");
          const messageId = String(payload.old.message_id ?? "");
          if (!deletedId) return;
          setReactionsByMessage((prev) => {
            if (messageId && prev[messageId]) {
              return {
                ...prev,
                [messageId]: prev[messageId].filter((r) => r.id !== deletedId),
              };
            }
            let changed = false;
            const next: Record<string, MessageReaction[]> = {};
            for (const [mid, list] of Object.entries(prev)) {
              const filtered = list.filter((r) => r.id !== deletedId);
              if (filtered.length !== list.length) changed = true;
              next[mid] = filtered;
            }
            return changed ? next : prev;
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "channels" },
        (payload: { new: Record<string, unknown> }) => {
          const incoming = payload.new as unknown as Channel;
          setChannels((prev) =>
            prev.some((c) => c.id === incoming.id) ? prev : [...prev, incoming]
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "channels" },
        (payload: { new: Record<string, unknown> }) => {
          const updated = payload.new as unknown as Channel;
          setChannels((prev) =>
            prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "channels" },
        (payload: { old: Record<string, unknown> }) => {
          const deletedId = String(payload.old.id ?? "");
          if (!deletedId) return;
          setChannels((prev) => {
            const next = prev.filter((c) => c.id !== deletedId);
            if (activeChannelIdRef.current === deletedId) {
              const nextText = next.find((c) => c.type !== "voice");
              setActiveChannelId(nextText?.id ?? null);
            }
            return next;
          });
          setActiveVoiceChannelId((prev) =>
            prev === deletedId ? null : prev
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "profiles" },
        (payload: { new: Record<string, unknown> }) => {
          const incoming = payload.new as unknown as Profile;
          setProfiles((prev) =>
            prev.some((p) => p.id === incoming.id)
              ? prev.map((p) => (p.id === incoming.id ? incoming : p))
              : [...prev, incoming]
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles" },
        (payload: { new: Record<string, unknown> }) => {
          const updated = payload.new as unknown as Profile;
          setProfiles((prev) =>
            prev.some((p) => p.id === updated.id)
              ? prev.map((p) => (p.id === updated.id ? updated : p))
              : [...prev, updated]
          );
          if (updated.id === profile.id) {
            onProfileUpdated(updated);
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "profiles" },
        (payload: { old: Record<string, unknown> }) => {
          const deletedId = String(payload.old.id ?? "");
          if (!deletedId) return;
          setProfiles((prev) => prev.filter((p) => p.id !== deletedId));
          if (deletedId === profile.id) {
            void onSignOut();
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "server_settings",
          filter: "id=eq.1",
        },
        (payload: { new: Record<string, unknown> }) => {
          const updated = payload.new as Partial<ServerSettings>;
          setServerSettings((prev) => ({
            ...prev,
            ...updated,
            name: updated.name || "[NERV]",
          }));
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "server_settings",
          filter: "id=eq.1",
        },
        (payload: { new: Record<string, unknown> }) => {
          const inserted = payload.new as Partial<ServerSettings>;
          setServerSettings((prev) => ({
            ...prev,
            ...inserted,
            name: inserted.name || "[NERV]",
          }));
        }
      )
      .subscribe(async (status: string) => {
        if (status === "SUBSCRIBED") {
          globalChannelSubscribedRef.current = true;
          const currentProfile = profileRef.current;
          await globalChannel.track({
            user_id: currentProfile.id,
            username: currentProfile.username,
            display_name: getDisplayName(currentProfile),
            avatar_color: currentProfile.avatar_color,
            avatar_url: currentProfile.avatar_url ?? null,
            online_at: new Date().toISOString(),
            voice_channel_id: activeVoiceChannelIdRef.current,
          });
        }
      });

    return () => {
      globalChannelSubscribedRef.current = false;
      globalChannelRef.current = null;
      supabase.removeChannel(globalChannel);
    };
  }, [supabase, profile.id, onProfileUpdated, onSignOut, scrollToBottom]);

  // Sync active voice channel presence whenever the user joins/leaves/updates profile
  useEffect(() => {
    if (!globalChannelSubscribedRef.current || !globalChannelRef.current) return;
    globalChannelRef.current.track({
      user_id: profile.id,
      username: profile.username,
      display_name: getDisplayName(profile),
      avatar_color: profile.avatar_color,
      avatar_url: profile.avatar_url ?? null,
      online_at: new Date().toISOString(),
      voice_channel_id: activeVoiceChannelId,
    });
  }, [activeVoiceChannelId, profile]);

  // Typing indicator broadcast channel scoped to active channel
  useEffect(() => {
    if (!activeChannelId) return;
    const timeouts = typingTimeoutsRef.current;

    const typingChannel = supabase
      .channel(`typing:${activeChannelId}`, {
        config: { broadcast: { self: false } },
      })
      .on(
        "broadcast",
        { event: "typing" },
        ({
          payload,
        }: {
          payload: { userId?: string; name?: string };
        }) => {
          const uid = payload?.userId;
          const name = payload?.name;
          if (!uid || !name || uid === profile.id) return;

          setTypingUsers((prev) => ({ ...prev, [uid]: name }));

          const prevTimer = timeouts.get(uid);
          if (prevTimer) clearTimeout(prevTimer);

          const timer = setTimeout(() => {
            setTypingUsers((prev) => {
              if (!prev[uid]) return prev;
              const next = { ...prev };
              delete next[uid];
              return next;
            });
            timeouts.delete(uid);
          }, 3200);
          timeouts.set(uid, timer);
        }
      )
      .subscribe();

    typingChannelRef.current = typingChannel;

    return () => {
      typingChannelRef.current = null;
      timeouts.forEach((t) => clearTimeout(t));
      timeouts.clear();
      supabase.removeChannel(typingChannel);
    };
  }, [supabase, activeChannelId, profile.id]);

  const broadcastTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingBroadcastRef.current < 1500) return;
    lastTypingBroadcastRef.current = now;
    typingChannelRef.current?.send({
      type: "broadcast",
      event: "typing",
      payload: {
        userId: profile.id,
        name: getDisplayName(profile),
      },
    });
  }, [profile]);

  // Send message (text and/or media attachment)
  const handleSendMessage = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!activeChannelId || sending || uploadingMedia) return;

    const trimmed = composerText.trim();
    const attachment = pendingAttachment;
    if (!trimmed && !attachment) return;

    setSending(true);
    setChatError(null);

    let attachmentUrl: string | null = null;
    let attachmentType: MediaAttachmentType | null = null;
    let uploadedPath: string | null = null;

    if (attachment) {
      setUploadingMedia(true);
      const uploadFile = await compressImageToWebp(attachment.file);
      const ext = getMediaExtension(uploadFile);
      const uniqueId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      uploadedPath = `${profile.id}/${activeChannelId}/${uniqueId}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("chat-media")
        .upload(uploadedPath, uploadFile, {
          contentType: uploadFile.type || attachment.file.type,
          cacheControl: "3600",
          upsert: false,
        });

      setUploadingMedia(false);

      if (uploadError) {
        setSending(false);
        showToast(`Upload failed: ${uploadError.message}`, "error");
        return;
      }

      const { data: publicData } = supabase.storage
        .from("chat-media")
        .getPublicUrl(uploadedPath);
      attachmentUrl = publicData.publicUrl;
      attachmentType = attachment.type;
    }

    setComposerText("");
    if (composerRef.current) {
      composerRef.current.style.height = "auto";
    }

    const insertPayload: Record<string, unknown> = {
      channel_id: activeChannelId,
      user_id: profile.id,
      content: trimmed,
    };
    if (attachmentUrl && attachmentType) {
      insertPayload.attachment_url = attachmentUrl;
      insertPayload.attachment_type = attachmentType;
    }
    if (replyingTo) {
      insertPayload.reply_to_id = replyingTo.id;
    }

    const { data, error } = await supabase
      .from("messages")
      .insert(insertPayload)
      .select()
      .single();

    setSending(false);

    if (error) {
      setComposerText(trimmed);
      if (uploadedPath) {
        await supabase.storage.from("chat-media").remove([uploadedPath]);
      }
      setChatError(`Could not send message: ${error.message}`);
      showToast(`Could not send message: ${error.message}`, "error");
      return;
    }

    if (attachment) {
      clearPendingAttachment();
    }

    if (data) {
      const insertedRaw = data as ChatMessage;
      const inserted: ChatMessage =
        insertedRaw.reply_to_id && replyingTo && replyingTo.id === insertedRaw.reply_to_id
          ? {
              ...insertedRaw,
              reply_to: {
                id: replyingTo.id,
                content: replyingTo.content,
                user_id: replyingTo.user_id,
                attachment_type: replyingTo.attachment_type ?? null,
                attachment_url: replyingTo.attachment_url ?? null,
              },
            }
          : insertedRaw;

      setMessagesByChannel((prev) => {
        const list = prev[activeChannelId] ?? [];
        if (list.some((m) => m.id === inserted.id)) return prev;
        return {
          ...prev,
          [activeChannelId]: [...list, inserted],
        };
      });
      requestAnimationFrame(() => scrollToBottom(true));
    }

    setReplyingTo(null);
  };

  // Share a Feed post into a chat channel as an embedded preview card.
  // Reuses the post's existing attachment_url — nothing is uploaded or copied.
  const handleShareFeedPostToChannel = async (
    channelId: string,
    post: FeedPost
  ): Promise<string | null> => {
    const channel = channels.find(
      (candidate) => candidate.id === channelId && candidate.type !== "voice"
    );
    if (!channel) return "That chat channel is no longer available.";

    const rootId = post.repost_of_id ?? post.id;
    const author = profileMap.get(post.user_id);
    const snapshot: SharedFeedPostSnapshot = {
      id: rootId,
      user_id: post.user_id,
      content: post.content,
      created_at: post.created_at,
      author_name: author ? getDisplayName(author) : null,
      author_username: author?.username ?? null,
      author_color: author?.avatar_color ?? null,
      author_avatar_url: author?.avatar_url ?? null,
    };

    const { data, error } = await supabase
      .from("messages")
      .insert({
        channel_id: channelId,
        user_id: profile.id,
        content: "",
        attachment_url: post.image_url ?? null,
        attachment_type: "feed_post",
        feed_post_id: rootId,
        feed_post_snapshot: snapshot,
      })
      .select()
      .single();

    if (error) return error.message;

    if (data) {
      const inserted = data as ChatMessage;
      setMessagesByChannel((prev) => {
        const list = prev[channelId] ?? [];
        if (list.some((m) => m.id === inserted.id)) return prev;
        return {
          ...prev,
          [channelId]: [...list, inserted],
        };
      });
    }

    return null;
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    } else if (e.key === "Escape" && replyingTo) {
      e.preventDefault();
      setReplyingTo(null);
    }
  };

  // Edit message
  const handleSaveEdit = async (messageId: string) => {
    const trimmed = editingContent.trim();
    if (!trimmed) {
      setEditingMessageId(null);
      return;
    }

    const { error } = await supabase
      .from("messages")
      .update({
        content: trimmed,
        updated_at: new Date().toISOString(),
      })
      .eq("id", messageId);

    if (error) {
      setChatError(`Could not edit message: ${error.message}`);
      return;
    }

    if (activeChannelId) {
      setMessagesByChannel((prev) => ({
        ...prev,
        [activeChannelId]: (prev[activeChannelId] ?? []).map((m) =>
          m.id === messageId
            ? { ...m, content: trimmed, updated_at: new Date().toISOString() }
            : m
        ),
      }));
    }
    setEditingMessageId(null);
  };

  // Delete message
  const handleDeleteMessage = async (messageId: string) => {
    const { error } = await supabase
      .from("messages")
      .delete()
      .eq("id", messageId);

    if (error) {
      setChatError(`Could not delete message: ${error.message}`);
      return;
    }

    if (activeChannelId) {
      setMessagesByChannel((prev) => ({
        ...prev,
        [activeChannelId]: (prev[activeChannelId] ?? []).filter(
          (m) => m.id !== messageId
        ),
      }));
    }
    setReactionsByMessage((prev) => {
      if (!prev[messageId]) return prev;
      const next = { ...prev };
      delete next[messageId];
      return next;
    });
    setConfirmDeleteId(null);
  };

  // Create channel
  const handleCreateChannel = async (input: {
    name: string;
    topic: string;
    category: string;
    type: "text" | "voice";
  }): Promise<string | null> => {
    const categoryChannels = channels.filter(
      (c) => c.type !== "voice" && (c.category || "ROOMS") === input.category
    );
    const groupPosition =
      input.type === "voice"
        ? DEFAULT_CHANNEL_POSITION
        : categoryChannels.length > 0
          ? getGroupPosition(categoryChannels)
          : DEFAULT_CHANNEL_POSITION;

    const { data, error } = await supabase
      .from("channels")
      .insert({
        name: input.name,
        topic: input.topic || null,
        category: input.category,
        position: groupPosition,
        type: input.type,
        created_by: profile.id,
      })
      .select()
      .single();

    if (error) {
      return error.code === "23505"
        ? `Room #${input.name} already exists.`
        : error.message;
    }

    if (data) {
      const created = data as Channel;
      setChannels((prev) =>
        prev.some((c) => c.id === created.id) ? prev : [...prev, created]
      );
      if (created.type !== "voice") {
        setActiveChannelId(created.id);
        setViewMode("chat");
      }
      setMobileSidebarOpen(false);
      showToast(
        created.type === "voice"
          ? `Created ${created.name} (voice)`
          : `Created #${created.name}`
      );
    }

    return null;
  };

  // Update profile
  const handleSaveProfile = async (updates: {
    display_name: string;
    avatar_color: string;
    bio: string;
    profile_theme: string;
    avatar_url: string | null;
    banner_url: string | null;
  }): Promise<string | null> => {
    const { data, error } = await supabase
      .from("profiles")
      .update({
        display_name: updates.display_name,
        avatar_color: updates.avatar_color,
        bio: updates.bio || null,
        profile_theme: updates.profile_theme,
        avatar_url: updates.avatar_url,
        banner_url: updates.banner_url,
      })
      .eq("id", profile.id)
      .select()
      .single();

    if (error) return error.message;

    if (data) {
      const updated = data as Profile;
      onProfileUpdated(updated);
      setProfiles((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      showToast("Profile updated");
    }

    return null;
  };

  // Admin: update server name, icon, and cover banner
  const removeServerMediaObject = (url: string | null | undefined) => {
    if (!url) return;
    const marker = "/object/public/chat-media/";
    const index = url.indexOf(marker);
    if (index === -1) return;
    const rawPath = url.slice(index + marker.length).split("?")[0];
    let path = rawPath;
    try {
      path = decodeURIComponent(rawPath);
    } catch {
      // Keep rawPath if URI decoding fails
    }
    if (path && path.startsWith(`${profile.id}/server/`)) {
      void supabase.storage.from("chat-media").remove([path]);
    }
  };

  const handleSaveServerSettings = async (updates: {
    name: string;
    avatar_url: string | null;
    banner_url: string | null;
  }): Promise<string | null> => {
    const trimmed = updates.name.trim();
    if (!trimmed) return "Server name cannot be empty.";
    if (savingServerSettings) return null;

    setSavingServerSettings(true);
    const { data, error } = await supabase
      .from("server_settings")
      .upsert(
        {
          id: 1,
          name: trimmed,
          avatar_url: updates.avatar_url,
          banner_url: updates.banner_url,
        },
        { onConflict: "id" }
      )
      .select("id, name, avatar_url, banner_url")
      .single();
    setSavingServerSettings(false);

    if (error) return error.message;

    if (data) {
      const saved = data as ServerSettings;
      if (serverSettings.avatar_url !== saved.avatar_url) {
        removeServerMediaObject(serverSettings.avatar_url);
      }
      if (serverSettings.banner_url !== saved.banner_url) {
        removeServerMediaObject(serverSettings.banner_url);
      }
      setServerSettings(saved);
      showToast("Server settings updated");
    }

    return null;
  };

  // Close member menu on outside click or Escape
  useEffect(() => {
    if (!openMemberMenuId) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-member-menu]")) return;
      setOpenMemberMenuId(null);
    };
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setOpenMemberMenuId(null);
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMemberMenuId]);

  const isAdmin = profile.role === "admin";
  const serverName = serverSettings.name.trim() || "[NERV]";

  // Admin: Rename channel
  const handleSaveChannelRename = async (channel: Channel) => {
    if (savingChannelRename) return;
    const slug = slugifyChannelName(renameChannelValue);
    if (!slug) {
      setRenamingChannelId(null);
      return;
    }
    if (slug === channel.name) {
      setRenamingChannelId(null);
      return;
    }

    setSavingChannelRename(true);
    const { data, error } = await supabase
      .from("channels")
      .update({ name: slug })
      .eq("id", channel.id)
      .select()
      .single();
    setSavingChannelRename(false);

    if (error) {
      setChatError(
        error.code === "23505"
          ? `Room #${slug} already exists.`
          : `Could not rename room: ${error.message}`
      );
      return;
    }

    if (data) {
      const updated = data as Channel;
      setChannels((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c))
      );
      showToast(
        updated.type === "voice"
          ? `Renamed voice room to ${updated.name}`
          : `Renamed room to #${updated.name}`
      );
    }
    setRenamingChannelId(null);
  };

  // Admin: Delete channel
  const handleConfirmDeleteChannel = async () => {
    if (!channelToDelete || deletingChannel) return;
    setDeletingChannel(true);
    const target = channelToDelete;
    const { error } = await supabase
      .from("channels")
      .delete()
      .eq("id", target.id);
    setDeletingChannel(false);

    if (error) {
      setChatError(`Could not delete room: ${error.message}`);
      setChannelToDelete(null);
      return;
    }

    setChannels((prev) => {
      const next = prev.filter((c) => c.id !== target.id);
      if (activeChannelIdRef.current === target.id) {
        const nextText = next.find((c) => c.type !== "voice");
        setActiveChannelId(nextText?.id ?? null);
      }
      return next;
    });
    if (activeVoiceChannelIdRef.current === target.id) {
      setActiveVoiceChannelId(null);
    }
    setChannelToDelete(null);
    showToast(
      target.type === "voice"
        ? `Deleted ${target.name}`
        : `Deleted #${target.name}`
    );
  };

  // Admin: Create a new group/category (then add a channel to it)
  const handleCreateGroup = (e: FormEvent) => {
    e.preventDefault();
    const name = newGroupName.trim().toUpperCase();
    if (!name) return;
    setShowCreateGroup(false);
    setNewGroupName("");
    setShowCreateChannel({ category: name, type: "text" });
  };

  // Admin: Rename a category/group across all its channels
  const handleSaveCategoryRename = async (oldName: string) => {
    if (savingCategoryRename) return;
    const nextName = renameCategoryValue.trim().toUpperCase();
    if (!nextName || nextName === oldName) {
      setRenamingCategoryName(null);
      return;
    }

    // Prevent collision with an existing category name (case-insensitive)
    const collision = categoryNames.some(
      (c) => c.toUpperCase() === nextName && c !== oldName
    );
    if (collision) {
      setChatError(`Group "${nextName}" already exists.`);
      return;
    }

    setSavingCategoryRename(true);
    const { data, error } = await supabase
      .from("channels")
      .update({ category: nextName })
      .eq("category", oldName)
      .select();

    setSavingCategoryRename(false);

    if (error) {
      setChatError(`Could not rename group: ${error.message}`);
      return;
    }

    const updatedRows = (data ?? []) as Channel[];
    const updatedById = new Map(updatedRows.map((c) => [c.id, c]));
    setChannels((prev) =>
      prev.map((c) => {
        const updated = updatedById.get(c.id);
        if (updated) return { ...c, ...updated };
        if (c.category === oldName) return { ...c, category: nextName };
        return c;
      })
    );

    setCollapsedCategories((prev) => {
      if (!prev.has(oldName)) return prev;
      const next = new Set(prev);
      next.delete(oldName);
      next.add(nextName);
      return next;
    });

    setRenamingCategoryName(null);
    showToast(`Renamed group to ${nextName}`);
  };

  // Admin: Delete a category/group (reassign its channels to HANGOUT)
  const handleConfirmDeleteCategory = async () => {
    if (!categoryToDelete || deletingCategory) return;
    const target = categoryToDelete;

    const channelsInGroup = channels.filter(
      (c) => c.type !== "voice" && (c.category || "ROOMS") === target
    );

    // Empty group: nothing to reassign (shouldn't normally happen since categories derive from channels)
    if (channelsInGroup.length === 0) {
      setCategoryToDelete(null);
      return;
    }

    if (target.toUpperCase() === "HANGOUT") {
      // Reassigning HANGOUT to HANGOUT is meaningless; ask admin to rename instead.
      setChatError("The HANGOUT group can't be deleted. Rename it instead.");
      setCategoryToDelete(null);
      return;
    }

    setDeletingCategory(true);
    const { data, error } = await supabase
      .from("channels")
      .update({ category: "HANGOUT" })
      .eq("category", target)
      .neq("type", "voice")
      .select();
    setDeletingCategory(false);

    if (error) {
      setChatError(`Could not delete group: ${error.message}`);
      setCategoryToDelete(null);
      return;
    }

    const updatedRows = (data ?? []) as Channel[];
    const updatedById = new Map(updatedRows.map((c) => [c.id, c]));
    setChannels((prev) =>
      prev.map((c) => {
        const updated = updatedById.get(c.id);
        if (updated) return { ...c, ...updated };
        if (c.type !== "voice" && (c.category || "ROOMS") === target) {
          return { ...c, category: "HANGOUT" };
        }
        return c;
      })
    );

    setCategoryToDelete(null);
    showToast(`Moved ${channelsInGroup.length} room${channelsInGroup.length === 1 ? "" : "s"} to HANGOUT`);
  };

  // Admin: Change member display name
  const handleAdminRenameMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!memberToRename || savingMemberRename) return;
    const trimmed = memberNicknameValue.trim();
    if (!trimmed) {
      setChatError("Display name cannot be empty.");
      return;
    }

    setSavingMemberRename(true);
    const { data, error } = await supabase
      .from("profiles")
      .update({ display_name: trimmed })
      .eq("id", memberToRename.id)
      .select()
      .single();
    setSavingMemberRename(false);

    if (error) {
      setChatError(`Could not update display name: ${error.message}`);
      return;
    }

    if (data) {
      const updated = data as Profile;
      setProfiles((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      if (updated.id === profile.id) {
        onProfileUpdated(updated);
      }
      showToast(`Updated display name to ${trimmed}`);
    }
    setMemberToRename(null);
  };

  // Admin: Kick / remove member from database
  const handleAdminKickMember = async () => {
    if (!memberToKick || kickingMember) return;
    setKickingMember(true);
    const target = memberToKick;
    const { error } = await supabase
      .from("profiles")
      .delete()
      .eq("id", target.id);
    setKickingMember(false);

    if (error) {
      setChatError(`Could not remove member: ${error.message}`);
      setMemberToKick(null);
      return;
    }

    setProfiles((prev) => prev.filter((p) => p.id !== target.id));
    setMemberToKick(null);
    showToast(`Removed ${getDisplayName(target)} from the server`);
  };

  // Admin: Promote / demote a member
  const handleToggleMemberRole = async (member: Profile) => {
    if (!isAdmin || togglingRoleId) return;
    const nextRole = member.role === "admin" ? "member" : "admin";

    if (
      nextRole === "member" &&
      member.id === profile.id &&
      profiles.filter((p) => p.role === "admin").length <= 1
    ) {
      setOpenMemberMenuId(null);
      showToast("At least one admin must remain.", "error");
      return;
    }

    setOpenMemberMenuId(null);
    setTogglingRoleId(member.id);
    const { data, error } = await supabase
      .from("profiles")
      .update({ role: nextRole })
      .eq("id", member.id)
      .select()
      .single();
    setTogglingRoleId(null);

    if (error) {
      setChatError(`Could not update role: ${error.message}`);
      showToast(`Could not update role: ${error.message}`, "error");
      return;
    }

    if (data) {
      const updated = data as Profile;
      setProfiles((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      if (updated.id === profile.id) {
        onProfileUpdated(updated);
      }
      showToast(
        updated.role === "admin"
          ? `${getDisplayName(updated)} is now an admin`
          : `${getDisplayName(updated)} is now a member`
      );
    }
  };

  // Admin: persist wallpaper / outgoing bubble color on a channel
  const updateChannelAppearance = async (
    channelId: string,
    updates: { background_url?: string | null; accent_color?: string | null }
  ): Promise<boolean> => {
    const { data, error } = await supabase
      .from("channels")
      .update(updates)
      .eq("id", channelId)
      .select()
      .single();

    if (error) {
      showToast(`Could not save room appearance: ${error.message}`, "error");
      return false;
    }

    if (data) {
      const updated = data as Channel;
      setChannels((prev) =>
        prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
      );
    }
    return true;
  };

  const removeWallpaperObject = (url: string | null | undefined) => {
    if (!url) return;
    const marker = "/object/public/chat-media/";
    const index = url.indexOf(marker);
    if (index === -1) return;
    const rawPath = url.slice(index + marker.length).split("?")[0];
    let path = rawPath;
    try {
      path = decodeURIComponent(rawPath);
    } catch {
      // Keep rawPath if URI decoding fails
    }
    if (path && path.startsWith(`${profile.id}/wallpaper/`)) {
      void supabase.storage.from("chat-media").remove([path]);
    }
  };

  const handleWallpaperUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeChannelId || uploadingWallpaper) return;

    const validation = validateWallpaperImage(file);
    if (!validation.ok) {
      showToast(validation.error, "error");
      return;
    }

    setUploadingWallpaper(true);
    const uploadFile = await compressImageToWebp(file);
    const uniqueId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const path = `${profile.id}/wallpaper/${activeChannelId}/${uniqueId}.${getMediaExtension(
      uploadFile
    )}`;

    const { error: uploadError } = await supabase.storage
      .from("chat-media")
      .upload(path, uploadFile, {
        contentType: uploadFile.type || file.type,
        cacheControl: "3600",
        upsert: false,
      });
    setUploadingWallpaper(false);

    if (uploadError) {
      showToast(`Wallpaper upload failed: ${uploadError.message}`, "error");
      return;
    }

    const { data: publicData } = supabase.storage
      .from("chat-media")
      .getPublicUrl(path);
    const previousUrl = activeChannel?.background_url;
    const saved = await updateChannelAppearance(activeChannelId, {
      background_url: publicData.publicUrl,
    });

    if (!saved) {
      await supabase.storage.from("chat-media").remove([path]);
      return;
    }

    removeWallpaperObject(previousUrl);
    showToast("Chat wallpaper updated");
  };

  const handleRemoveWallpaper = async () => {
    if (!activeChannelId || !activeChannel?.background_url) return;
    const previousUrl = activeChannel.background_url;
    setSavingChannelAppearance(true);
    const saved = await updateChannelAppearance(activeChannelId, {
      background_url: null,
    });
    setSavingChannelAppearance(false);
    if (!saved) return;
    removeWallpaperObject(previousUrl);
    showToast("Wallpaper removed");
  };

  const handleSelectBubbleColor = async (color: string) => {
    if (!activeChannelId || savingChannelAppearance) return;
    if (activeChannel?.accent_color === color) return;
    setSavingChannelAppearance(true);
    const saved = await updateChannelAppearance(activeChannelId, {
      accent_color: color,
    });
    setSavingChannelAppearance(false);
    if (saved) showToast("Bubble color updated");
  };

  // Emoji tapback reactions (optimistic + Realtime synced)
  const handleToggleReaction = async (messageId: string, emoji: string) => {
    const existing = (reactionsByMessage[messageId] ?? []).find(
      (r) => r.user_id === profile.id && r.emoji === emoji
    );
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimistic: MessageReaction = {
      id: existing ? existing.id : tempId,
      message_id: messageId,
      user_id: profile.id,
      emoji,
      created_at: new Date().toISOString(),
    };

    setReactionsByMessage((prev) => {
      const list = prev[messageId] ?? [];
      return {
        ...prev,
        [messageId]: existing
          ? list.filter((r) => r.id !== existing.id)
          : [...list, optimistic],
      };
    });

    if (existing) {
      const { error } = await supabase
        .from("message_reactions")
        .delete()
        .eq("id", existing.id);
      if (error) {
        setReactionsByMessage((prev) => ({
          ...prev,
          [messageId]: [
            ...(prev[messageId] ?? []).filter((r) => r.id !== existing.id),
            existing,
          ],
        }));
        showToast(`Could not remove reaction: ${error.message}`, "error");
      }
      return;
    }

    const { data, error } = await supabase
      .from("message_reactions")
      .insert({
        message_id: messageId,
        user_id: profile.id,
        emoji,
      })
      .select()
      .single();

    if (error) {
      setReactionsByMessage((prev) => ({
        ...prev,
        [messageId]: (prev[messageId] ?? []).filter((r) => r.id !== tempId),
      }));
      showToast(`Could not add reaction: ${error.message}`, "error");
      return;
    }

    if (data) {
      const created = data as MessageReaction;
      setReactionsByMessage((prev) => ({
        ...prev,
        [messageId]: (prev[messageId] ?? []).map((r) =>
          r.id === tempId ? created : r
        ),
      }));
    }
  };

  // Close admin appearance popover on outside click or Escape
  useEffect(() => {
    if (!appearanceOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-appearance-menu]")) return;
      setAppearanceOpen(false);
    };
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setAppearanceOpen(false);
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [appearanceOpen]);

  // Grouped text channels by category, and separate voice channels
  const { groupedTextChannels, voiceChannels } = useMemo(() => {
    const voice: Channel[] = [];
    for (const ch of channels) {
      if (ch.type === "voice") voice.push(ch);
    }
    return {
      groupedTextChannels: groupTextChannels(channels),
      voiceChannels: voice,
    };
  }, [channels]);

  const categoryNames = useMemo(
    () => groupedTextChannels.map(([cat]) => cat),
    [groupedTextChannels]
  );

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) ?? null,
    [channels, activeChannelId]
  );

  const activeVoiceChannel = useMemo(
    () => channels.find((c) => c.id === activeVoiceChannelId) ?? null,
    [channels, activeVoiceChannelId]
  );

  // Admin: Move a category group up or down by swapping positions in Supabase
  const handleMoveCategory = async (
    category: string,
    direction: "up" | "down"
  ) => {
    if (!isAdmin || movingCategory) return;
    const ordered = groupedTextChannels;
    const index = ordered.findIndex(([name]) => name === category);
    if (index === -1) return;

    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= ordered.length) return;

    const currentPositions = ordered.map(([, list]) => getGroupPosition(list));
    const hasTies = currentPositions.some(
      (position, i) => i > 0 && position === currentPositions[i - 1]
    );
    const basePositions = hasTies
      ? ordered.map((_, i) => (i + 1) * GROUP_POSITION_STEP)
      : currentPositions;

    const nextPositions = [...basePositions];
    nextPositions[index] = basePositions[targetIndex];
    nextPositions[targetIndex] = basePositions[index];

    const changes = ordered
      .map(([name, list], i) => ({
        category: name,
        list,
        position: nextPositions[i],
      }))
      .filter(({ list, position }) =>
        list.some((channel) => getChannelPosition(channel) !== position)
      );

    if (changes.length === 0) return;

    setMovingCategory(category);
    const results = await Promise.all(
      changes.map((change) =>
        supabase
          .from("channels")
          .update({ position: change.position })
          .in(
            "id",
            change.list.map((channel) => channel.id)
          )
      )
    );
    setMovingCategory(null);

    const failed = results.find((result) => result.error);
    if (failed?.error) {
      showToast(`Could not reorder groups: ${failed.error.message}`, "error");
      return;
    }

    const nextPositionByCategory = new Map(
      ordered.map(([name], i) => [name, nextPositions[i]])
    );
    setChannels((prev) =>
      prev.map((channel) => {
        if (channel.type === "voice") return channel;
        const position = nextPositionByCategory.get(
          channel.category || "ROOMS"
        );
        if (position === undefined || getChannelPosition(channel) === position) {
          return channel;
        }
        return { ...channel, position };
      })
    );
  };

  // Member lists split by online status
  const { onlineMembers, offlineMembers } = useMemo(() => {
    const map = new Map<string, Profile>();
    for (const p of profiles) map.set(p.id, p);
    map.set(profile.id, profile);

    const online: Profile[] = [];
    const offline: Profile[] = [];
    for (const member of map.values()) {
      if (onlineUserIds.has(member.id)) online.push(member);
      else offline.push(member);
    }
    const sortByName = (a: Profile, b: Profile) =>
      getDisplayName(a).localeCompare(getDisplayName(b));
    online.sort(sortByName);
    offline.sort(sortByName);

    return { onlineMembers: online, offlineMembers: offline };
  }, [profiles, profile, onlineUserIds]);

  // Map user IDs currently in voice rooms to the voice channel name
  const voiceChannelNameByUserId = useMemo(() => {
    const map = new Map<string, string>();
    const channelNames = new Map<string, string>();
    for (const ch of channels) {
      if (ch.type === "voice") channelNames.set(ch.id, ch.name);
    }
    for (const [channelId, members] of Object.entries(
      voicePresenceByChannel
    )) {
      const channelName = channelNames.get(channelId);
      if (!channelName) continue;
      for (const member of members) {
        map.set(member.user_id, channelName);
      }
    }
    return map;
  }, [channels, voicePresenceByChannel]);

  const activeProfileCardMember = useMemo(() => {
    if (!selectedProfileMember) return null;
    if (selectedProfileMember.id === profile.id) return profile;
    return (
      profiles.find((p) => p.id === selectedProfileMember.id) ??
      selectedProfileMember
    );
  }, [selectedProfileMember, profiles, profile]);

  const typingNames = Object.values(typingUsers);

  const toggleCategory = (cat: string) => {
    setCollapsedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const handleSelectChannel = (id: string) => {
    if (id !== activeChannelId) {
      setLoadingMessages(!(id in messagesByChannel));
      setChatError(null);
      setTypingUsers({});
      setEditingMessageId(null);
      setConfirmDeleteId(null);
      setAppearanceOpen(false);
      setOpenReactionPickerId(null);
      setUnreadChannels((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
    setActiveChannelId(id);
    setViewMode("chat");
    setMobileSidebarOpen(false);
    setTimeout(() => composerRef.current?.focus(), 60);
  };

  // Joining a voice channel never changes the active text channel
  const handleJoinVoiceChannel = (id: string) => {
    setActiveVoiceChannelId(id);
    setViewMode("chat");
    setMobileSidebarOpen(false);
  };

  const renderChannelRow = (ch: Channel) => {
    const isVoice = ch.type === "voice";
    const isActive = isVoice
      ? ch.id === activeVoiceChannelId
      : viewMode === "chat" && ch.id === activeChannelId;
    const hasUnread = !isVoice && unreadChannels.has(ch.id);
    const ChannelIcon = isVoice ? Volume2 : Hash;
    const isRenaming = renamingChannelId === ch.id;
    const voiceParticipants = isVoice
      ? [...(voicePresenceByChannel[ch.id] ?? [])].sort((a, b) => {
          const nameA =
            getDisplayName(profileMap.get(a.user_id)) ||
            a.display_name ||
            a.username;
          const nameB =
            getDisplayName(profileMap.get(b.user_id)) ||
            b.display_name ||
            b.username;
          return nameA.localeCompare(nameB);
        })
      : [];

    return (
      <div key={ch.id}>
        {isRenaming ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveChannelRename(ch);
            }}
            className="flex items-center gap-1 rounded-xl border border-accent/60 bg-chat px-2.5 py-1.5"
          >
            <ChannelIcon className="h-4 w-4 shrink-0 text-accent" />
            <input
              type="text"
              autoFocus
              maxLength={32}
              value={renameChannelValue}
              disabled={savingChannelRename}
              onChange={(e) => setRenameChannelValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setRenamingChannelId(null);
                }
              }}
              className="min-w-0 flex-1 bg-transparent text-sm text-primary outline-none"
            />
            <button
              type="submit"
              disabled={savingChannelRename}
              title="Save name"
              aria-label="Save room name"
              className="rounded-full p-1 text-online transition hover:bg-hover-strong"
            >
              {savingChannelRename ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setRenamingChannelId(null)}
              title="Cancel rename"
              aria-label="Cancel rename"
              className="rounded-full p-1 text-muted transition hover:bg-hover-strong hover:text-primary"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </form>
        ) : (
          <div
            className={`group flex w-full items-center justify-between gap-1 rounded-xl pr-1.5 transition ${
              isActive
                ? isVoice
                  ? "bg-voice-active font-semibold text-primary ring-1 ring-online/35"
                  : "bg-active font-semibold text-primary ring-1 ring-accent/30"
                : hasUnread
                  ? "font-semibold text-primary hover:bg-hover"
                  : "text-secondary hover:bg-hover hover:text-primary"
            }`}
          >
            <button
              type="button"
              onClick={() =>
                isVoice
                  ? handleJoinVoiceChannel(ch.id)
                  : handleSelectChannel(ch.id)
              }
              className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-sm"
            >
              <ChannelIcon
                className={`h-4 w-4 shrink-0 ${
                  isActive
                    ? isVoice
                      ? "text-online"
                      : "text-accent"
                    : "text-faint"
                }`}
              />
              <span className="truncate">{ch.name}</span>
            </button>

            <div className="flex shrink-0 items-center gap-1">
              {isAdmin && (
                <div className="hidden items-center gap-0.5 group-hover:flex group-focus-within:flex">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingChannelId(ch.id);
                      setRenameChannelValue(ch.name);
                    }}
                    title="Rename room"
                    aria-label={`Rename ${ch.name}`}
                    className="rounded-full p-1 text-muted transition hover:bg-hover-strong hover:text-primary"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setChannelToDelete(ch);
                    }}
                    title="Delete room"
                    aria-label={`Delete ${ch.name}`}
                    className="rounded-full p-1 text-muted transition hover:bg-danger/20 hover:text-danger-text"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              )}
              {hasUnread && !isActive && (
                <span className="mr-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" />
              )}
              {isVoice && voiceParticipants.length > 0 && (
                <span className="mr-1 shrink-0 rounded-full bg-voice-active px-1.5 py-0.5 text-[10px] font-semibold text-online">
                  {voiceParticipants.length}
                </span>
              )}
            </div>
          </div>
        )}

        {isVoice && voiceParticipants.length > 0 && (
          <div className="ml-5 mt-1 space-y-1 border-l border-subtle pl-2.5">
            {voiceParticipants.map((member) => {
              const memberProfile = profileMap.get(member.user_id);
              const memberName = memberProfile
                ? getDisplayName(memberProfile)
                : member.display_name || member.username || "Friend";
              const memberColor =
                memberProfile?.avatar_color ||
                member.avatar_color ||
                "#0A84FF";
              return (
                <div
                  key={member.user_id}
                  className="flex items-center gap-2 rounded-lg px-1.5 py-0.5 text-xs text-secondary"
                >
                  <Avatar
                    name={memberName}
                    color={memberColor}
                    src={memberProfile?.avatar_url ?? member.avatar_url ?? null}
                    size="xs"
                  />
                  <span className="truncate">
                    {memberName}
                    {member.user_id === profile.id && (
                      <span className="ml-1 text-[10px] text-faint">
                        (you)
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderMemberRow = (member: Profile, isOnline: boolean) => {
    const isMenuOpen = openMemberMenuId === member.id;
    const isSelf = member.id === profile.id;
    const displayName = getDisplayName(member);
    const bioText = member.bio?.trim() || member.status?.trim() || "";
    const theme = getProfileTheme(member.profile_theme);
    const isThemed = theme.id !== "default";

    return (
      <div
        key={member.id}
        data-member-menu={isMenuOpen ? "true" : undefined}
        className={`group relative flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 transition ${
          isThemed ? "border" : ""
        } ${isMenuOpen ? "z-50" : ""} ${
          isOnline
            ? "hover:bg-hover"
            : isMenuOpen
              ? "bg-hover opacity-100"
              : "opacity-55 hover:bg-hover hover:opacity-80"
        }`}
        style={
          isThemed
            ? {
                borderColor: theme.borderColor,
                backgroundImage: theme.cardTint,
                boxShadow: theme.rowGlow,
              }
            : undefined
        }
      >
        <button
          type="button"
          onClick={() => setSelectedProfileMember(member)}
          aria-label={`View profile for ${displayName}`}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <Avatar
            name={displayName}
            color={member.avatar_color}
            src={member.avatar_url}
            size="sm"
            online={isOnline}
            showStatus
            ringColor="var(--bg-sidebar)"
          />
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <p
                className={`truncate text-[13px] font-medium ${
                  isOnline ? "text-primary" : "text-body"
                }`}
              >
                {displayName}
                {isSelf && (
                  <span className="ml-1 text-[11px] font-normal text-muted">
                    (you)
                  </span>
                )}
              </p>
              {member.role === "admin" && (
                <span
                  title="Admin"
                  className="inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold"
                  style={theme.badge}
                >
                  <Shield className="h-2.5 w-2.5" />
                  Admin
                </span>
              )}
            </div>
            <p
              className={`truncate text-[11px] ${
                bioText
                  ? "text-muted"
                  : isOnline
                    ? "text-online"
                    : "text-muted"
              }`}
            >
              {bioText || (isOnline ? "Active" : `@${member.username}`)}
            </p>
          </div>
        </button>

        {isAdmin && (
          <div className="relative shrink-0" data-member-menu="true">
            <button
              type="button"
              onClick={() =>
                setOpenMemberMenuId((prev) =>
                  prev === member.id ? null : member.id
                )
              }
              title={`Manage ${displayName}`}
              aria-label={`Manage ${displayName}`}
              aria-expanded={isMenuOpen}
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
                className="absolute right-0 top-full z-50 mt-1 w-52 overflow-hidden rounded-xl border border-strong bg-panel p-1 shadow-2xl backdrop-blur-xl"
              >
                <button
                  type="button"
                  disabled={togglingRoleId === member.id}
                  onClick={() => void handleToggleMemberRole(member)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-primary transition hover:bg-active hover:text-accent disabled:opacity-50"
                >
                  {togglingRoleId === member.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                  ) : member.role === "admin" ? (
                    <ShieldOff className="h-3.5 w-3.5 text-accent" />
                  ) : (
                    <Shield className="h-3.5 w-3.5 text-accent" />
                  )}
                  {member.role === "admin" ? "Remove Admin" : "Make Admin"}
                </button>
                <div className="my-1 border-t border-subtle" />
                <button
                  type="button"
                  onClick={() => {
                    setOpenMemberMenuId(null);
                    setMemberToRename(member);
                    setMemberNicknameValue(displayName);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-primary transition hover:bg-hover-strong"
                >
                  <Pencil className="h-3.5 w-3.5 text-accent" />
                  Change Display Name
                </button>
                {!isSelf && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMemberMenuId(null);
                      setMemberToKick(member);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-danger-text transition hover:bg-danger/15"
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

  const sidebarContent = (
    <aside className="flex h-full w-72 shrink-0 flex-col overflow-hidden rounded-2xl border border-subtle bg-sidebar backdrop-blur-xl">
      {/* Sidebar Header: server identity */}
      <div className="safe-top flex h-14 shrink-0 items-center justify-between border-b border-subtle px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {serverSettings.avatar_url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={serverSettings.avatar_url}
              alt={`${serverName} icon`}
              loading="lazy"
              className="h-8 w-8 shrink-0 rounded-full object-cover shadow-md ring-1 ring-accent/30"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep shadow-md shadow-accent/25">
              <MessageCircle className="h-4 w-4 text-white" strokeWidth={2.4} />
            </div>
          )}
          <span className="truncate font-mono text-[15px] font-bold tracking-wider text-primary">
            {serverName}
          </span>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowServerSettings(true)}
              title="Server Settings"
              aria-label="Server Settings"
              className="shrink-0 rounded-full p-1 text-muted transition hover:bg-hover-strong hover:text-primary"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setShowCreateChannel({ category: "HANGOUT", type: "text" })
            }
            title="New room"
            aria-label="New room"
            className="rounded-full p-1.5 text-muted transition hover:bg-hover-strong hover:text-primary"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleCopyInvite}
            title="Copy invite link"
            aria-label="Copy invite link"
            className="rounded-full p-1.5 text-muted transition hover:bg-hover-strong hover:text-primary"
          >
            {inviteCopied ? (
              <Check className="h-4 w-4 text-online" />
            ) : (
              <Link2 className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            aria-label="Close sidebar"
            className="rounded-full p-1.5 text-muted transition hover:bg-hover-strong hover:text-primary md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Chat / Feed Mode Switcher Pill */}
      <div className="shrink-0 px-3 pt-3">
        <div
          role="tablist"
          aria-label="Workspace mode"
          className="relative grid grid-cols-2 rounded-full border border-subtle bg-elevated p-1"
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-0.25rem)] rounded-full bg-accent shadow-md shadow-accent/25 transition-transform duration-200 ease-out dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep ${
              viewMode === "feed" ? "translate-x-full" : "translate-x-0"
            }`}
          />
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "chat"}
            onClick={() => {
              setViewMode("chat");
              setMobileSidebarOpen(false);
            }}
            className={`relative z-10 flex items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-semibold transition-colors ${
              viewMode === "chat"
                ? "text-white"
                : "text-secondary hover:text-primary"
            }`}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Chat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "feed"}
            onClick={() => {
              setViewMode("feed");
              setMobileSidebarOpen(false);
              setRoomInfoOpen(false);
              setSelectedProfileMember(null);
            }}
            className={`relative z-10 flex items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-semibold transition-colors ${
              viewMode === "feed"
                ? "text-white"
                : "text-secondary hover:text-primary"
            }`}
          >
            <Newspaper className="h-3.5 w-3.5" />
            Feed
          </button>
        </div>
      </div>

      {/* Rooms & Online Friends Scroll Area */}
      <div className="nerv-scroll-thin flex-1 space-y-6 overflow-y-auto px-3 py-4">
        {/* Channels / Rooms */}
        <div>
          {loadingChannels ? (
            <div className="space-y-2 px-1">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-9 animate-pulse rounded-xl bg-hover"
                />
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {isAdmin && (
                <div className="px-1">
                  {showCreateGroup ? (
                    <form
                      onSubmit={handleCreateGroup}
                      className="flex items-center gap-1.5 rounded-xl border border-accent/60 bg-chat px-2.5 py-1.5"
                    >
                      <Hash className="h-4 w-4 shrink-0 text-accent" />
                      <input
                        type="text"
                        autoFocus
                        maxLength={24}
                        value={newGroupName}
                        onChange={(e) => setNewGroupName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.preventDefault();
                            setShowCreateGroup(false);
                            setNewGroupName("");
                          }
                        }}
                        placeholder="New group name"
                        className="min-w-0 flex-1 bg-transparent text-xs text-primary placeholder-faint outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!newGroupName.trim()}
                        title="Create group"
                        aria-label="Create group"
                        className="rounded-full p-1 text-online transition hover:bg-hover-strong disabled:opacity-40"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowCreateGroup(false);
                          setNewGroupName("");
                        }}
                        title="Cancel"
                        aria-label="Cancel new group"
                        className="rounded-full p-1 text-muted transition hover:bg-hover-strong hover:text-primary"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateGroup(true);
                        setNewGroupName("");
                      }}
                      className="flex w-full items-center gap-2 rounded-xl border border-dashed border-subtle px-3 py-2 text-left text-xs font-medium text-muted transition hover:border-accent/40 hover:bg-hover hover:text-primary"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>New Group</span>
                    </button>
                  )}
                </div>
              )}

              {groupedTextChannels.length === 0 && voiceChannels.length === 0 ? (
                <div className="rounded-2xl border border-subtle bg-elevated px-3 py-4 text-center text-xs text-muted">
                  <p>No rooms yet.</p>
                  <button
                    type="button"
                    onClick={() =>
                      setShowCreateChannel({ category: "HANGOUT", type: "text" })
                    }
                    className="mt-2.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-medium text-white hover:bg-accent-deep"
                  >
                    Create #general
                  </button>
                </div>
              ) : (
                <>
                  {groupedTextChannels.map(([category, list], groupIndex) => {
                    const collapsed = collapsedCategories.has(category);
                    const isRenamingCategory = renamingCategoryName === category;
                    const isHangout = category.toUpperCase() === "HANGOUT";
                    return (
                      <section key={category}>
                        <div className="group/category mb-1.5 flex items-center justify-between gap-1 px-2">
                          {isRenamingCategory ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void handleSaveCategoryRename(category);
                              }}
                              className="flex min-w-0 flex-1 items-center gap-1 rounded-lg border border-accent/60 bg-chat px-2 py-1"
                            >
                              <input
                                type="text"
                                autoFocus
                                maxLength={24}
                                value={renameCategoryValue}
                                onChange={(e) =>
                                  setRenameCategoryValue(e.target.value)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Escape") {
                                    e.preventDefault();
                                    setRenamingCategoryName(null);
                                  }
                                }}
                                disabled={savingCategoryRename}
                                className="min-w-0 flex-1 bg-transparent text-[11px] font-semibold uppercase tracking-wider text-primary outline-none"
                              />
                              <button
                                type="submit"
                                disabled={savingCategoryRename}
                                title="Save group name"
                                aria-label="Save group name"
                                className="rounded-full p-0.5 text-online transition hover:bg-hover-strong"
                              >
                                {savingCategoryRename ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Check className="h-3 w-3" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingCategoryName(null)}
                                title="Cancel"
                                aria-label="Cancel rename group"
                                className="rounded-full p-0.5 text-muted transition hover:bg-hover-strong hover:text-primary"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </form>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => toggleCategory(category)}
                                className="flex min-w-0 flex-1 items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted transition hover:text-primary"
                              >
                                {collapsed ? (
                                  <ChevronRight className="h-3 w-3 shrink-0" />
                                ) : (
                                  <ChevronDown className="h-3 w-3 shrink-0" />
                                )}
                                <span className="truncate">{category}</span>
                              </button>
                              <div className="flex shrink-0 items-center gap-0.5">
                                {isAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleMoveCategory(category, "up")
                                      }
                                      disabled={
                                        groupIndex === 0 ||
                                        movingCategory !== null
                                      }
                                      title={`Move ${category} up`}
                                      aria-label={`Move group ${category} up`}
                                      className="rounded-full p-0.5 text-faint transition hover:bg-hover-strong hover:text-primary disabled:cursor-not-allowed disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-faint"
                                    >
                                      <ArrowUp className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleMoveCategory(
                                          category,
                                          "down"
                                        )
                                      }
                                      disabled={
                                        groupIndex ===
                                          groupedTextChannels.length - 1 ||
                                        movingCategory !== null
                                      }
                                      title={`Move ${category} down`}
                                      aria-label={`Move group ${category} down`}
                                      className="rounded-full p-0.5 text-faint transition hover:bg-hover-strong hover:text-primary disabled:cursor-not-allowed disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-faint"
                                    >
                                      <ArrowDown className="h-3 w-3" />
                                    </button>
                                  </>
                                )}
                                {isAdmin && (
                                  <div className="hidden items-center gap-0.5 group-hover/category:flex group-focus-within/category:flex">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingCategoryName(category);
                                        setRenameCategoryValue(category);
                                      }}
                                      title={`Rename ${category}`}
                                      aria-label={`Rename group ${category}`}
                                      className="rounded-full p-0.5 text-muted transition hover:bg-hover-strong hover:text-primary"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                    {!isHangout && (
                                      <button
                                        type="button"
                                        onClick={() => setCategoryToDelete(category)}
                                        title={`Delete ${category}`}
                                        aria-label={`Delete group ${category}`}
                                        className="rounded-full p-0.5 text-muted transition hover:bg-danger/20 hover:text-danger-text"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    )}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowCreateChannel({ category, type: "text" })
                                  }
                                  title={`New room in ${category}`}
                                  aria-label={`New room in ${category}`}
                                  className="rounded-full p-0.5 text-muted transition hover:bg-hover-strong hover:text-primary"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>

                        {!collapsed && (
                          <div className="space-y-0.5">
                            {list.map((ch) => renderChannelRow(ch))}
                          </div>
                        )}
                      </section>
                    );
                  })}

                  {/* Dedicated VOICE CHANNELS Section */}
                  <section key="VOICE CHANNELS">
                    <div className="mb-1.5 flex items-center justify-between px-2">
                      <button
                        type="button"
                        onClick={() => toggleCategory("VOICE CHANNELS")}
                        className="flex min-w-0 flex-1 items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted transition hover:text-primary"
                      >
                        {collapsedCategories.has("VOICE CHANNELS") ? (
                          <ChevronRight className="h-3 w-3 shrink-0" />
                        ) : (
                          <ChevronDown className="h-3 w-3 shrink-0" />
                        )}
                        <span className="truncate">VOICE CHANNELS</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setShowCreateChannel({
                            category: "HANGOUT",
                            type: "voice",
                          })
                        }
                        title="New voice channel"
                        aria-label="New voice channel"
                        className="rounded-full p-0.5 text-muted transition hover:bg-hover-strong hover:text-primary"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {!collapsedCategories.has("VOICE CHANNELS") && (
                      <div className="space-y-0.5">
                        {voiceChannels.length === 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setShowCreateChannel({
                                category: "HANGOUT",
                                type: "voice",
                              })
                            }
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-xs text-faint transition hover:bg-hover hover:text-secondary"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add voice channel</span>
                          </button>
                        ) : (
                          voiceChannels.map((ch) => renderChannelRow(ch))
                        )}
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          )}
        </div>

        {/* Online Friends */}
        <section className="border-t border-subtle pt-4">
          <div className="mb-2 flex items-center justify-between px-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Online Friends — {onlineMembers.length}
            </h3>
          </div>
          <div className="space-y-1">
            {onlineMembers.map((member) => renderMemberRow(member, true))}
          </div>

          {offlineMembers.length > 0 && (
            <div className="mt-3 space-y-1">
              <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-faint">
                Offline — {offlineMembers.length}
              </p>
              {offlineMembers.map((member) => renderMemberRow(member, false))}
            </div>
          )}
        </section>
      </div>

      {/* PWA Install CTA */}
      {!isStandalone && (
        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={handleInstallClick}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-accent/30 bg-accent/12 px-3 py-2 text-xs font-medium text-accent-soft transition hover:bg-accent/20"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>Install [NERV] App</span>
          </button>
        </div>
      )}

      {/* Active Voice Bar — docked above user footer */}
      {activeVoiceChannel && (
        <VoiceRoom
          key={activeVoiceChannel.id}
          channelId={activeVoiceChannel.id}
          channelName={activeVoiceChannel.name}
          profiles={profiles}
          screenShareHostEl={screenShareHost}
          onLeave={() => setActiveVoiceChannelId(null)}
        />
      )}

      {/* User Footer */}
      <div className="safe-bottom flex h-14 shrink-0 items-center justify-between gap-2 border-t border-subtle bg-footer px-3">
        <button
          type="button"
          onClick={() => setShowProfileModal(true)}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 py-1 text-left transition hover:bg-hover"
        >
          <Avatar
            name={getDisplayName(profile)}
            color={profile.avatar_color}
            src={profile.avatar_url}
            size="sm"
            online
            showStatus
            ringColor="var(--bg-footer)"
          />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-semibold text-primary">
              {getDisplayName(profile)}
            </p>
            <p className="truncate text-[11px] text-muted">
              @{profile.username}
            </p>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-0.5">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            title="Profile Settings"
            aria-label="Profile Settings"
            className="rounded-full p-2 text-secondary transition hover:bg-hover-strong hover:text-primary"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onSignOut}
            title="Log Out"
            aria-label="Log Out"
            className="rounded-full p-2 text-secondary transition hover:bg-danger-soft hover:text-danger-text"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <div className="flex h-dvh w-full gap-[10px] overflow-hidden bg-canvas p-[10px] text-primary">
      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-overlay backdrop-blur-sm md:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar — single mounted instance for desktop + mobile drawer */}
      <div
        className={`fixed inset-y-[10px] left-[10px] z-40 flex transition-transform duration-200 md:static md:z-auto md:translate-x-0 ${
          mobileSidebarOpen
            ? "translate-x-0 shadow-panel"
            : "-translate-x-full pointer-events-none md:pointer-events-auto"
        }`}
      >
        {sidebarContent}
      </div>

      {/* Right Column: Spacious Centered Chat / Feed Area */}
      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-subtle bg-chat">
        {/* Chat View (kept mounted so scroll position and drafts survive mode switches) */}
        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`relative min-h-0 flex-1 flex-col overflow-hidden ${
            viewMode === "chat" ? "flex" : "hidden"
          }`}
        >
        {/* Drag-and-drop overlay */}
        {isDraggingOver && (
          <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-chat/80 p-6 backdrop-blur-sm">
            <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-accent bg-accent/10 px-8 py-12 text-center shadow-2xl">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/20 text-accent-soft">
                <ImageIcon className="h-7 w-7" />
              </div>
              <div>
                <p className="text-base font-semibold text-primary">
                  Drop media to send
                </p>
                <p className="mt-1 text-xs text-secondary">
                  JPEG, PNG, GIF, WebP, MP4, WebM, or MOV • Max 20 MB
                </p>
              </div>
            </div>
          </div>
        )}
        {/* Frosted-Glass Top Header */}
        <header className="safe-top sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-subtle bg-chat/75 px-4 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open rooms menu"
              className="rounded-full p-1.5 text-secondary transition hover:bg-hover-strong hover:text-primary md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setRoomInfoOpen(true)}
              title="Room info & members"
              aria-label="Open room info and members"
              className="group -ml-1.5 flex min-w-0 items-center gap-2 rounded-full px-1.5 py-1 transition hover:bg-hover"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-hover text-accent">
                <Hash className="h-4 w-4" />
              </span>
              <div className="min-w-0 text-left">
                <div className="flex items-center gap-1">
                  <h1 className="truncate text-[15px] font-semibold tracking-tight text-primary">
                    {activeChannel?.name ?? "rooms"}
                  </h1>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted transition group-hover:text-primary" />
                </div>
                {activeChannel?.topic && (
                  <p className="hidden truncate text-[11px] text-muted sm:block">
                    {activeChannel.topic}
                  </p>
                )}
              </div>
            </button>
          </div>

          <div className="relative flex shrink-0 items-center gap-2">
            {/* Admin: Room wallpaper & bubble color picker */}
            {isAdmin && activeChannel && (
              <div className="relative" data-appearance-menu="true">
                <button
                  type="button"
                  onClick={() => setAppearanceOpen((prev) => !prev)}
                  title="Room appearance"
                  aria-label="Room appearance settings"
                  aria-expanded={appearanceOpen}
                  className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                    appearanceOpen ||
                    activeChannel.background_url ||
                    activeChannel.accent_color
                      ? "border-accent/35 bg-active text-accent"
                      : "border-subtle bg-hover text-secondary hover:bg-hover-strong hover:text-primary"
                  }`}
                >
                  <Paintbrush className="h-4 w-4" />
                </button>

                {appearanceOpen && (
                  <div className="absolute right-0 top-full z-30 mt-2 w-72 rounded-2xl border border-strong bg-panel p-4 shadow-2xl backdrop-blur-xl">
                    <div className="mb-3 flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-semibold text-primary">
                          Room Appearance
                        </h3>
                        <p className="text-[11px] text-muted">
                          Visible to everyone in #{activeChannel.name}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAppearanceOpen(false)}
                        aria-label="Close appearance settings"
                        className="rounded-full p-1 text-muted transition hover:bg-hover-strong hover:text-primary"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Chat wallpaper */}
                    <div>
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Chat Background
                      </p>
                      <input
                        ref={wallpaperInputRef}
                        type="file"
                        accept={ACCEPT_IMAGE_STRING}
                        onChange={handleWallpaperUpload}
                        className="hidden"
                        aria-hidden="true"
                        tabIndex={-1}
                      />
                      {activeChannel.background_url ? (
                        <div className="flex items-center gap-2.5 rounded-xl border border-subtle bg-elevated p-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={activeChannel.background_url}
                            alt="Current chat wallpaper"
                            loading="lazy"
                            className="h-10 w-14 shrink-0 rounded-lg object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-primary">
                              Custom wallpaper
                            </p>
                            <button
                              type="button"
                              disabled={uploadingWallpaper || savingChannelAppearance}
                              onClick={() =>
                                wallpaperInputRef.current?.click()
                              }
                              className="text-[11px] text-accent hover:underline disabled:opacity-50"
                            >
                              Replace image
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={uploadingWallpaper || savingChannelAppearance}
                            onClick={() => void handleRemoveWallpaper()}
                            title="Remove Wallpaper"
                            aria-label="Remove Wallpaper"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-danger-soft hover:text-danger-text disabled:opacity-50"
                          >
                            {savingChannelAppearance ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={uploadingWallpaper}
                          onClick={() => wallpaperInputRef.current?.click()}
                          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-strong bg-elevated px-3 py-3 text-xs font-medium text-secondary transition hover:border-accent/50 hover:text-primary disabled:opacity-50"
                        >
                          {uploadingWallpaper ? (
                            <Loader2 className="h-4 w-4 animate-spin text-accent" />
                          ) : (
                            <ImageIcon className="h-4 w-4 text-accent" />
                          )}
                          {uploadingWallpaper
                            ? "Uploading wallpaper..."
                            : "Upload Background Image"}
                        </button>
                      )}
                      <p className="mt-1 text-[10px] text-faint">
                        JPEG, PNG, GIF, or WebP • Max 20 MB
                      </p>
                    </div>

                    <div className="my-3 border-t border-subtle" />

                    {/* Outgoing bubble color palette */}
                    <div>
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Your Message Bubbles
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {CHAT_BUBBLE_COLORS.map((color) => {
                          const selected =
                            (activeChannel.accent_color ||
                              CHAT_BUBBLE_COLORS[0].value) === color.value;
                          return (
                            <button
                              key={color.value}
                              type="button"
                              disabled={savingChannelAppearance}
                              onClick={() =>
                                void handleSelectBubbleColor(color.value)
                              }
                              title={color.name}
                              aria-label={`${color.name} bubble color`}
                              aria-pressed={selected}
                              className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2 transition hover:bg-hover disabled:opacity-50 ${
                                selected
                                  ? "border-accent/60 bg-active"
                                  : "border-subtle"
                              }`}
                            >
                              <span
                                className="flex h-6 w-6 items-center justify-center rounded-full shadow-sm ring-1 ring-black/10"
                                style={{ backgroundColor: color.value }}
                              >
                                {selected && (
                                  <Check
                                    className="h-3.5 w-3.5"
                                    style={{
                                      color: getBubbleTextColor(color.value),
                                    }}
                                    strokeWidth={3}
                                  />
                                )}
                              </span>
                              <span className="text-[10px] font-medium text-secondary">
                                {color.name.split(" ")[0]}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Member Count Pill — opens the Room Info & Members Sheet */}
            <button
              type="button"
              onClick={() => setRoomInfoOpen(true)}
              title="Room info & members"
              aria-label={`Room info — ${onlineMembers.length} online, ${onlineMembers.length + offlineMembers.length} members`}
              className="flex shrink-0 items-center gap-2 rounded-full border border-subtle bg-hover py-1 pl-2 pr-2.5 transition hover:bg-hover"
            >
              <div className="hidden -space-x-2 sm:flex">
                {onlineMembers.slice(0, 3).map((member) => (
                  <div
                    key={member.id}
                    title={getDisplayName(member)}
                    className="rounded-full ring-2 ring-panel"
                  >
                    <Avatar
                      name={getDisplayName(member)}
                      color={member.avatar_color}
                      src={member.avatar_url}
                      size="xs"
                    />
                  </div>
                ))}
              </div>
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-body">
                <span className="h-1.5 w-1.5 rounded-full bg-online" />
                <span>{onlineMembers.length} online</span>
                <span className="text-faint">·</span>
                <Users className="h-3 w-3 text-secondary" />
                <span>{onlineMembers.length + offlineMembers.length}</span>
              </span>
              <ChevronDown className="h-3 w-3 text-muted" />
            </button>
          </div>
        </header>

        {/* Error banner */}
        {chatError && (
          <div className="flex items-center justify-between gap-2 bg-danger/15 px-4 py-2 text-xs text-danger-text">
            <span>{chatError}</span>
            <button
              type="button"
              onClick={() => setChatError(null)}
              className="rounded-full p-0.5 hover:bg-hover-strong"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Messages Feed */}
        <div
          ref={messagesScrollRef}
          onScroll={handleScroll}
          className={`nerv-scroll relative flex-1 overflow-y-auto px-3 pb-28 pt-4 sm:px-6 ${
            activeChannel?.background_url ? "chat-wallpaper" : ""
          }`}
          style={
            activeChannel?.background_url
              ? ({
                  "--wallpaper-image": `url("${activeChannel.background_url}")`,
                } as CSSProperties)
              : undefined
          }
        >
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-end">
            {!activeChannel ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-muted">
                <MessageCircle className="mb-2 h-10 w-10 opacity-40" />
                <p className="text-sm">Pick or create a room to start chatting.</p>
              </div>
            ) : loadingMessages ? (
              <div className="space-y-4 py-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className={`flex ${i % 2 === 0 ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`h-10 animate-pulse rounded-2xl ${
                        i % 2 === 0 ? "bg-accent/30" : "bg-bubble-in"
                      }`}
                      style={{ width: `${140 + ((i * 47) % 140)}px` }}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <>
                {/* Room Intro */}
                <div className="mb-8 mt-4 text-center">
                  <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-subtle bg-elevated text-accent">
                    <Hash className="h-6 w-6" />
                  </div>
                  <h2 className="text-xl font-bold tracking-tight text-primary">
                    #{activeChannel.name}
                  </h2>
                  <p className="mx-auto mt-1 max-w-md text-xs text-muted">
                    {activeChannel.topic ||
                      `This is the beginning of #${activeChannel.name} on [NERV].`}
                  </p>
                </div>

                {/* iMessage Bubbles */}
                <div className="flex flex-col">
                  {activeMessages.map((msg, idx) => {
                    const prev = idx > 0 ? activeMessages[idx - 1] : null;
                    const next =
                      idx < activeMessages.length - 1
                        ? activeMessages[idx + 1]
                        : null;

                    const msgDate = new Date(msg.created_at);
                    const prevDate = prev ? new Date(prev.created_at) : null;
                    const nextDate = next ? new Date(next.created_at) : null;

                    const showDateDivider =
                      !prevDate || !isSameDay(msgDate, prevDate);

                    const isFirstInGroup =
                      showDateDivider ||
                      !prev ||
                      prev.user_id !== msg.user_id ||
                      msgDate.getTime() - prevDate!.getTime() >= GROUP_WINDOW_MS;

                    const isLastInGroup =
                      !next ||
                      !isSameDay(msgDate, nextDate!) ||
                      next.user_id !== msg.user_id ||
                      nextDate!.getTime() - msgDate.getTime() >= GROUP_WINDOW_MS;

                    const author = profileMap.get(msg.user_id);
                    const authorName = getDisplayName(author);
                    const authorColor = author?.avatar_color || "#0A84FF";
                    const isOwn = msg.user_id === profile.id;
                    const sharedFeedSnapshot = msg.feed_post_snapshot ?? null;
                    const isFeedShare =
                      msg.attachment_type === "feed_post" ||
                      Boolean(sharedFeedSnapshot) ||
                      Boolean(msg.feed_post_id);
                    const isEditing = editingMessageId === msg.id;
                    const isConfirmingDelete = confirmDeleteId === msg.id;
                    const bubbleAccent =
                      isOwn && activeChannel?.accent_color
                        ? activeChannel.accent_color
                        : null;
                    const bubbleTextColor = bubbleAccent
                      ? getBubbleTextColor(bubbleAccent)
                      : "#ffffff";
                    const reactionPills = groupReactions(
                      reactionsByMessage[msg.id] ?? [],
                      profile.id
                    );
                    const isPickerPinned = openReactionPickerId === msg.id;

                    return (
                      <div key={msg.id}>
                        {showDateDivider && (
                          <div className="my-5 flex items-center justify-center">
                            <span className="rounded-full border border-subtle bg-elevated px-3 py-0.5 text-[11px] font-medium text-muted">
                              {formatDateDivider(msg.created_at)}
                            </span>
                          </div>
                        )}

                        <div
                          data-message-id={msg.id}
                          className={`group flex flex-col ${
                            isOwn ? "items-end" : "items-start"
                          } ${isFirstInGroup ? "mt-3.5" : "mt-1"} ${
                            highlightedMessageId === msg.id
                              ? "rounded-2xl ring-2 ring-accent/40 ring-offset-2 ring-offset-chat"
                              : ""
                          } transition-shadow`}
                        >
                          {/* Subtle sender label above received bubble group */}
                          {!isOwn && isFirstInGroup && (
                            <span className="mb-1 ml-12 text-[11px] font-medium text-muted">
                              {authorName}
                            </span>
                          )}

                          <div
                            className={`relative flex max-w-[82%] items-end gap-2 sm:max-w-[72%] ${
                              isOwn ? "flex-row-reverse" : "flex-row"
                            }`}
                          >
                            {/* Avatar on the last bubble of a received group */}
                            {!isOwn && (
                              <div className="w-10 shrink-0">
                                {isLastInGroup && (
                                  <Avatar
                                    name={authorName}
                                    color={authorColor}
                                    src={author?.avatar_url}
                                    size="md"
                                  />
                                )}
                              </div>
                            )}

                            {/* Bubble or Inline Editor */}
                            {isEditing ? (
                              <div className="w-full min-w-[220px] sm:min-w-[300px]">
                                <textarea
                                  autoFocus
                                  rows={2}
                                  value={editingContent}
                                  onChange={(e) =>
                                    setEditingContent(e.target.value)
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" && !e.shiftKey) {
                                      e.preventDefault();
                                      handleSaveEdit(msg.id);
                                    } else if (e.key === "Escape") {
                                      setEditingMessageId(null);
                                    }
                                  }}
                                  className="w-full resize-none rounded-2xl border border-accent bg-input px-3.5 py-2 text-[15px] text-primary outline-none"
                                />
                                <p className="mt-1 text-[11px] text-muted">
                                  escape to{" "}
                                  <button
                                    type="button"
                                    onClick={() => setEditingMessageId(null)}
                                    className="text-accent hover:underline"
                                  >
                                    cancel
                                  </button>{" "}
                                  • enter to{" "}
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEdit(msg.id)}
                                    className="text-accent hover:underline"
                                  >
                                    save
                                  </button>
                                </p>
                              </div>
                            ) : (
                              <div
                                className={`flex min-w-0 flex-col ${
                                  isOwn ? "items-end" : "items-start"
                                }`}
                              >
                                {/* Reply preview (quoted message) */}
                                {msg.reply_to_id &&
                                  (() => {
                                    const replied = msg.reply_to;
                                    const repliedAuthor = replied
                                      ? profileMap.get(replied.user_id)
                                      : undefined;
                                    const repliedName = repliedAuthor
                                      ? getDisplayName(repliedAuthor)
                                      : "Unknown";
                                    const repliedSnippet = replied
                                      ? replied.content.trim() ||
                                        (replied.attachment_type === "image"
                                          ? "Photo"
                                          : replied.attachment_type === "video"
                                            ? "Video"
                                            : replied.attachment_type ===
                                                "feed_post"
                                              ? "Shared post"
                                              : "Message")
                                      : "Original message unavailable";
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => scrollToMessage(msg.reply_to_id!)}
                                        className={`group/reply mb-1 flex max-w-full items-center gap-2 rounded-xl border border-strong/80 bg-panel/70 px-2.5 py-1.5 text-left text-[11px] text-secondary shadow-sm backdrop-blur-md transition hover:bg-hover-strong hover:text-primary ${
                                          isOwn ? "self-end" : "self-start"
                                        }`}
                                        title="Jump to original message"
                                      >
                                        <span
                                          className={`inline-block h-6 w-1 shrink-0 rounded-full ${
                                            isOwn ? "bg-accent/70" : "bg-muted/60"
                                          }`}
                                        />
                                        <span className="min-w-0 flex-1">
                                          <span className="block truncate font-semibold text-primary/90">
                                            {replied ? `Replying to ${repliedName}` : "Reply"}
                                          </span>
                                          <span className="block truncate text-muted group-hover/reply:text-secondary">
                                            {repliedSnippet}
                                          </span>
                                        </span>
                                      </button>
                                    );
                                  })()}
                                <div className="relative">
                                  {(() => {
                                  const hasMedia =
                                    !isFeedShare && Boolean(msg.attachment_url);
                                  const hasText =
                                    !isFeedShare &&
                                    msg.content.trim().length > 0;
                                  const mediaOnly =
                                    isFeedShare || (hasMedia && !hasText);

                                  return (
                                    <div
                                      style={
                                        bubbleAccent && !mediaOnly ? { backgroundColor: bubbleAccent, color: bubbleTextColor } : undefined
                                      }
                                      className={`overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.22)] ring-1 ring-black/10 dark:ring-white/10 ${
                                        mediaOnly ? "p-0 bg-transparent dark:bg-none"
                                          : hasMedia
                                            ? "p-1.5"
                                            : "px-4 py-2"
                                      } text-[15px] leading-[1.35rem] ${
                                        isOwn
                                          ? bubbleAccent
                                            ? "rounded-2xl rounded-br-sm"
                                            : "rounded-2xl rounded-br-sm bg-bubble-out text-white dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep"
                                          : "rounded-2xl rounded-bl-sm bg-bubble-in text-primary"
                                      }`}
                                    >
                                      {isFeedShare &&
                                        (sharedFeedSnapshot ? (
                                          <FeedPostPreviewCard
                                            snapshot={sharedFeedSnapshot}
                                            imageUrl={msg.attachment_url}
                                            profileMap={profileMap}
                                            onOpenImage={(url, alt) =>
                                              setLightboxImage({ url, alt })
                                            }
                                          />
                                        ) : (
                                          <div className="w-[min(78vw,300px)] rounded-2xl border border-strong bg-panel p-3 text-left text-xs text-muted">
                                            Shared feed post preview is unavailable.
                                          </div>
                                        ))}

                                      {!isFeedShare &&
                                        msg.attachment_url &&
                                        msg.attachment_type === "image" && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setLightboxImage({
                                                url: msg.attachment_url!,
                                                alt: hasText
                                                  ? msg.content
                                                  : `Image from ${authorName}`,
                                              })
                                            }
                                            className="group/img relative block overflow-hidden rounded-xl focus:outline-none focus:ring-2 focus:ring-accent/40"
                                            title="Click to view full size"
                                          >
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                              src={msg.attachment_url}
                                              alt={
                                                hasText
                                                  ? msg.content
                                                  : `Image from ${authorName}`
                                              }
                                              loading="lazy"
                                              onLoad={() => {
                                                if (isNearBottomRef.current) {
                                                  scrollToBottom(false);
                                                }
                                              }}
                                              className="block max-h-[360px] w-auto max-w-full rounded-xl object-cover transition duration-150 group-hover/img:brightness-95 sm:max-w-[340px]"
                                            />
                                          </button>
                                        )}

                                      {!isFeedShare &&
                                        msg.attachment_url &&
                                        msg.attachment_type === "video" && (
                                          <video
                                            controls
                                            playsInline
                                            preload="metadata"
                                            src={msg.attachment_url}
                                            className="block max-h-[360px] w-full max-w-full rounded-xl bg-black sm:max-w-[360px]"
                                          />
                                        )}

                                      {hasText && (
                                        <p
                                          className={`whitespace-pre-wrap break-words ${
                                            hasMedia ? "px-2.5 pb-1 pt-2" : ""
                                          }`}
                                        >
                                          {msg.content}
                                        </p>
                                      )}

                                      {msg.updated_at && (
                                        <span
                                          className={`mt-0.5 block text-[10px] ${
                                            hasMedia ? "px-2.5 pb-0.5" : ""
                                          } ${
                                            bubbleAccent
                                              ? "opacity-70"
                                              : isOwn
                                                ? "text-white/70"
                                                : "text-muted"
                                          }`}
                                        >
                                          edited
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}

                                {/* Hover Actions */}
                                <div
                                  className={`absolute top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded-full border border-strong bg-panel px-1 py-0.5 shadow-lg backdrop-blur-md group-hover:flex ${
                                    isOwn ? "-left-2 -translate-x-full" : "-right-2 translate-x-full"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    title="Reply"
                                    aria-label="Reply to message"
                                    onClick={() => {
                                      setReplyingTo(msg);
                                      setConfirmDeleteId(null);
                                      setOpenReactionPickerId(null);
                                      setTimeout(() => composerRef.current?.focus(), 40);
                                    }}
                                    className="rounded-full p-1 text-secondary transition hover:bg-hover-strong hover:text-primary"
                                  >
                                    <Reply className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title={
                                      isFeedShare
                                        ? "Copy post text"
                                        : msg.content.trim()
                                          ? "Copy text"
                                          : "Copy media link"
                                    }
                                    onClick={async () => {
                                      try {
                                        await navigator.clipboard.writeText(
                                          isFeedShare
                                            ? sharedFeedSnapshot?.content.trim() ||
                                                "Shared from Feed"
                                            : msg.content.trim() ||
                                                msg.attachment_url ||
                                                ""
                                        );
                                        setCopiedMessageId(msg.id);
                                        setTimeout(
                                          () => setCopiedMessageId(null),
                                          1400
                                        );
                                      } catch {
                                        // ignore
                                      }
                                    }}
                                    className="rounded-full p-1 text-secondary transition hover:bg-hover-strong hover:text-primary"
                                  >
                                    {copiedMessageId === msg.id ? (
                                      <Check className="h-3.5 w-3.5 text-online" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    title="React"
                                    aria-label="Add reaction"
                                    onClick={() =>
                                      setOpenReactionPickerId((prev) =>
                                        prev === msg.id ? null : msg.id
                                      )
                                    }
                                    className={`rounded-full p-1 transition hover:bg-hover-strong ${
                                      isPickerPinned
                                        ? "text-accent"
                                        : "text-secondary hover:text-primary"
                                    }`}
                                  >
                                    <Smile className="h-3.5 w-3.5" />
                                  </button>
                                  {(isOwn || isAdmin) && (
                                    <>
                                      {isOwn && !isFeedShare && (
                                        <button
                                          type="button"
                                          title="Edit"
                                          onClick={() => {
                                            setEditingMessageId(msg.id);
                                            setEditingContent(msg.content);
                                            setConfirmDeleteId(null);
                                          }}
                                          className="rounded-full p-1 text-secondary transition hover:bg-hover-strong hover:text-primary"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        title="Delete"
                                        onClick={() => setConfirmDeleteId(msg.id)}
                                        className="rounded-full p-1 text-secondary transition hover:bg-danger/20 hover:text-danger-text"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>

                                {/* Floating emoji tapback picker on message hover */}
                                <div
                                  className={`absolute bottom-full z-10 pb-1.5 transition duration-150 ${
                                    isOwn ? "right-0" : "left-0"
                                  } ${
                                    isPickerPinned
                                      ? "pointer-events-auto opacity-100"
                                      : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
                                  }`}
                                >
                                  <div className="flex items-center gap-0.5 rounded-full border border-strong bg-panel px-1.5 py-1 shadow-lg backdrop-blur-md">
                                    {TAPBACK_EMOJIS.map((emoji) => {
                                      const reacted = reactionPills.some(
                                        (r) => r.emoji === emoji && r.mine
                                      );
                                      return (
                                        <button
                                          key={emoji}
                                          type="button"
                                          title={`React with ${emoji}`}
                                          aria-label={`React with ${emoji}`}
                                          aria-pressed={reacted}
                                          onClick={() =>
                                            void handleToggleReaction(
                                              msg.id,
                                              emoji
                                            )
                                          }
                                          className={`flex h-8 w-8 items-center justify-center rounded-full text-[20px] leading-none transition hover:scale-110 hover:bg-hover-strong ${
                                            reacted
                                              ? "bg-active ring-1 ring-accent/40"
                                              : ""
                                          }`}
                                        >
                                          {emoji}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>

                              {/* Reaction pill badges underneath the bubble */}
                              {reactionPills.length > 0 && (
                                <div
                                  className={`mt-1 flex flex-wrap gap-1 ${
                                    isOwn ? "justify-end" : "justify-start"
                                  }`}
                                >
                                  {reactionPills.map((pill) => (
                                    <button
                                      key={pill.emoji}
                                      type="button"
                                      title={
                                        pill.mine
                                          ? "Remove your reaction"
                                          : "React with this emoji"
                                      }
                                      onClick={() =>
                                        void handleToggleReaction(
                                          msg.id,
                                          pill.emoji
                                        )
                                      }
                                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium shadow-sm backdrop-blur-md transition hover:brightness-110 ${
                                        pill.mine
                                          ? "border-accent/50 bg-active text-accent"
                                          : "border-strong bg-panel/90 text-secondary"
                                      }`}
                                    >
                                      <span className="text-[15px] leading-none">
                                        {pill.emoji}
                                      </span>
                                      <span>{pill.count}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                            )}


                          </div>
                          {/* Delete confirmation */}
                          {isConfirmingDelete && (
                            <div className="mt-1.5 inline-flex items-center gap-2 rounded-full border border-strong bg-elevated px-3 py-1 text-xs shadow-lg">
                              <span className="text-body">
                                Delete message?
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteMessage(msg.id)}
                                className="rounded-full bg-danger px-2.5 py-0.5 font-medium text-white hover:bg-danger-hover"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-muted hover:text-primary"
                              >
                                Cancel
                              </button>
                            </div>
                          )}

                          {/* Subtle timestamp at the end of a bubble group */}
                          {isLastInGroup && (
                            <time
                              dateTime={msg.created_at}
                              className={`mt-1 text-xs font-medium text-secondary ${
                                isOwn ? "mr-1" : "ml-12"
                              }`}
                            >
                              {formatCompactTime(msg.created_at)}
                            </time>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Jump to latest button */}
        {showJumpButton && (
          <div className="pointer-events-none absolute bottom-24 left-0 right-0 z-20 flex justify-center">
            <button
              type="button"
              onClick={() => scrollToBottom(true)}
              className="pointer-events-auto rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-white shadow-lg shadow-accent/30 transition hover:bg-accent-deep"
            >
              New messages ↓
            </button>
          </div>
        )}

        {/* Floating Rounded Pill Input Bar */}
        <div className="safe-bottom pointer-events-none absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-chat via-chat/85 to-transparent px-3 pb-3 pt-4 sm:px-6 sm:pb-5">
          <div className="pointer-events-auto mx-auto w-full max-w-3xl">
            {/* Typing indicator */}
            {typingNames.length > 0 && (
              <div className="mb-1.5 flex items-center gap-2 px-4 text-[11px] text-muted">
                <span className="inline-flex gap-0.5 rounded-full bg-bubble-in px-2 py-1">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted [animation-delay:-0.2s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted [animation-delay:-0.1s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" />
                </span>
                <span>
                  <strong className="font-medium text-body">
                    {typingNames.length === 1
                      ? typingNames[0]
                      : typingNames.length === 2
                        ? `${typingNames[0]} and ${typingNames[1]}`
                        : "Several friends"}
                  </strong>{" "}
                  {typingNames.length === 1 ? "is" : "are"} typing...
                </span>
              </div>
            )}

            {/* Replying-to banner */}
            {replyingTo && activeChannel && (
              <div className="mb-2 flex items-center gap-3 rounded-2xl border border-strong bg-panel/80 px-3 py-2 shadow-panel backdrop-blur-xl">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-accent">
                    <Reply className="h-3 w-3 shrink-0" />
                    <span className="truncate">
                      Replying to {getDisplayName(profileMap.get(replyingTo.user_id))}
                    </span>
                  </p>
                  <p className="mt-0.5 truncate text-xs text-secondary">
                    {replyingTo.content.trim() ||
                      (replyingTo.attachment_type === "image"
                        ? "Photo"
                        : replyingTo.attachment_type === "video"
                          ? "Video"
                          : replyingTo.attachment_type === "feed_post"
                            ? "Shared post"
                            : "Message")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  aria-label="Cancel reply"
                  title="Cancel reply"
                  className="shrink-0 rounded-full p-1.5 text-muted transition hover:bg-hover-strong hover:text-primary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Pending Media Attachment Preview */}
            {pendingAttachment && (
              <div className="mb-2 flex items-center gap-3 rounded-2xl border border-strong bg-panel p-2 pr-3 shadow-panel backdrop-blur-md">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-black">
                  {pendingAttachment.type === "image" ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={pendingAttachment.previewUrl}
                      alt={pendingAttachment.file.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <video
                      src={pendingAttachment.previewUrl}
                      muted
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-cover"
                    />
                  )}
                  {uploadingMedia && (
                    <div className="absolute inset-0 flex items-center justify-center bg-overlay">
                      <Loader2 className="h-5 w-5 animate-spin text-accent" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-primary">
                    {pendingAttachment.file.name}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                    <span className="rounded bg-hover-strong px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-secondary">
                      {pendingAttachment.file.type === "image/gif"
                        ? "GIF"
                        : pendingAttachment.type}
                    </span>
                    <span>{formatFileSize(pendingAttachment.file.size)}</span>
                    {uploadingMedia && (
                      <span className="text-accent-soft">Uploading...</span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={clearPendingAttachment}
                  aria-label="Remove attachment"
                  title="Remove attachment"
                  className="rounded-full p-1.5 text-muted transition hover:bg-hover-strong hover:text-primary disabled:opacity-40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <form
              onSubmit={handleSendMessage}
              className="flex items-end gap-2 rounded-full border border-strong bg-input py-1.5 pl-2 pr-1.5 shadow-panel backdrop-blur-md transition focus-within:border-accent/60"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPT_MEDIA_STRING}
                onChange={handleFileInputChange}
                className="hidden"
                aria-hidden="true"
                tabIndex={-1}
              />
              <button
                type="button"
                disabled={!activeChannel || sending || uploadingMedia}
                onClick={() => fileInputRef.current?.click()}
                title="Attach image, GIF, or video (max 20 MB)"
                aria-label="Attach image, GIF, or video"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-secondary transition hover:bg-hover-strong hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Paperclip className="h-4 w-4" />
              </button>
              <textarea
                ref={composerRef}
                rows={1}
                maxLength={2000}
                disabled={!activeChannel}
                value={composerText}
                onChange={(e) => {
                  setComposerText(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
                  if (e.target.value.trim()) broadcastTyping();
                }}
                onPaste={handleComposerPaste}
                onKeyDown={handleComposerKeyDown}
                placeholder={
                  activeChannel
                    ? pendingAttachment
                      ? "Add a caption (optional)..."
                      : `Message #${activeChannel.name}`
                    : "Select a room"
                }
                className="nerv-scroll-thin max-h-36 flex-1 resize-none bg-transparent py-1.5 text-[15px] leading-6 text-primary placeholder-faint outline-none disabled:opacity-50"
              />
              {composerText.length > 1800 && (
                <span className="pb-2 text-[11px] font-mono text-warning">
                  {2000 - composerText.length}
                </span>
              )}
              <button
                type="submit"
                disabled={
                  (!composerText.trim() && !pendingAttachment) ||
                  sending ||
                  uploadingMedia ||
                  !activeChannel
                }
                aria-label="Send message"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep text-white shadow-md shadow-accent/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-hover-strong disabled:from-hover-strong disabled:to-hover-strong disabled:text-faint disabled:shadow-none"
              >
                {sending || uploadingMedia ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
                )}
              </button>
            </form>
          </div>
        </div>
        </div>

        {/* Feed View */}
        <div
          className={`relative min-h-0 flex-1 flex-col overflow-hidden ${
            viewMode === "feed" ? "flex" : "hidden"
          }`}
        >
          <FeedView
            profile={profile}
            profileMap={profileMap}
            isAdmin={isAdmin}
            channels={channels}
            showToast={showToast}
            onOpenMobileMenu={() => setMobileSidebarOpen(true)}
            onSharePostToChannel={handleShareFeedPostToChannel}
          />
        </div>
        {/* Screen Share Theater Overlay Host */}
        <div
          ref={setScreenShareHost}
          className="pointer-events-none absolute inset-0 z-30"
        />
      </main>

      {/* iMessage-style Room Info & Members Sheet */}
      <RoomInfoSheet
        isOpen={roomInfoOpen}
        onClose={() => setRoomInfoOpen(false)}
        channelName={activeChannel?.name ?? null}
        channelTopic={activeChannel?.topic ?? null}
        serverBannerUrl={serverSettings.banner_url}
        onlineMembers={onlineMembers}
        offlineMembers={offlineMembers}
        currentUserId={profile.id}
        isAdmin={isAdmin}
        voiceChannelNameByUserId={voiceChannelNameByUserId}
        selectedMemberId={activeProfileCardMember?.id ?? null}
        onSelectMember={(member) => setSelectedProfileMember(member)}
        onAdminRename={(member) => {
          setRoomInfoOpen(false);
          setMemberToRename(member);
          setMemberNicknameValue(getDisplayName(member));
        }}
        onAdminKick={(member) => {
          setRoomInfoOpen(false);
          setMemberToKick(member);
        }}
        onAdminToggleRole={(member) => void handleToggleMemberRole(member)}
        onCopyInvite={handleCopyInvite}
        inviteCopied={inviteCopied}
        suppressEscape={Boolean(activeProfileCardMember)}
      />

      {/* Full-Bleed Member Profile Card */}
      {activeProfileCardMember && (
        <MemberProfileCard
          member={activeProfileCardMember}
          isOnline={onlineUserIds.has(activeProfileCardMember.id)}
          isSelf={activeProfileCardMember.id === profile.id}
          isViewerAdmin={isAdmin}
          voiceChannelName={
            voiceChannelNameByUserId.get(activeProfileCardMember.id) ?? null
          }
          onClose={() => setSelectedProfileMember(null)}
          onEditOwnProfile={() => {
            setRoomInfoOpen(false);
            setShowProfileModal(true);
          }}
          onAdminRename={(member) => {
            setRoomInfoOpen(false);
            setMemberToRename(member);
            setMemberNicknameValue(getDisplayName(member));
          }}
          onAdminKick={(member) => {
            setRoomInfoOpen(false);
            setMemberToKick(member);
          }}
          onAdminToggleRole={(member) => void handleToggleMemberRole(member)}
        />
      )}

      {/* Modals */}
      {showCreateChannel !== null && (
        <CreateChannelModal
          defaultCategory={showCreateChannel.category}
          defaultType={showCreateChannel.type}
          categories={categoryNames}
          onClose={() => setShowCreateChannel(null)}
          onCreate={handleCreateChannel}
        />
      )}

      {channelToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !deletingChannel) {
              setChannelToDelete(null);
            }
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-strong bg-elevated p-5 shadow-2xl">
            <h2 className="text-base font-bold text-primary">
              Delete{" "}
              {channelToDelete.type === "voice"
                ? channelToDelete.name
                : `#${channelToDelete.name}`}
              ?
            </h2>
            <p className="mt-1.5 text-xs text-secondary">
              This will permanently remove the room and all of its messages.
              This action cannot be undone.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingChannel}
                onClick={() => setChannelToDelete(null)}
                className="rounded-full px-4 py-1.5 text-xs font-medium text-secondary transition hover:text-primary disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingChannel}
                onClick={() => void handleConfirmDeleteChannel()}
                className="inline-flex items-center gap-1.5 rounded-full bg-danger px-4 py-1.5 text-xs font-medium text-white transition hover:bg-danger-hover disabled:opacity-50"
              >
                {deletingChannel && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete Room
              </button>
            </div>
          </div>
        </div>
      )}

      {categoryToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !deletingCategory) {
              setCategoryToDelete(null);
            }
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-strong bg-elevated p-5 shadow-2xl">
            <h2 className="text-base font-bold text-primary">
              Delete group “{categoryToDelete}”?
            </h2>
            <p className="mt-1.5 text-xs text-secondary">
              Its rooms will be moved to <span className="font-semibold text-primary">HANGOUT</span>. Rooms and messages won&apos;t be deleted.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingCategory}
                onClick={() => setCategoryToDelete(null)}
                className="rounded-full px-4 py-1.5 text-xs font-medium text-secondary transition hover:text-primary disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingCategory}
                onClick={() => void handleConfirmDeleteCategory()}
                className="inline-flex items-center gap-1.5 rounded-full bg-danger px-4 py-1.5 text-xs font-medium text-white transition hover:bg-danger-hover disabled:opacity-50"
              >
                {deletingCategory && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete Group
              </button>
            </div>
          </div>
        </div>
      )}

      {memberToRename && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingMemberRename) {
              setMemberToRename(null);
            }
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-strong bg-elevated p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-primary">
                  Change Display Name
                </h2>
                <p className="text-xs text-muted">
                  @{memberToRename.username}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMemberToRename(null)}
                aria-label="Close modal"
                className="rounded-full p-1 text-muted hover:bg-hover-strong hover:text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAdminRenameMember} className="space-y-4">
              <input
                type="text"
                autoFocus
                maxLength={32}
                value={memberNicknameValue}
                onChange={(e) => setMemberNicknameValue(e.target.value)}
                placeholder="Display name or nickname"
                className="w-full rounded-xl border border-subtle bg-chat px-3.5 py-2.5 text-sm text-primary placeholder-faint outline-none transition focus:border-accent"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingMemberRename}
                  onClick={() => setMemberToRename(null)}
                  className="rounded-full px-4 py-1.5 text-xs font-medium text-secondary transition hover:text-primary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMemberRename || !memberNicknameValue.trim()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-accent dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep px-4 py-1.5 text-xs font-medium text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  {savingMemberRename && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Save Name
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {memberToKick && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !kickingMember) {
              setMemberToKick(null);
            }
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-strong bg-elevated p-5 shadow-2xl">
            <h2 className="text-base font-bold text-primary">
              Remove {getDisplayName(memberToKick)}?
            </h2>
            <p className="mt-1.5 text-xs text-secondary">
              This will kick{" "}
              <span className="font-medium text-primary">
                @{memberToKick.username}
              </span>{" "}
              and remove their profile from the server database.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={kickingMember}
                onClick={() => setMemberToKick(null)}
                className="rounded-full px-4 py-1.5 text-xs font-medium text-secondary transition hover:text-primary disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={kickingMember}
                onClick={() => void handleAdminKickMember()}
                className="inline-flex items-center gap-1.5 rounded-full bg-danger px-4 py-1.5 text-xs font-medium text-white transition hover:bg-danger-hover disabled:opacity-50"
              >
                {kickingMember && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Remove Member
              </button>
            </div>
          </div>
        </div>
      )}

      {showProfileModal && (
        <ProfileModal
          profile={profile}
          email={userEmail}
          onClose={() => setShowProfileModal(false)}
          onSave={handleSaveProfile}
          onSignOut={onSignOut}
        />
      )}

      {showServerSettings && isAdmin && (
        <ServerSettingsModal
          settings={serverSettings}
          adminId={profile.id}
          onClose={() => setShowServerSettings(false)}
          onSave={handleSaveServerSettings}
        />
      )}

      {showInstallTip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowInstallTip(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-strong bg-elevated p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-primary">
                Install [NERV] as an App
              </h2>
              <button
                type="button"
                onClick={() => setShowInstallTip(false)}
                className="rounded-full p-1 text-muted hover:bg-hover-strong hover:text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="space-y-2.5 text-sm text-secondary">
              <li>
                <strong className="text-primary">Chrome / Edge:</strong> Click
                the install icon in the address bar (or menu → Install [NERV]).
              </li>
              <li>
                <strong className="text-primary">iPhone / iPad Safari:</strong>{" "}
                Tap <span className="text-primary">Share</span> →{" "}
                <span className="text-primary">Add to Home Screen</span>.
              </li>
              <li>
                <strong className="text-primary">Android Chrome:</strong> Tap
                the menu (⋮) →{" "}
                <span className="text-primary">Add to Home screen</span>.
              </li>
            </ul>
            <button
              type="button"
              onClick={() => setShowInstallTip(false)}
              className="mt-4 w-full rounded-full bg-accent py-2 text-sm font-medium text-white hover:bg-accent-deep"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Full-size Image / GIF Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-md"
          onClick={() => setLightboxImage(null)}
        >
          <div className="fixed right-4 top-4 z-50 flex items-center gap-2">
            <a
              href={lightboxImage.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              title="Open original"
              aria-label="Open original image"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-strong bg-elevated/90 text-primary transition hover:bg-hover-strong"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              title="Close"
              aria-label="Close image preview"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-strong bg-elevated/90 text-primary transition hover:bg-hover-strong"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxImage.url}
            alt={lightboxImage.alt}
            loading="lazy"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-24 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-full border px-4 py-2 text-center text-xs font-medium shadow-xl backdrop-blur-md ${
            toast.tone === "error"
              ? "border-danger/40 bg-danger-soft text-danger-text"
              : "border-strong bg-panel text-primary"
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
