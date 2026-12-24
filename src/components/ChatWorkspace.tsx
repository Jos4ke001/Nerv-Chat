"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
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
  Hash,
  Link2,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  Pencil,
  Plus,
  Settings,
  Trash2,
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
  formatCompactTime,
  formatDateDivider,
  getDisplayName,
  isSameDay,
} from "@/lib/utils";
import { Avatar } from "./Avatar";
import { CreateChannelModal } from "./CreateChannelModal";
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
  const [composerText, setComposerText] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);

  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(
    new Set()
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showCreateChannel, setShowCreateChannel] = useState<string | null>(
    null
  );
  const [showProfileModal, setShowProfileModal] = useState(false);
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

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2600);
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

  // Send message
  const handleSendMessage = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!activeChannelId || sending) return;

    const trimmed = composerText.trim();
    if (!trimmed) return;

    setSending(true);
    setChatError(null);
    setComposerText("");

    if (composerRef.current) {
      composerRef.current.style.height = "auto";
    }

    const { data, error } = await supabase
      .from("messages")
      .insert({
        channel_id: activeChannelId,
        user_id: profile.id,
        content: trimmed,
      })
      .select()
      .single();

    setSending(false);

    if (error) {
      setComposerText(trimmed);
      setChatError(`Could not send message: ${error.message}`);
      return;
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
  }): Promise<string | null> => {
    const { data, error } = await supabase
      .from("profiles")
      .update({
        display_name: updates.display_name,
        avatar_color: updates.avatar_color,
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

  // Grouped channels by category
  const groupedChannels = useMemo(() => {
    const groups = new Map<string, Channel[]>();
    for (const ch of channels) {
      const cat = ch.category || "ROOMS";
      const arr = groups.get(cat) ?? [];
      arr.push(ch);
      groups.set(cat, arr);
    }
    return Array.from(groups.entries());
  }, [channels]);

  const categoryNames = useMemo(
    () => groupedChannels.map(([cat]) => cat),
    [groupedChannels]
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
            onClick={() => setShowCreateChannel("HANGOUT")}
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
          ) : groupedChannels.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3 py-4 text-center text-xs text-[#8E8E93]">
              <p>No rooms yet.</p>
              <button
                type="button"
                onClick={() => setShowCreateChannel("HANGOUT")}
                className="mt-2.5 rounded-full bg-[#0A84FF] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0071E3]"
              >
                Create #general
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedChannels.map(([category, list]) => {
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
                        onClick={() => setShowCreateChannel(category)}
                        title={`New room in ${category}`}
                        className="rounded-full p-0.5 text-[#8E8E93] transition hover:bg-white/[0.08] hover:text-[#F5F5F7]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {!collapsed && (
                      <div className="space-y-0.5">
                        {list.map((ch) => {
                          const isVoice = ch.type === "voice";
                          const isActive = isVoice
                            ? ch.id === activeVoiceChannelId
                            : ch.id === activeChannelId;
                          const hasUnread = !isVoice && unreadChannels.has(ch.id);
                          const ChannelIcon = isVoice ? Volume2 : Hash;
                          const voiceParticipants = isVoice
                            ? [...(voicePresenceByChannel[ch.id] ?? [])].sort(
                                (a, b) => {
                                  const nameA =
                                    getDisplayName(profileMap.get(a.user_id)) ||
                                    a.display_name ||
                                    a.username;
                                  const nameB =
                                    getDisplayName(profileMap.get(b.user_id)) ||
                                    b.display_name ||
                                    b.username;
                                  return nameA.localeCompare(nameB);
                                }
                              )
                            : [];
                          return (
                            <div key={ch.id}>
                              <button
                                type="button"
                                onClick={() =>
                                  isVoice
                                    ? handleJoinVoiceChannel(ch.id)
                                    : handleSelectChannel(ch.id)
                                }
                                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition ${
                                  isActive
                                    ? isVoice
                                      ? "bg-[#30D158]/15 font-semibold text-[#F5F5F7] ring-1 ring-[#30D158]/35"
                                      : "bg-[#0A84FF]/18 font-semibold text-[#F5F5F7] ring-1 ring-[#0A84FF]/30"
                                    : hasUnread
                                      ? "font-semibold text-[#F5F5F7] hover:bg-white/[0.06]"
                                      : "text-[#AEAEB2] hover:bg-white/[0.05] hover:text-[#F5F5F7]"
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-2">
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
                                </span>
                                {hasUnread && !isActive && (
                                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#0A84FF]" />
                                )}
                                {isVoice && voiceParticipants.length > 0 && (
                                  <span className="shrink-0 rounded-full bg-[#30D158]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#30D158]">
                                    {voiceParticipants.length}
                                  </span>
                                )}
                              </button>

                              {isVoice && voiceParticipants.length > 0 && (
                                <div className="ml-5 mt-1 space-y-1 border-l border-white/[0.08] pl-2.5">
                                  {voiceParticipants.map((member) => {
                                    const memberProfile = profileMap.get(
                                      member.user_id
                                    );
                                    const memberName = memberProfile
                                      ? getDisplayName(memberProfile)
                                      : member.display_name ||
                                        member.username ||
                                        "Friend";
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
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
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
            {onlineMembers.map((member) => (
              <div
                key={member.id}
                className="flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 transition hover:bg-white/[0.05]"
              >
                <Avatar
                  name={getDisplayName(member)}
                  color={member.avatar_color}
                  size="sm"
                  online
                  showStatus
                  ringColor="#161618"
                />
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-[13px] font-medium text-[#F5F5F7]">
                    {getDisplayName(member)}
                    {member.id === profile.id && (
                      <span className="ml-1 text-[11px] font-normal text-[#8E8E93]">
                        (you)
                      </span>
                    )}
                  </p>
                  <p className="truncate text-[11px] text-[#30D158]">Active</p>
                </div>
              </div>
            ))}
          </div>

          {offlineMembers.length > 0 && (
            <div className="mt-3 space-y-1">
              <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[#636366]">
                Offline — {offlineMembers.length}
              </p>
              {offlineMembers.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 opacity-55 transition hover:bg-white/[0.04] hover:opacity-80"
                >
                  <Avatar
                    name={getDisplayName(member)}
                    color={member.avatar_color}
                    size="sm"
                    online={false}
                    showStatus
                    ringColor="#161618"
                  />
                  <div className="min-w-0 leading-tight">
                    <p className="truncate text-[13px] font-medium text-[#E5E5EA]">
                      {getDisplayName(member)}
                    </p>
                    <p className="truncate text-[11px] text-[#8E8E93]">
                      @{member.username}
                    </p>
                  </div>
                </div>
              ))}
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
      <main className="relative flex min-w-0 flex-1 flex-col bg-[#0D0D0F]">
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
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#0A84FF]">
                <Hash className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h1 className="truncate text-[15px] font-semibold tracking-tight text-[#F5F5F7]">
                  {activeChannel?.name ?? "rooms"}
                </h1>
                {activeChannel?.topic && (
                  <p className="hidden truncate text-[11px] text-[#8E8E93] sm:block">
                    {activeChannel.topic}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Active Member Avatars Stack */}
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex -space-x-2">
              {onlineMembers.slice(0, 5).map((member) => (
                <div
                  key={member.id}
                  title={getDisplayName(member)}
                  className="rounded-full ring-2 ring-[#0D0D0F]"
                >
                  <Avatar
                    name={getDisplayName(member)}
                    color={member.avatar_color}
                    size="xs"
                  />
                </div>
              ))}
              {onlineMembers.length > 5 && (
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#262629] text-[10px] font-semibold text-[#F5F5F7] ring-2 ring-[#0D0D0F]">
                  +{onlineMembers.length - 5}
                </div>
              )}
            </div>
            <span className="hidden items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-[#AEAEB2] sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#30D158]" />
              {onlineMembers.length} online
            </span>
          </div>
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
                                <div
                                  className={`px-4 py-2 text-[15px] leading-[1.35rem] shadow-sm ${
                                    isOwn
                                      ? "rounded-2xl rounded-br-sm bg-gradient-to-b from-[#0A84FF] to-[#0066CC] text-white"
                                      : "rounded-2xl rounded-bl-sm bg-[#262629] text-[#F5F5F7]"
                                  }`}
                                >
                                  <p className="whitespace-pre-wrap break-words">
                                    {msg.content}
                                  </p>
                                  {msg.updated_at && (
                                    <span
                                      className={`mt-0.5 block text-[10px] ${
                                        isOwn
                                          ? "text-white/70"
                                          : "text-[#8E8E93]"
                                      }`}
                                    >
                                      edited
                                    </span>
                                  )}
                                </div>

                                {/* Hover Actions */}
                                <div
                                  className={`absolute top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded-full border border-white/10 bg-[#161618]/95 px-1 py-0.5 shadow-lg backdrop-blur-md group-hover:flex ${
                                    isOwn ? "-left-2 -translate-x-full" : "-right-2 translate-x-full"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    title="Copy text"
                                    onClick={async () => {
                                      try {
                                        await navigator.clipboard.writeText(
                                          msg.content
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

            <form
              onSubmit={handleSendMessage}
              className="flex items-end gap-2 rounded-full border border-white/[0.1] bg-[#1C1C1E]/90 py-1.5 pl-5 pr-1.5 shadow-2xl backdrop-blur-md transition focus-within:border-[#0A84FF]/60"
            >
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
                onKeyDown={handleComposerKeyDown}
                placeholder={
                  activeChannel
                    ? `Message #${activeChannel.name}`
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
                disabled={!composerText.trim() || sending || !activeChannel}
                aria-label="Send message"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#0A84FF] to-[#0066CC] text-white shadow-md shadow-[#0A84FF]/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-[#2C2C2E] disabled:from-[#2C2C2E] disabled:to-[#2C2C2E] disabled:text-[#636366] disabled:shadow-none"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
                )}
              </button>
            </form>
          </div>
        </div>
      </main>

      {/* Modals */}
      {showCreateChannel !== null && (
        <CreateChannelModal
          defaultCategory={showCreateChannel}
          categories={categoryNames}
          onClose={() => setShowCreateChannel(null)}
          onCreate={handleCreateChannel}
        />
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

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-white/10 bg-[#161618]/95 px-4 py-2 text-xs font-medium text-[#F5F5F7] shadow-xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );
}
