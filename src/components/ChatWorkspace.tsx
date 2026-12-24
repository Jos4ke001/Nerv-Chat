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
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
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
  Paperclip,
  Pencil,
  Plus,
  Settings,
  Trash2,
  Users,
  UserX,
  Volume2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  Channel,
  ChatMessage,
  PresenceMember,
  Profile,
} from "@/types/chat";
import {
  ACCEPT_MEDIA_STRING,
  formatCompactTime,
  formatDateDivider,
  formatFileSize,
  getDisplayName,
  getMediaExtension,
  isSameDay,
  slugifyChannelName,
  validateMediaFile,
  type MediaAttachmentType,
} from "@/lib/utils";
import { Avatar } from "./Avatar";
import { CreateChannelModal } from "./CreateChannelModal";
import { RoomInfoSheet } from "./RoomInfoSheet";
import { MemberProfileCard } from "./MemberProfileCard";
import { ProfileModal } from "./ProfileModal";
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

export function ChatWorkspace({
  initialProfile,
  userEmail,
  onSignOut,
  onProfileUpdated,
}: ChatWorkspaceProps) {
  const supabase = useMemo(() => createClient(), []);
  const profile = initialProfile;

  const [profiles, setProfiles] = useState<Profile[]>([initialProfile]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [activeVoiceChannelId, setActiveVoiceChannelId] = useState<
    string | null
  >(null);
  const [messagesByChannel, setMessagesByChannel] = useState<
    Record<string, ChatMessage[]>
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

  // Admin: channel management
  const [renamingChannelId, setRenamingChannelId] = useState<string | null>(
    null
  );
  const [renameChannelValue, setRenameChannelValue] = useState("");
  const [savingChannelRename, setSavingChannelRename] = useState(false);
  const [channelToDelete, setChannelToDelete] = useState<Channel | null>(null);
  const [deletingChannel, setDeletingChannel] = useState(false);

  // Admin: member management
  const [openMemberMenuId, setOpenMemberMenuId] = useState<string | null>(null);
  const [memberToRename, setMemberToRename] = useState<Profile | null>(null);
  const [memberNicknameValue, setMemberNicknameValue] = useState("");
  const [savingMemberRename, setSavingMemberRename] = useState(false);
  const [memberToKick, setMemberToKick] = useState<Profile | null>(null);
  const [kickingMember, setKickingMember] = useState(false);
  const [showInstallTip, setShowInstallTip] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [showJumpButton, setShowJumpButton] = useState(false);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const isStandalone = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneSnapshot,
    getServerStandaloneSnapshot
  );

  const activeChannelIdRef = useRef<string | null>(null);
  const activeVoiceChannelIdRef = useRef<string | null>(null);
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
      const [channelsRes, profilesRes] = await Promise.all([
        supabase
          .from("channels")
          .select("*")
          .order("category", { ascending: true })
          .order("created_at", { ascending: true }),
        supabase
          .from("profiles")
          .select("*")
          .order("username", { ascending: true }),
      ]);

      if (!active) return;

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
        const textChannels = list.filter((c) => c.type !== "voice");
        if (textChannels.length > 0) {
          const general = textChannels.find((c) => c.name === "general");
          setActiveChannelId((prev) => prev ?? (general ?? textChannels[0]).id);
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
      setMessagesByChannel((prev) => ({
        ...prev,
        [channelId]: ordered,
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
            return {
              ...prev,
              [incoming.channel_id]: [...existing, incoming],
            };
          });

          if (incoming.channel_id === activeChannelIdRef.current) {
            if (isNearBottomRef.current || incoming.user_id === profile.id) {
              requestAnimationFrame(() => scrollToBottom(true));
            } else {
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
      .subscribe(async (status: string) => {
        if (status === "SUBSCRIBED") {
          globalChannelSubscribedRef.current = true;
          const currentProfile = profileRef.current;
          await globalChannel.track({
            user_id: currentProfile.id,
            username: currentProfile.username,
            display_name: getDisplayName(currentProfile),
            avatar_color: currentProfile.avatar_color,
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
  }, [supabase, profile.id, onProfileUpdated, scrollToBottom]);

  // Sync active voice channel presence whenever the user joins/leaves/updates profile
  useEffect(() => {
    if (!globalChannelSubscribedRef.current || !globalChannelRef.current) return;
    globalChannelRef.current.track({
      user_id: profile.id,
      username: profile.username,
      display_name: getDisplayName(profile),
      avatar_color: profile.avatar_color,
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
      const ext = getMediaExtension(attachment.file);
      const uniqueId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      uploadedPath = `${profile.id}/${activeChannelId}/${uniqueId}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("chat-media")
        .upload(uploadedPath, attachment.file, {
          contentType: attachment.file.type,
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
      const inserted = data as ChatMessage;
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
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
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
    setConfirmDeleteId(null);
  };

  // Create channel
  const handleCreateChannel = async (input: {
    name: string;
    topic: string;
    category: string;
    type: "text" | "voice";
  }): Promise<string | null> => {
    const { data, error } = await supabase
      .from("channels")
      .insert({
        name: input.name,
        topic: input.topic || null,
        category: input.category,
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
    avatar_url: string | null;
    banner_url: string | null;
  }): Promise<string | null> => {
    const { data, error } = await supabase
      .from("profiles")
      .update({
        display_name: updates.display_name,
        avatar_color: updates.avatar_color,
        bio: updates.bio || null,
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

  // Grouped text channels by category, and separate voice channels
  const { groupedTextChannels, voiceChannels } = useMemo(() => {
    const groups = new Map<string, Channel[]>();
    const voice: Channel[] = [];
    for (const ch of channels) {
      if (ch.type === "voice") {
        voice.push(ch);
        continue;
      }
      const cat = ch.category || "ROOMS";
      const arr = groups.get(cat) ?? [];
      arr.push(ch);
      groups.set(cat, arr);
    }
    return {
      groupedTextChannels: Array.from(groups.entries()),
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
      setUnreadChannels((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
    setActiveChannelId(id);
    setMobileSidebarOpen(false);
    setTimeout(() => composerRef.current?.focus(), 60);
  };

  // Joining a voice channel never changes the active text channel
  const handleJoinVoiceChannel = (id: string) => {
    setActiveVoiceChannelId(id);
    setMobileSidebarOpen(false);
  };

  const renderChannelRow = (ch: Channel) => {
    const isVoice = ch.type === "voice";
    const isActive = isVoice
      ? ch.id === activeVoiceChannelId
      : ch.id === activeChannelId;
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
            className="flex items-center gap-1 rounded-xl border border-[#0A84FF]/60 bg-[#0D0D0F] px-2.5 py-1.5"
          >
            <ChannelIcon className="h-4 w-4 shrink-0 text-[#0A84FF]" />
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
              className="min-w-0 flex-1 bg-transparent text-sm text-[#F5F5F7] outline-none"
            />
            <button
              type="submit"
              disabled={savingChannelRename}
              title="Save name"
              aria-label="Save room name"
              className="rounded-full p-1 text-[#30D158] transition hover:bg-white/[0.08]"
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
              className="rounded-full p-1 text-[#8E8E93] transition hover:bg-white/[0.08] hover:text-[#F5F5F7]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </form>
        ) : (
          <div
            className={`group flex w-full items-center justify-between gap-1 rounded-xl pr-1.5 transition ${
              isActive
                ? isVoice
                  ? "bg-[#30D158]/15 font-semibold text-[#F5F5F7] ring-1 ring-[#30D158]/35"
                  : "bg-[#0A84FF]/18 font-semibold text-[#F5F5F7] ring-1 ring-[#0A84FF]/30"
                : hasUnread
                  ? "font-semibold text-[#F5F5F7] hover:bg-white/[0.06]"
                  : "text-[#AEAEB2] hover:bg-white/[0.05] hover:text-[#F5F5F7]"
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
                      ? "text-[#30D158]"
                      : "text-[#0A84FF]"
                    : "text-[#636366]"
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
                    className="rounded-full p-1 text-[#8E8E93] transition hover:bg-white/[0.1] hover:text-[#F5F5F7]"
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
                    className="rounded-full p-1 text-[#8E8E93] transition hover:bg-[#FF453A]/20 hover:text-[#FF8A82]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              )}
              {hasUnread && !isActive && (
                <span className="mr-1.5 h-2 w-2 shrink-0 rounded-full bg-[#0A84FF]" />
              )}
              {isVoice && voiceParticipants.length > 0 && (
                <span className="mr-1 shrink-0 rounded-full bg-[#30D158]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#30D158]">
                  {voiceParticipants.length}
                </span>
              )}
            </div>
          </div>
        )}

        {isVoice && voiceParticipants.length > 0 && (
          <div className="ml-5 mt-1 space-y-1 border-l border-white/[0.08] pl-2.5">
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
                  className="flex items-center gap-2 rounded-lg px-1.5 py-0.5 text-xs text-[#AEAEB2]"
                >
                  <Avatar
                    name={memberName}
                    color={memberColor}
                    src={memberProfile?.avatar_url}
                    size="xs"
                  />
                  <span className="truncate">
                    {memberName}
                    {member.user_id === profile.id && (
                      <span className="ml-1 text-[10px] text-[#636366]">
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

    return (
      <div
        key={member.id}
        data-member-menu={isMenuOpen ? "true" : undefined}
        className={`group relative flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 transition ${
          isMenuOpen ? "z-50" : ""
        } ${
          isOnline
            ? "hover:bg-white/[0.05]"
            : isMenuOpen
              ? "bg-white/[0.04] opacity-100"
              : "opacity-55 hover:bg-white/[0.04] hover:opacity-80"
        }`}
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
            ringColor="#161618"
          />
          <div className="min-w-0 leading-tight">
            <p
              className={`truncate text-[13px] font-medium ${
                isOnline ? "text-[#F5F5F7]" : "text-[#E5E5EA]"
              }`}
            >
              {displayName}
              {isSelf && (
                <span className="ml-1 text-[11px] font-normal text-[#8E8E93]">
                  (you)
                </span>
              )}
            </p>
            <p
              className={`truncate text-[11px] ${
                bioText
                  ? "text-[#8E8E93]"
                  : isOnline
                    ? "text-[#30D158]"
                    : "text-[#8E8E93]"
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
                className="absolute right-0 top-full z-50 mt-1 w-48 overflow-hidden rounded-xl border border-white/10 bg-[#1C1C1F] p-1 shadow-2xl"
              >
                <button
                  type="button"
                  onClick={() => {
                    setOpenMemberMenuId(null);
                    setMemberToRename(member);
                    setMemberNicknameValue(displayName);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#F5F5F7] transition hover:bg-white/[0.08]"
                >
                  <Pencil className="h-3.5 w-3.5 text-[#0A84FF]" />
                  Change Display Name
                </button>
                {!isSelf && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMemberMenuId(null);
                      setMemberToKick(member);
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

  const sidebarContent = (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-white/[0.08] bg-[#161618]/90 backdrop-blur-xl">
      {/* Sidebar Header: [NERV] */}
      <div className="safe-top flex h-14 shrink-0 items-center justify-between border-b border-white/[0.06] px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-[#0A84FF] to-[#0066CC] shadow-md shadow-[#0A84FF]/25">
            <MessageCircle className="h-4 w-4 text-white" strokeWidth={2.4} />
          </div>
          <span className="truncate font-mono text-[15px] font-bold tracking-wider text-[#F5F5F7]">
            [NERV]
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setShowCreateChannel({ category: "HANGOUT", type: "text" })
            }
            title="New room"
            aria-label="New room"
            className="rounded-full p-1.5 text-[#8E8E93] transition hover:bg-white/[0.08] hover:text-[#F5F5F7]"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleCopyInvite}
            title="Copy invite link"
            aria-label="Copy invite link"
            className="rounded-full p-1.5 text-[#8E8E93] transition hover:bg-white/[0.08] hover:text-[#F5F5F7]"
          >
            {inviteCopied ? (
              <Check className="h-4 w-4 text-[#30D158]" />
            ) : (
              <Link2 className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            aria-label="Close sidebar"
            className="rounded-full p-1.5 text-[#8E8E93] transition hover:bg-white/[0.08] hover:text-[#F5F5F7] md:hidden"
          >
            <X className="h-4 w-4" />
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
                  className="h-9 animate-pulse rounded-xl bg-white/[0.05]"
                />
              ))}
            </div>
          ) : groupedTextChannels.length === 0 && voiceChannels.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3 py-4 text-center text-xs text-[#8E8E93]">
              <p>No rooms yet.</p>
              <button
                type="button"
                onClick={() =>
                  setShowCreateChannel({ category: "HANGOUT", type: "text" })
                }
                className="mt-2.5 rounded-full bg-[#0A84FF] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0071E3]"
              >
                Create #general
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedTextChannels.map(([category, list]) => {
                const collapsed = collapsedCategories.has(category);
                return (
                  <section key={category}>
                    <div className="mb-1.5 flex items-center justify-between px-2">
                      <button
                        type="button"
                        onClick={() => toggleCategory(category)}
                        className="flex min-w-0 flex-1 items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93] transition hover:text-[#F5F5F7]"
                      >
                        {collapsed ? (
                          <ChevronRight className="h-3 w-3 shrink-0" />
                        ) : (
                          <ChevronDown className="h-3 w-3 shrink-0" />
                        )}
                        <span className="truncate">{category}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setShowCreateChannel({ category, type: "text" })
                        }
                        title={`New room in ${category}`}
                        className="rounded-full p-0.5 text-[#8E8E93] transition hover:bg-white/[0.08] hover:text-[#F5F5F7]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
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
                    className="flex min-w-0 flex-1 items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93] transition hover:text-[#F5F5F7]"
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
                    className="rounded-full p-0.5 text-[#8E8E93] transition hover:bg-white/[0.08] hover:text-[#F5F5F7]"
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
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-xs text-[#636366] transition hover:bg-white/[0.04] hover:text-[#AEAEB2]"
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
            </div>
          )}
        </div>

        {/* Online Friends */}
        <section className="border-t border-white/[0.06] pt-4">
          <div className="mb-2 flex items-center justify-between px-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
              Online Friends — {onlineMembers.length}
            </h3>
          </div>
          <div className="space-y-1">
            {onlineMembers.map((member) => renderMemberRow(member, true))}
          </div>

          {offlineMembers.length > 0 && (
            <div className="mt-3 space-y-1">
              <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[#636366]">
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
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#0A84FF]/30 bg-[#0A84FF]/12 px-3 py-2 text-xs font-medium text-[#64B5FF] transition hover:bg-[#0A84FF]/20"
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
          onLeave={() => setActiveVoiceChannelId(null)}
        />
      )}

      {/* User Footer */}
      <div className="safe-bottom flex h-14 shrink-0 items-center justify-between gap-2 border-t border-white/[0.06] bg-[#111113]/80 px-3">
        <button
          type="button"
          onClick={() => setShowProfileModal(true)}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 py-1 text-left transition hover:bg-white/[0.06]"
        >
          <Avatar
            name={getDisplayName(profile)}
            color={profile.avatar_color}
            src={profile.avatar_url}
            size="sm"
            online
            showStatus
            ringColor="#111113"
          />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-semibold text-[#F5F5F7]">
              {getDisplayName(profile)}
            </p>
            <p className="truncate text-[11px] text-[#8E8E93]">
              @{profile.username}
            </p>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            title="Profile Settings"
            aria-label="Profile Settings"
            className="rounded-full p-2 text-[#AEAEB2] transition hover:bg-white/[0.08] hover:text-[#F5F5F7]"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onSignOut}
            title="Log Out"
            aria-label="Log Out"
            className="rounded-full p-2 text-[#AEAEB2] transition hover:bg-[#FF453A]/15 hover:text-[#FF8A82]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#000000] text-[#F5F5F7]">
      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-sm md:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar — single mounted instance for desktop + mobile drawer */}
      <div
        className={`fixed inset-y-0 left-0 z-40 flex h-full transition-transform duration-200 md:static md:z-auto md:translate-x-0 ${
          mobileSidebarOpen
            ? "translate-x-0 shadow-2xl"
            : "-translate-x-full pointer-events-none md:pointer-events-auto"
        }`}
      >
        {sidebarContent}
      </div>

      {/* Right Column: Spacious Centered Chat Area */}
      <main
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className="relative flex min-w-0 flex-1 flex-col bg-[#0D0D0F]"
      >
        {/* Drag-and-drop overlay */}
        {isDraggingOver && (
          <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-[#0D0D0F]/80 p-6 backdrop-blur-sm">
            <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-[#0A84FF] bg-[#0A84FF]/10 px-8 py-12 text-center shadow-2xl">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0A84FF]/20 text-[#64B5FF]">
                <ImageIcon className="h-7 w-7" />
              </div>
              <div>
                <p className="text-base font-semibold text-[#F5F5F7]">
                  Drop media to send
                </p>
                <p className="mt-1 text-xs text-[#AEAEB2]">
                  JPEG, PNG, GIF, WebP, MP4, WebM, or MOV • Max 50 MB
                </p>
              </div>
            </div>
          </div>
        )}
        {/* Frosted-Glass Top Header */}
        <header className="safe-top sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0D0D0F]/75 px-4 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open rooms menu"
              className="rounded-full p-1.5 text-[#AEAEB2] transition hover:bg-white/10 hover:text-[#F5F5F7] md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setRoomInfoOpen(true)}
              title="Room info & members"
              aria-label="Open room info and members"
              className="group -ml-1.5 flex min-w-0 items-center gap-2 rounded-full px-1.5 py-1 transition hover:bg-white/[0.07]"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#0A84FF]">
                <Hash className="h-4 w-4" />
              </span>
              <div className="min-w-0 text-left">
                <div className="flex items-center gap-1">
                  <h1 className="truncate text-[15px] font-semibold tracking-tight text-[#F5F5F7]">
                    {activeChannel?.name ?? "rooms"}
                  </h1>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#8E8E93] transition group-hover:text-[#F5F5F7]" />
                </div>
                {activeChannel?.topic && (
                  <p className="hidden truncate text-[11px] text-[#8E8E93] sm:block">
                    {activeChannel.topic}
                  </p>
                )}
              </div>
            </button>
          </div>

          {/* Member Count Pill — opens the Room Info & Members Sheet */}
          <button
            type="button"
            onClick={() => setRoomInfoOpen(true)}
            title="Room info & members"
            aria-label={`Room info — ${onlineMembers.length} online, ${onlineMembers.length + offlineMembers.length} members`}
            className="flex shrink-0 items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] py-1 pl-2 pr-2.5 transition hover:bg-white/[0.09]"
          >
            <div className="hidden -space-x-2 sm:flex">
              {onlineMembers.slice(0, 3).map((member) => (
                <div
                  key={member.id}
                  title={getDisplayName(member)}
                  className="rounded-full ring-2 ring-[#1C1C1E]"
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
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#E5E5EA]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#30D158]" />
              <span>{onlineMembers.length} online</span>
              <span className="text-[#636366]">·</span>
              <Users className="h-3 w-3 text-[#AEAEB2]" />
              <span>{onlineMembers.length + offlineMembers.length}</span>
            </span>
            <ChevronDown className="h-3 w-3 text-[#8E8E93]" />
          </button>
        </header>

        {/* Error banner */}
        {chatError && (
          <div className="flex items-center justify-between gap-2 bg-[#FF453A]/15 px-4 py-2 text-xs text-[#FF8A82]">
            <span>{chatError}</span>
            <button
              type="button"
              onClick={() => setChatError(null)}
              className="rounded-full p-0.5 hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Messages Feed */}
        <div
          ref={messagesScrollRef}
          onScroll={handleScroll}
          className="nerv-scroll relative flex-1 overflow-y-auto px-3 pb-28 pt-4 sm:px-6"
        >
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-end">
            {!activeChannel ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-[#8E8E93]">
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
                        i % 2 === 0 ? "bg-[#0A84FF]/30" : "bg-[#262629]"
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
                  <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-white/[0.08] bg-[#161618] text-[#0A84FF]">
                    <Hash className="h-6 w-6" />
                  </div>
                  <h2 className="text-xl font-bold tracking-tight text-[#F5F5F7]">
                    #{activeChannel.name}
                  </h2>
                  <p className="mx-auto mt-1 max-w-md text-xs text-[#8E8E93]">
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
                    const isEditing = editingMessageId === msg.id;
                    const isConfirmingDelete = confirmDeleteId === msg.id;

                    return (
                      <div key={msg.id}>
                        {showDateDivider && (
                          <div className="my-5 flex items-center justify-center">
                            <span className="rounded-full border border-white/[0.06] bg-[#161618]/80 px-3 py-0.5 text-[11px] font-medium text-[#8E8E93]">
                              {formatDateDivider(msg.created_at)}
                            </span>
                          </div>
                        )}

                        <div
                          className={`group flex flex-col ${
                            isOwn ? "items-end" : "items-start"
                          } ${isFirstInGroup ? "mt-3.5" : "mt-1"}`}
                        >
                          {/* Subtle sender label above received bubble group */}
                          {!isOwn && isFirstInGroup && (
                            <span className="mb-1 ml-9 text-[11px] font-medium text-[#8E8E93]">
                              {authorName}
                            </span>
                          )}

                          <div
                            className={`relative flex max-w-[82%] items-end gap-2 sm:max-w-[72%] ${
                              isOwn ? "flex-row-reverse" : "flex-row"
                            }`}
                          >
                            {/* Small avatar on the last bubble of a received group */}
                            {!isOwn && (
                              <div className="w-7 shrink-0">
                                {isLastInGroup && (
                                  <Avatar
                                    name={authorName}
                                    color={authorColor}
                                    src={author?.avatar_url}
                                    size="xs"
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
                                  className="w-full resize-none rounded-2xl border border-[#0A84FF] bg-[#1C1C1E] px-3.5 py-2 text-[15px] text-[#F5F5F7] outline-none"
                                />
                                <p className="mt-1 text-[11px] text-[#8E8E93]">
                                  escape to{" "}
                                  <button
                                    type="button"
                                    onClick={() => setEditingMessageId(null)}
                                    className="text-[#0A84FF] hover:underline"
                                  >
                                    cancel
                                  </button>{" "}
                                  • enter to{" "}
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEdit(msg.id)}
                                    className="text-[#0A84FF] hover:underline"
                                  >
                                    save
                                  </button>
                                </p>
                              </div>
                            ) : (
                              <div className="relative">
                                {(() => {
                                  const hasMedia = Boolean(msg.attachment_url);
                                  const hasText = msg.content.trim().length > 0;
                                  const mediaOnly = hasMedia && !hasText;

                                  return (
                                    <div
                                      className={`overflow-hidden shadow-sm ${
                                        mediaOnly
                                          ? "p-1"
                                          : hasMedia
                                            ? "p-1.5"
                                            : "px-4 py-2"
                                      } text-[15px] leading-[1.35rem] ${
                                        isOwn
                                          ? "rounded-2xl rounded-br-sm bg-gradient-to-b from-[#0A84FF] to-[#0066CC] text-white"
                                          : "rounded-2xl rounded-bl-sm bg-[#262629] text-[#F5F5F7]"
                                      }`}
                                    >
                                      {msg.attachment_url &&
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
                                            className="group/img relative block overflow-hidden rounded-xl focus:outline-none focus:ring-2 focus:ring-white/40"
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

                                      {msg.attachment_url &&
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
                                            isOwn
                                              ? "text-white/70"
                                              : "text-[#8E8E93]"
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
                                  className={`absolute top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded-full border border-white/10 bg-[#161618]/95 px-1 py-0.5 shadow-lg backdrop-blur-md group-hover:flex ${
                                    isOwn ? "-left-2 -translate-x-full" : "-right-2 translate-x-full"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    title={
                                      msg.content.trim()
                                        ? "Copy text"
                                        : "Copy media link"
                                    }
                                    onClick={async () => {
                                      try {
                                        await navigator.clipboard.writeText(
                                          msg.content.trim() ||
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
                                    className="rounded-full p-1 text-[#AEAEB2] transition hover:bg-white/10 hover:text-[#F5F5F7]"
                                  >
                                    {copiedMessageId === msg.id ? (
                                      <Check className="h-3.5 w-3.5 text-[#30D158]" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  {isOwn && (
                                    <>
                                      <button
                                        type="button"
                                        title="Edit"
                                        onClick={() => {
                                          setEditingMessageId(msg.id);
                                          setEditingContent(msg.content);
                                          setConfirmDeleteId(null);
                                        }}
                                        className="rounded-full p-1 text-[#AEAEB2] transition hover:bg-white/10 hover:text-[#F5F5F7]"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Delete"
                                        onClick={() => setConfirmDeleteId(msg.id)}
                                        className="rounded-full p-1 text-[#AEAEB2] transition hover:bg-[#FF453A]/20 hover:text-[#FF8A82]"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Delete confirmation */}
                          {isConfirmingDelete && (
                            <div className="mt-1.5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#161618] px-3 py-1 text-xs shadow-lg">
                              <span className="text-[#E5E5EA]">
                                Delete message?
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteMessage(msg.id)}
                                className="rounded-full bg-[#FF453A] px-2.5 py-0.5 font-medium text-white hover:bg-[#D73A31]"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-[#8E8E93] hover:text-[#F5F5F7]"
                              >
                                Cancel
                              </button>
                            </div>
                          )}

                          {/* Subtle timestamp at the end of a bubble group */}
                          {isLastInGroup && (
                            <time
                              dateTime={msg.created_at}
                              className={`mt-1 text-[10px] text-[#636366] ${
                                isOwn ? "mr-1" : "ml-9"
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
              className="pointer-events-auto rounded-full bg-[#0A84FF] px-4 py-1.5 text-xs font-semibold text-white shadow-lg shadow-[#0A84FF]/30 transition hover:bg-[#0071E3]"
            >
              New messages ↓
            </button>
          </div>
        )}

        {/* Floating Rounded Pill Input Bar */}
        <div className="safe-bottom pointer-events-none absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-[#0D0D0F] via-[#0D0D0F]/85 to-transparent px-3 pb-3 pt-4 sm:px-6 sm:pb-5">
          <div className="pointer-events-auto mx-auto w-full max-w-3xl">
            {/* Typing indicator */}
            {typingNames.length > 0 && (
              <div className="mb-1.5 flex items-center gap-2 px-4 text-[11px] text-[#8E8E93]">
                <span className="inline-flex gap-0.5 rounded-full bg-[#262629] px-2 py-1">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8E8E93] [animation-delay:-0.2s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8E8E93] [animation-delay:-0.1s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8E8E93]" />
                </span>
                <span>
                  <strong className="font-medium text-[#E5E5EA]">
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

            {/* Pending Media Attachment Preview */}
            {pendingAttachment && (
              <div className="mb-2 flex items-center gap-3 rounded-2xl border border-white/[0.1] bg-[#1C1C1E]/95 p-2 pr-3 shadow-xl backdrop-blur-md">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-black">
                  {pendingAttachment.type === "image" ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={pendingAttachment.previewUrl}
                      alt={pendingAttachment.file.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <video
                      src={pendingAttachment.previewUrl}
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  )}
                  {uploadingMedia && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                      <Loader2 className="h-5 w-5 animate-spin text-[#0A84FF]" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-[#F5F5F7]">
                    {pendingAttachment.file.name}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#8E8E93]">
                    <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#AEAEB2]">
                      {pendingAttachment.file.type === "image/gif"
                        ? "GIF"
                        : pendingAttachment.type}
                    </span>
                    <span>{formatFileSize(pendingAttachment.file.size)}</span>
                    {uploadingMedia && (
                      <span className="text-[#64B5FF]">Uploading...</span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={clearPendingAttachment}
                  aria-label="Remove attachment"
                  title="Remove attachment"
                  className="rounded-full p-1.5 text-[#8E8E93] transition hover:bg-white/[0.08] hover:text-[#F5F5F7] disabled:opacity-40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <form
              onSubmit={handleSendMessage}
              className="flex items-end gap-2 rounded-full border border-white/[0.1] bg-[#1C1C1E]/90 py-1.5 pl-2 pr-1.5 shadow-2xl backdrop-blur-md transition focus-within:border-[#0A84FF]/60"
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
                title="Attach image, GIF, or video (max 50 MB)"
                aria-label="Attach image, GIF, or video"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#AEAEB2] transition hover:bg-white/[0.08] hover:text-[#F5F5F7] disabled:cursor-not-allowed disabled:opacity-40"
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
                className="nerv-scroll-thin max-h-36 flex-1 resize-none bg-transparent py-1.5 text-[15px] leading-6 text-[#F5F5F7] placeholder-[#636366] outline-none disabled:opacity-50"
              />
              {composerText.length > 1800 && (
                <span className="pb-2 text-[11px] font-mono text-[#FFD60A]">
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
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#0A84FF] to-[#0066CC] text-white shadow-md shadow-[#0A84FF]/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-[#2C2C2E] disabled:from-[#2C2C2E] disabled:to-[#2C2C2E] disabled:text-[#636366] disabled:shadow-none"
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
      </main>

      {/* iMessage-style Room Info & Members Sheet */}
      <RoomInfoSheet
        isOpen={roomInfoOpen}
        onClose={() => setRoomInfoOpen(false)}
        channelName={activeChannel?.name ?? null}
        channelTopic={activeChannel?.topic ?? null}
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !deletingChannel) {
              setChannelToDelete(null);
            }
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#161618] p-5 shadow-2xl">
            <h2 className="text-base font-bold text-[#F5F5F7]">
              Delete{" "}
              {channelToDelete.type === "voice"
                ? channelToDelete.name
                : `#${channelToDelete.name}`}
              ?
            </h2>
            <p className="mt-1.5 text-xs text-[#AEAEB2]">
              This will permanently remove the room and all of its messages.
              This action cannot be undone.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingChannel}
                onClick={() => setChannelToDelete(null)}
                className="rounded-full px-4 py-1.5 text-xs font-medium text-[#AEAEB2] transition hover:text-[#F5F5F7] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingChannel}
                onClick={() => void handleConfirmDeleteChannel()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FF453A] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#D73A31] disabled:opacity-50"
              >
                {deletingChannel && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete Room
              </button>
            </div>
          </div>
        </div>
      )}

      {memberToRename && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingMemberRename) {
              setMemberToRename(null);
            }
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#161618] p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#F5F5F7]">
                  Change Display Name
                </h2>
                <p className="text-xs text-[#8E8E93]">
                  @{memberToRename.username}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMemberToRename(null)}
                aria-label="Close modal"
                className="rounded-full p-1 text-[#8E8E93] hover:bg-white/10 hover:text-[#F5F5F7]"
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
                className="w-full rounded-xl border border-white/[0.08] bg-[#0D0D0F] px-3.5 py-2.5 text-sm text-[#F5F5F7] placeholder-[#636366] outline-none transition focus:border-[#0A84FF]"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingMemberRename}
                  onClick={() => setMemberToRename(null)}
                  className="rounded-full px-4 py-1.5 text-xs font-medium text-[#AEAEB2] transition hover:text-[#F5F5F7]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMemberRename || !memberNicknameValue.trim()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-b from-[#0A84FF] to-[#0066CC] px-4 py-1.5 text-xs font-medium text-white transition hover:brightness-110 disabled:opacity-50"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !kickingMember) {
              setMemberToKick(null);
            }
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#161618] p-5 shadow-2xl">
            <h2 className="text-base font-bold text-[#F5F5F7]">
              Remove {getDisplayName(memberToKick)}?
            </h2>
            <p className="mt-1.5 text-xs text-[#AEAEB2]">
              This will kick{" "}
              <span className="font-medium text-[#F5F5F7]">
                @{memberToKick.username}
              </span>{" "}
              and remove their profile from the server database.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={kickingMember}
                onClick={() => setMemberToKick(null)}
                className="rounded-full px-4 py-1.5 text-xs font-medium text-[#AEAEB2] transition hover:text-[#F5F5F7] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={kickingMember}
                onClick={() => void handleAdminKickMember()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FF453A] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#D73A31] disabled:opacity-50"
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

      {showInstallTip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowInstallTip(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#161618] p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-[#F5F5F7]">
                Install [NERV] as an App
              </h2>
              <button
                type="button"
                onClick={() => setShowInstallTip(false)}
                className="rounded-full p-1 text-[#8E8E93] hover:bg-white/10 hover:text-[#F5F5F7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="space-y-2.5 text-sm text-[#AEAEB2]">
              <li>
                <strong className="text-[#F5F5F7]">Chrome / Edge:</strong> Click
                the install icon in the address bar (or menu → Install [NERV]).
              </li>
              <li>
                <strong className="text-[#F5F5F7]">iPhone / iPad Safari:</strong>{" "}
                Tap <span className="text-[#F5F5F7]">Share</span> →{" "}
                <span className="text-[#F5F5F7]">Add to Home Screen</span>.
              </li>
              <li>
                <strong className="text-[#F5F5F7]">Android Chrome:</strong> Tap
                the menu (⋮) →{" "}
                <span className="text-[#F5F5F7]">Add to Home screen</span>.
              </li>
            </ul>
            <button
              type="button"
              onClick={() => setShowInstallTip(false)}
              className="mt-4 w-full rounded-full bg-[#0A84FF] py-2 text-sm font-medium text-white hover:bg-[#0071E3]"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Full-size Image / GIF Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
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
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#161618]/90 text-[#F5F5F7] transition hover:bg-white/20"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              title="Close"
              aria-label="Close image preview"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#161618]/90 text-[#F5F5F7] transition hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxImage.url}
            alt={lightboxImage.alt}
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
              ? "border-[#FF453A]/40 bg-[#2A1110]/95 text-[#FF8A82]"
              : "border-white/10 bg-[#161618]/95 text-[#F5F5F7]"
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
