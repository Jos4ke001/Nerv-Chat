"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertCircle,
  Clock,
  ExternalLink,
  Flame,
  Heart,
  ImagePlus,
  Loader2,
  Menu,
  MessageCircle,
  Newspaper,
  Send,
  Shield,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  FEED_IMAGE_ACCEPT,
  calculateFeedHotScore,
  formatFileSize,
  formatMessageTimestamp,
  formatRelativeTime,
  getDisplayName,
  getMediaExtension,
  validateFeedImage,
} from "@/lib/utils";
import type { FeedComment, FeedLike, FeedPost, Profile } from "@/types/chat";
import { Avatar } from "./Avatar";

interface FeedViewProps {
  profile: Profile;
  profileMap: Map<string, Profile>;
  isAdmin: boolean;
  showToast: (message: string, tone?: "info" | "error") => void;
  onOpenMobileMenu: () => void;
}

type FeedSortMode = "hot" | "latest";

interface PendingFeedImage {
  file: File;
  previewUrl: string;
}

export function FeedView({
  profile,
  profileMap,
  isAdmin,
  showToast,
  onOpenMobileMenu,
}: FeedViewProps) {
  const supabase = useMemo(() => createClient(), []);

  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [likesByPost, setLikesByPost] = useState<Record<string, FeedLike[]>>(
    {}
  );
  const [commentsByPost, setCommentsByPost] = useState<
    Record<string, FeedComment[]>
  >({});
  const [loading, setLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<FeedSortMode>("hot");
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [postText, setPostText] = useState("");
  const [pendingImage, setPendingImage] = useState<PendingFeedImage | null>(
    null
  );
  const [posting, setPosting] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  const [expandedComments, setExpandedComments] = useState<Set<string>>(
    new Set()
  );
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>(
    {}
  );
  const [submittingCommentFor, setSubmittingCommentFor] = useState<
    string | null
  >(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    alt: string;
  } | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingPreviewUrlRef = useRef<string | null>(null);
  const pendingLikesRef = useRef<Set<string>>(new Set());

  // Keep latest preview URL ref for cleanup on unmount
  useEffect(() => {
    pendingPreviewUrlRef.current = pendingImage?.previewUrl ?? null;
  }, [pendingImage]);

  useEffect(() => {
    return () => {
      if (pendingPreviewUrlRef.current) {
        URL.revokeObjectURL(pendingPreviewUrlRef.current);
      }
    };
  }, []);

  // Refresh relative timestamps + gravity scores once a minute
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Close lightbox on Escape
  useEffect(() => {
    if (!lightboxImage) return;
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setLightboxImage(null);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [lightboxImage]);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setFeedError(null);

    const { data: postRows, error: postsError } = await supabase
      .from("feed_posts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    if (postsError) {
      setFeedError(
        `Could not load the feed: ${postsError.message}. Did you run supabase/schema.sql?`
      );
      setLoading(false);
      return;
    }

    const list = (postRows ?? []) as FeedPost[];
    const postIds = list.map((post) => post.id);
    let likes: FeedLike[] = [];
    let comments: FeedComment[] = [];

    if (postIds.length > 0) {
      const [likesRes, commentsRes] = await Promise.all([
        supabase.from("feed_likes").select("*").in("post_id", postIds),
        supabase
          .from("feed_comments")
          .select("*")
          .in("post_id", postIds)
          .order("created_at", { ascending: true }),
      ]);

      if (likesRes.error || commentsRes.error) {
        setFeedError(
          `Could not load feed reactions: ${
            (likesRes.error ?? commentsRes.error)?.message ?? "Unknown error"
          }`
        );
        setLoading(false);
        return;
      }

      likes = (likesRes.data ?? []) as FeedLike[];
      comments = (commentsRes.data ?? []) as FeedComment[];
    }

    const groupedLikes: Record<string, FeedLike[]> = {};
    for (const like of likes) {
      (groupedLikes[like.post_id] ??= []).push(like);
    }

    const groupedComments: Record<string, FeedComment[]> = {};
    for (const comment of comments) {
      (groupedComments[comment.post_id] ??= []).push(comment);
    }

    setPosts(list);
    setLikesByPost(groupedLikes);
    setCommentsByPost(groupedComments);
    setNowMs(Date.now());
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  // Realtime: posts, likes, and comments
  useEffect(() => {
    const channel = supabase
      .channel("hearth:feed")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "feed_posts" },
        (payload: { new: Record<string, unknown> }) => {
          const incoming = payload.new as unknown as FeedPost;
          setPosts((prev) =>
            prev.some((p) => p.id === incoming.id) ? prev : [incoming, ...prev]
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "feed_posts" },
        (payload: { new: Record<string, unknown> }) => {
          const updated = payload.new as unknown as FeedPost;
          setPosts((prev) =>
            prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "feed_posts" },
        (payload: { old: Record<string, unknown> }) => {
          const deletedId = String(payload.old.id ?? "");
          if (!deletedId) return;
          setPosts((prev) => prev.filter((p) => p.id !== deletedId));
          setLikesByPost((prev) => {
            if (!(deletedId in prev)) return prev;
            const next = { ...prev };
            delete next[deletedId];
            return next;
          });
          setCommentsByPost((prev) => {
            if (!(deletedId in prev)) return prev;
            const next = { ...prev };
            delete next[deletedId];
            return next;
          });
          setConfirmDeleteId((prev) => (prev === deletedId ? null : prev));
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "feed_likes" },
        (payload: { new: Record<string, unknown> }) => {
          const incoming = payload.new as unknown as FeedLike;
          setLikesByPost((prev) => {
            const existing = prev[incoming.post_id] ?? [];
            if (existing.some((l) => l.id === incoming.id)) return prev;
            return {
              ...prev,
              [incoming.post_id]: [
                ...existing.filter(
                  (l) =>
                    !(l.id.startsWith("temp-") && l.user_id === incoming.user_id)
                ),
                incoming,
              ],
            };
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "feed_likes" },
        (payload: { old: Record<string, unknown> }) => {
          const deletedId = String(payload.old.id ?? "");
          if (!deletedId) return;
          setLikesByPost((prev) => {
            let changed = false;
            const next: Record<string, FeedLike[]> = {};
            for (const [postId, list] of Object.entries(prev)) {
              const filtered = list.filter((l) => l.id !== deletedId);
              if (filtered.length !== list.length) changed = true;
              next[postId] = filtered;
            }
            return changed ? next : prev;
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "feed_comments" },
        (payload: { new: Record<string, unknown> }) => {
          const incoming = payload.new as unknown as FeedComment;
          setCommentsByPost((prev) => {
            const existing = prev[incoming.post_id] ?? [];
            if (existing.some((c) => c.id === incoming.id)) return prev;
            return {
              ...prev,
              [incoming.post_id]: [...existing, incoming],
            };
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "feed_comments" },
        (payload: { old: Record<string, unknown> }) => {
          const deletedId = String(payload.old.id ?? "");
          if (!deletedId) return;
          setCommentsByPost((prev) => {
            let changed = false;
            const next: Record<string, FeedComment[]> = {};
            for (const [postId, list] of Object.entries(prev)) {
              const filtered = list.filter((c) => c.id !== deletedId);
              if (filtered.length !== list.length) changed = true;
              next[postId] = filtered;
            }
            return changed ? next : prev;
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  const clearPendingImage = useCallback(() => {
    if (pendingImage?.previewUrl) {
      URL.revokeObjectURL(pendingImage.previewUrl);
      if (pendingPreviewUrlRef.current === pendingImage.previewUrl) {
        pendingPreviewUrlRef.current = null;
      }
    }
    setPendingImage(null);
    if (imageInputRef.current) {
      imageInputRef.current.value = "";
    }
  }, [pendingImage]);

  const stageImageFile = useCallback(
    (file: File) => {
      const validation = validateFeedImage(file);
      if (!validation.ok) {
        setComposerError(validation.error);
        showToast(validation.error, "error");
        return;
      }

      const previewUrl = URL.createObjectURL(file);
      if (pendingPreviewUrlRef.current) {
        URL.revokeObjectURL(pendingPreviewUrlRef.current);
      }
      pendingPreviewUrlRef.current = previewUrl;
      setPendingImage({ file, previewUrl });
      setComposerError(null);
      window.setTimeout(() => textareaRef.current?.focus(), 30);
    },
    [showToast]
  );

  const handleImageInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) stageImageFile(file);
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
          stageImageFile(file);
          return;
        }
      }
    }
  };

  const handleCreatePost = async (e?: FormEvent) => {
    e?.preventDefault();
    if (posting) return;

    const trimmed = postText.trim();
    const image = pendingImage;
    if (!trimmed && !image) return;

    if (image) {
      const validation = validateFeedImage(image.file);
      if (!validation.ok) {
        setComposerError(validation.error);
        showToast(validation.error, "error");
        return;
      }
    }

    setPosting(true);
    setComposerError(null);

    let uploadedPath: string | null = null;
    let imageUrl: string | null = null;

    if (image) {
      const ext = getMediaExtension(image.file);
      const uniqueId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      uploadedPath = `${profile.id}/feed/${uniqueId}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("chat-media")
        .upload(uploadedPath, image.file, {
          contentType: image.file.type,
          cacheControl: "3600",
          upsert: false,
        });

      if (uploadError) {
        setPosting(false);
        const message = `Image upload failed: ${uploadError.message}`;
        setComposerError(message);
        showToast(message, "error");
        return;
      }

      const { data: publicData } = supabase.storage
        .from("chat-media")
        .getPublicUrl(uploadedPath);
      imageUrl = publicData.publicUrl;
    }

    const { data, error } = await supabase
      .from("feed_posts")
      .insert({
        user_id: profile.id,
        content: trimmed,
        image_url: imageUrl,
      })
      .select()
      .single();

    if (error) {
      if (uploadedPath) {
        void supabase.storage.from("chat-media").remove([uploadedPath]);
      }
      setPosting(false);
      const message = `Could not publish post: ${error.message}`;
      setComposerError(message);
      showToast(message, "error");
      return;
    }

    if (data) {
      const created = data as FeedPost;
      setPosts((prev) =>
        prev.some((p) => p.id === created.id) ? prev : [created, ...prev]
      );
    }

    setPostText("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    clearPendingImage();
    setPosting(false);
    setNowMs(Date.now());
    showToast("Posted to the feed");
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void handleCreatePost();
    }
  };

  const removeFeedImageObject = useCallback(
    (url: string | null | undefined) => {
      if (!url) return;
      const marker = "/object/public/chat-media/";
      const index = url.indexOf(marker);
      if (index === -1) return;
      const path = url.slice(index + marker.length);
      if (path) void supabase.storage.from("chat-media").remove([path]);
    },
    [supabase]
  );

  const handleDeletePost = async (post: FeedPost) => {
    if (deletingPostId) return;
    setDeletingPostId(post.id);

    const { error } = await supabase
      .from("feed_posts")
      .delete()
      .eq("id", post.id);
    setDeletingPostId(null);

    if (error) {
      showToast(`Could not delete post: ${error.message}`, "error");
      return;
    }

    setPosts((prev) => prev.filter((p) => p.id !== post.id));
    setLikesByPost((prev) => {
      if (!(post.id in prev)) return prev;
      const next = { ...prev };
      delete next[post.id];
      return next;
    });
    setCommentsByPost((prev) => {
      if (!(post.id in prev)) return prev;
      const next = { ...prev };
      delete next[post.id];
      return next;
    });
    setExpandedComments((prev) => {
      if (!prev.has(post.id)) return prev;
      const next = new Set(prev);
      next.delete(post.id);
      return next;
    });
    setConfirmDeleteId(null);
    removeFeedImageObject(post.image_url);
    showToast("Post deleted");
  };

  const handleToggleLike = async (postId: string) => {
    if (pendingLikesRef.current.has(postId)) return;
    pendingLikesRef.current.add(postId);

    const existing = (likesByPost[postId] ?? []).find(
      (like) => like.user_id === profile.id
    );
    const tempId = `temp-like-${postId}-${profile.id}`;

    setLikesByPost((prev) => {
      const list = prev[postId] ?? [];
      if (existing) {
        return {
          ...prev,
          [postId]: list.filter(
            (like) => like.id !== existing.id && like.id !== tempId
          ),
        };
      }
      const optimistic: FeedLike = {
        id: tempId,
        post_id: postId,
        user_id: profile.id,
        created_at: new Date().toISOString(),
      };
      return {
        ...prev,
        [postId]: [
          ...list.filter(
            (like) => like.id !== tempId && like.user_id !== profile.id
          ),
          optimistic,
        ],
      };
    });

    try {
      if (existing) {
        const { error } = await supabase
          .from("feed_likes")
          .delete()
          .eq("id", existing.id);

        if (error) {
          setLikesByPost((prev) => {
            const list = prev[postId] ?? [];
            if (list.some((like) => like.id === existing.id)) return prev;
            return { ...prev, [postId]: [...list, existing] };
          });
          showToast(`Could not unlike post: ${error.message}`, "error");
        }
        return;
      }

      const { data, error } = await supabase
        .from("feed_likes")
        .insert({ post_id: postId, user_id: profile.id })
        .select()
        .single();

      if (error) {
        if (error.code === "23505") {
          const { data: fresh } = await supabase
            .from("feed_likes")
            .select("*")
            .eq("post_id", postId);
          if (fresh) {
            setLikesByPost((prev) => ({
              ...prev,
              [postId]: fresh as FeedLike[],
            }));
          }
          return;
        }
        setLikesByPost((prev) => ({
          ...prev,
          [postId]: (prev[postId] ?? []).filter((like) => like.id !== tempId),
        }));
        showToast(`Could not like post: ${error.message}`, "error");
        return;
      }

      if (data) {
        const created = data as FeedLike;
        setLikesByPost((prev) => {
          const list = (prev[postId] ?? []).filter(
            (like) => like.id !== tempId
          );
          if (list.some((like) => like.id === created.id)) {
            return { ...prev, [postId]: list };
          }
          return { ...prev, [postId]: [...list, created] };
        });
      }
    } finally {
      pendingLikesRef.current.delete(postId);
    }
  };

  const toggleComments = (postId: string) => {
    setExpandedComments((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) next.delete(postId);
      else next.add(postId);
      return next;
    });
  };

  const handleAddComment = async (e: FormEvent | undefined, postId: string) => {
    e?.preventDefault();
    if (submittingCommentFor) return;

    const draft = (commentDrafts[postId] ?? "").trim();
    if (!draft) return;
    if (draft.length > 1000) {
      showToast("Comments are limited to 1000 characters.", "error");
      return;
    }

    setSubmittingCommentFor(postId);
    const { data, error } = await supabase
      .from("feed_comments")
      .insert({
        post_id: postId,
        user_id: profile.id,
        content: draft,
      })
      .select()
      .single();
    setSubmittingCommentFor(null);

    if (error) {
      showToast(`Could not post comment: ${error.message}`, "error");
      return;
    }

    setCommentDrafts((prev) => ({ ...prev, [postId]: "" }));
    if (data) {
      const created = data as FeedComment;
      setCommentsByPost((prev) => {
        const list = prev[postId] ?? [];
        if (list.some((comment) => comment.id === created.id)) return prev;
        return { ...prev, [postId]: [...list, created] };
      });
    }
    setNowMs(Date.now());
  };

  // Gravity-ranked "For You" vs newest-first "Latest"
  const sortedPosts = useMemo(() => {
    const ranked = posts.map((post) => ({
      post,
      likeCount: likesByPost[post.id]?.length ?? 0,
      commentCount: commentsByPost[post.id]?.length ?? 0,
    }));

    if (sortMode === "latest") {
      ranked.sort(
        (a, b) =>
          new Date(b.post.created_at).getTime() -
          new Date(a.post.created_at).getTime()
      );
      return ranked;
    }

    ranked.sort((a, b) => {
      const scoreDiff =
        calculateFeedHotScore(
          b.post,
          b.likeCount,
          b.commentCount,
          nowMs
        ) -
        calculateFeedHotScore(
          a.post,
          a.likeCount,
          a.commentCount,
          nowMs
        );
      if (Math.abs(scoreDiff) > 1e-9) return scoreDiff;
      return (
        new Date(b.post.created_at).getTime() -
        new Date(a.post.created_at).getTime()
      );
    });
    return ranked;
  }, [posts, likesByPost, commentsByPost, sortMode, nowMs]);

  const profileName = getDisplayName(profile);

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {/* Feed Header with For You / Latest toggle */}
      <header className="safe-top sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-subtle bg-chat/75 px-3 backdrop-blur-md sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open rooms menu"
            className="rounded-full p-1.5 text-secondary transition hover:bg-hover-strong hover:text-primary md:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full bg-hover text-accent sm:flex">
            <Newspaper className="h-4 w-4" />
          </span>
          <div className="min-w-0 leading-tight">
            <h1 className="truncate text-[15px] font-semibold tracking-tight text-primary">
              Feed
            </h1>
            <p className="hidden truncate text-[11px] text-muted sm:block">
              Posts, photos, and banter from the group
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Feed ranking"
          className="relative grid shrink-0 grid-cols-2 rounded-full border border-subtle bg-elevated p-1"
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-0.25rem)] rounded-full bg-accent shadow-sm shadow-accent/25 transition-transform duration-200 ease-out dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep ${
              sortMode === "latest" ? "translate-x-full" : "translate-x-0"
            }`}
          />
          <button
            type="button"
            role="tab"
            aria-selected={sortMode === "hot"}
            title="Popular recent posts rise to the top"
            onClick={() => setSortMode("hot")}
            className={`relative z-10 flex items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              sortMode === "hot"
                ? "text-white"
                : "text-secondary hover:text-primary"
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            For You
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sortMode === "latest"}
            title="Newest posts first"
            onClick={() => setSortMode("latest")}
            className={`relative z-10 flex items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              sortMode === "latest"
                ? "text-white"
                : "text-secondary hover:text-primary"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Latest
          </button>
        </div>
      </header>

      {/* Feed Scroll Area */}
      <div className="nerv-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl space-y-4 px-3 py-4 sm:px-5 sm:py-6">
          {/* Post Composer */}
          <form
            onSubmit={handleCreatePost}
            className="rounded-2xl border border-subtle bg-panel/80 p-3 shadow-panel backdrop-blur-xl sm:p-4"
          >
            <div className="flex items-start gap-3">
              <Avatar
                name={profileName}
                color={profile.avatar_color}
                src={profile.avatar_url}
                size="md"
              />
              <textarea
                ref={textareaRef}
                rows={2}
                maxLength={2000}
                value={postText}
                disabled={posting}
                onChange={(e) => {
                  setPostText(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(
                    e.target.scrollHeight,
                    176
                  )}px`;
                  if (composerError) setComposerError(null);
                }}
                onPaste={handleComposerPaste}
                onKeyDown={handleComposerKeyDown}
                placeholder={`Share something with the feed, ${profileName}...`}
                aria-label="Write a feed post"
                className="nerv-scroll-thin min-h-[56px] max-h-44 flex-1 resize-none bg-transparent py-1.5 text-[15px] leading-6 text-primary placeholder-faint outline-none disabled:opacity-60"
              />
            </div>

            {/* Pending image preview */}
            {pendingImage && (
              <div className="relative mt-3 overflow-hidden rounded-xl border border-subtle bg-elevated">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pendingImage.previewUrl}
                  alt="Selected feed image preview"
                  className="max-h-64 w-full object-cover"
                />
                {posting && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-overlay text-xs font-medium text-white backdrop-blur-[2px]">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Uploading...
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 bg-panel/90 px-3 py-2">
                  <p className="min-w-0 truncate text-[11px] text-muted">
                    {pendingImage.file.name} ·{" "}
                    {formatFileSize(pendingImage.file.size)}
                  </p>
                  <button
                    type="button"
                    onClick={clearPendingImage}
                    disabled={posting}
                    title="Remove image"
                    aria-label="Remove attached image"
                    className="shrink-0 rounded-full p-1 text-muted transition hover:bg-hover-strong hover:text-primary disabled:opacity-40"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Composer validation / upload error */}
            {composerError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-medium text-danger-text"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 flex-1">{composerError}</span>
                <button
                  type="button"
                  onClick={() => setComposerError(null)}
                  aria-label="Dismiss error"
                  className="shrink-0 rounded-full p-0.5 transition hover:bg-hover-strong"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-subtle pt-3">
              <div className="flex min-w-0 items-center gap-2">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept={FEED_IMAGE_ACCEPT}
                  onChange={handleImageInputChange}
                  className="hidden"
                  aria-hidden="true"
                  tabIndex={-1}
                />
                <button
                  type="button"
                  disabled={posting}
                  onClick={() => imageInputRef.current?.click()}
                  title="Attach a JPEG, PNG, GIF, or WebP image (max 15 MB)"
                  aria-label="Attach image or GIF"
                  className="flex shrink-0 items-center gap-1.5 rounded-full border border-subtle bg-elevated px-3 py-1.5 text-xs font-medium text-secondary transition hover:border-accent/40 hover:text-primary disabled:opacity-50"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-accent" />
                  Photo / GIF
                </button>
                <span className="hidden truncate text-[11px] text-faint sm:inline">
                  JPEG, PNG, GIF, WebP · max 15 MB
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {postText.length > 1800 && (
                  <span className="text-[11px] font-mono text-warning">
                    {2000 - postText.length}
                  </span>
                )}
                <button
                  type="submit"
                  disabled={posting || (!postText.trim() && !pendingImage)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-accent/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-hover-strong disabled:from-hover-strong disabled:to-hover-strong disabled:text-faint disabled:shadow-none dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep"
                >
                  {posting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  {posting ? "Posting..." : "Post"}
                </button>
              </div>
            </div>
          </form>

          {/* Feed list label */}
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {sortMode === "hot" ? "For You" : "Latest"} ·{" "}
              {sortedPosts.length}{" "}
              {sortedPosts.length === 1 ? "post" : "posts"}
            </h2>
            {sortMode === "hot" && (
              <span className="hidden text-[10px] text-faint sm:inline">
                Popular &amp; recent rise to the top
              </span>
            )}
          </div>

          {/* Posts / Loading / Error / Empty */}
          {loading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-subtle bg-panel/70 p-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 animate-pulse rounded-full bg-hover-strong" />
                    <div className="space-y-1.5">
                      <div className="h-3 w-28 animate-pulse rounded-full bg-hover-strong" />
                      <div className="h-2.5 w-20 animate-pulse rounded-full bg-hover" />
                    </div>
                  </div>
                  <div className="mt-4 space-y-2">
                    <div className="h-3 w-full animate-pulse rounded-full bg-hover" />
                    <div className="h-3 w-3/4 animate-pulse rounded-full bg-hover" />
                  </div>
                </div>
              ))}
            </div>
          ) : feedError ? (
            <div className="rounded-2xl border border-danger/30 bg-danger-soft px-4 py-5 text-center">
              <AlertCircle className="mx-auto mb-2 h-5 w-5 text-danger-text" />
              <p className="text-sm font-medium text-danger-text">
                {feedError}
              </p>
              <button
                type="button"
                onClick={() => void loadFeed()}
                className="mt-3 rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-accent-deep"
              >
                Try again
              </button>
            </div>
          ) : sortedPosts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-strong bg-panel/60 px-5 py-10 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-active text-accent">
                <Newspaper className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-semibold text-primary">
                No posts yet
              </h3>
              <p className="mx-auto mt-1 max-w-xs text-xs text-muted">
                Be the first to share something with the group — write a quick
                update or post a photo above.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {sortedPosts.map(({ post, likeCount, commentCount }) => {
                const author = profileMap.get(post.user_id);
                const authorName = getDisplayName(author);
                const authorColor = author?.avatar_color || "#0A84FF";
                const likedByMe = (likesByPost[post.id] ?? []).some(
                  (like) => like.user_id === profile.id
                );
                const comments = commentsByPost[post.id] ?? [];
                const commentsOpen = expandedComments.has(post.id);
                const canDelete = post.user_id === profile.id || isAdmin;
                const isConfirmingDelete = confirmDeleteId === post.id;
                const isDeleting = deletingPostId === post.id;
                const draft = commentDrafts[post.id] ?? "";
                const isSubmittingComment = submittingCommentFor === post.id;
                const text = post.content.trim();
                const imageAlt = text || `Photo from ${authorName}`;

                return (
                  <article
                    key={post.id}
                    className="overflow-hidden rounded-2xl border border-subtle bg-panel/80 shadow-panel backdrop-blur-xl transition-colors hover:border-strong"
                  >
                    {/* Author row */}
                    <div className="flex items-start gap-3 px-4 pt-4">
                      <Avatar
                        name={authorName}
                        color={authorColor}
                        src={author?.avatar_url}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="truncate text-sm font-semibold text-primary">
                            {authorName}
                          </span>
                          {author?.role === "admin" && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-accent/25 bg-active px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-accent">
                              <Shield className="h-2.5 w-2.5" />
                              Admin
                            </span>
                          )}
                          {post.user_id === profile.id && (
                            <span className="text-[10px] font-medium text-faint">
                              you
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted">
                          {author?.username && (
                            <span className="truncate">@{author.username}</span>
                          )}
                          {author?.username && (
                            <span className="text-faint">·</span>
                          )}
                          <time
                            dateTime={post.created_at}
                            title={formatMessageTimestamp(post.created_at)}
                          >
                            {formatRelativeTime(post.created_at)}
                          </time>
                        </div>
                      </div>

                      {canDelete && !isConfirmingDelete && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(post.id)}
                          title="Delete post"
                          aria-label="Delete post"
                          className="shrink-0 rounded-full p-2 text-muted transition hover:bg-danger-soft hover:text-danger-text"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Inline delete confirmation */}
                    {isConfirmingDelete && (
                      <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2">
                        <span className="text-xs font-medium text-danger-text">
                          Delete this post? This can&apos;t be undone.
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-full px-3 py-1 text-[11px] font-medium text-secondary transition hover:text-primary disabled:opacity-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => void handleDeletePost(post)}
                            className="inline-flex items-center gap-1 rounded-full bg-danger px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-danger-hover disabled:opacity-50"
                          >
                            {isDeleting && (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}
                            Delete
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Post text */}
                    {text && (
                      <p className="whitespace-pre-wrap break-words px-4 pt-3 text-[15px] leading-relaxed text-body">
                        {text}
                      </p>
                    )}

                    {/* Post image */}
                    {post.image_url && (
                      <div className="px-4 pt-3">
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: post.image_url!,
                              alt: imageAlt,
                            })
                          }
                          title="Click to view full size"
                          className="group/img relative block w-full overflow-hidden rounded-xl border border-subtle bg-black/5 focus:outline-none focus:ring-2 focus:ring-accent/40"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={post.image_url}
                            alt={imageAlt}
                            loading="lazy"
                            className="max-h-[520px] w-full object-cover transition duration-200 group-hover/img:brightness-95"
                          />
                        </button>
                      </div>
                    )}

                    {/* Action bar */}
                    <div className="mt-3 flex items-center gap-1 border-t border-subtle px-2.5 py-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleLike(post.id)}
                        aria-pressed={likedByMe}
                        title={likedByMe ? "Unlike this post" : "Like this post"}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                          likedByMe
                            ? "bg-rose-500/10 text-rose-500 hover:bg-rose-500/15"
                            : "text-secondary hover:bg-hover hover:text-primary"
                        }`}
                      >
                        <Heart
                          className={`h-4 w-4 transition-transform ${
                            likedByMe ? "scale-105 fill-current" : ""
                          }`}
                        />
                        <span>{likedByMe ? "Liked" : "Like"}</span>
                        {likeCount > 0 && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                              likedByMe
                                ? "bg-rose-500/15"
                                : "bg-hover-strong"
                            }`}
                          >
                            {likeCount}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleComments(post.id)}
                        aria-expanded={commentsOpen}
                        title={
                          commentsOpen ? "Hide comments" : "Show comments"
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                          commentsOpen
                            ? "bg-active text-accent"
                            : "text-secondary hover:bg-hover hover:text-primary"
                        }`}
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>Comments</span>
                        {commentCount > 0 && (
                          <span className="rounded-full bg-hover-strong px-1.5 py-0.5 text-[10px] font-bold">
                            {commentCount}
                          </span>
                        )}
                      </button>
                    </div>

                    {/* Expandable comments */}
                    {commentsOpen && (
                      <div className="border-t border-subtle bg-elevated/45 px-4 py-3">
                        {comments.length === 0 ? (
                          <p className="pb-2 text-xs text-muted">
                            No comments yet — start the conversation.
                          </p>
                        ) : (
                          <div className="space-y-2.5 pb-3">
                            {comments.map((comment) => {
                              const commentAuthor = profileMap.get(
                                comment.user_id
                              );
                              const commentAuthorName =
                                getDisplayName(commentAuthor);
                              return (
                                <div
                                  key={comment.id}
                                  className="flex items-start gap-2.5"
                                >
                                  <Avatar
                                    name={commentAuthorName}
                                    color={
                                      commentAuthor?.avatar_color || "#0A84FF"
                                    }
                                    src={commentAuthor?.avatar_url}
                                    size="xs"
                                  />
                                  <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm bg-panel px-3 py-2 shadow-sm">
                                    <div className="flex flex-wrap items-center gap-x-1.5 text-[11px]">
                                      <span className="font-semibold text-primary">
                                        {commentAuthorName}
                                      </span>
                                      <time
                                        dateTime={comment.created_at}
                                        title={formatMessageTimestamp(
                                          comment.created_at
                                        )}
                                        className="text-muted"
                                      >
                                        {formatRelativeTime(comment.created_at)}
                                      </time>
                                    </div>
                                    <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-body">
                                      {comment.content}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <form
                          onSubmit={(e) => void handleAddComment(e, post.id)}
                          className="flex items-center gap-2"
                        >
                          <Avatar
                            name={profileName}
                            color={profile.avatar_color}
                            src={profile.avatar_url}
                            size="xs"
                          />
                          <input
                            type="text"
                            maxLength={1000}
                            value={draft}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({
                                ...prev,
                                [post.id]: e.target.value,
                              }))
                            }
                            placeholder="Write a comment..."
                            aria-label={`Comment on ${authorName}'s post`}
                            className="min-w-0 flex-1 rounded-full border border-subtle bg-input px-3.5 py-2 text-xs text-primary placeholder-faint outline-none transition focus:border-accent/60"
                          />
                          <button
                            type="submit"
                            disabled={!draft.trim() || isSubmittingComment}
                            aria-label="Post comment"
                            title="Post comment"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-white shadow-sm shadow-accent/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-hover-strong disabled:from-hover-strong disabled:to-hover-strong disabled:text-faint disabled:shadow-none dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep"
                          >
                            {isSubmittingComment ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </form>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Full-size Image Lightbox */}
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
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
