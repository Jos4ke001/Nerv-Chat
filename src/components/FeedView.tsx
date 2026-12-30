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
  Check,
  Clock,
  ExternalLink,
  Flame,
  Hash,
  Heart,
  ImagePlus,
  Link2,
  Loader2,
  Menu,
  MessageCircle,
  Newspaper,
  Repeat2,
  Send,
  Share2,
  Shield,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  FEED_IMAGE_ACCEPT,
  calculateFeedHotScore,
  compressImageToWebp,
  formatFileSize,
  formatMessageTimestamp,
  formatRelativeTime,
  getDisplayName,
  getMediaExtension,
  validateFeedImage,
} from "@/lib/utils";
import type {
  Channel,
  FeedComment,
  FeedLike,
  FeedPost,
  Profile,
} from "@/types/chat";
import { Avatar } from "./Avatar";

interface FeedViewProps {
  profile: Profile;
  profileMap: Map<string, Profile>;
  isAdmin: boolean;
  channels: Channel[];
  showToast: (message: string, tone?: "info" | "error") => void;
  onOpenMobileMenu: () => void;
  onSharePostToChannel: (
    channelId: string,
    post: FeedPost
  ) => Promise<string | null>;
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
  channels,
  showToast,
  onOpenMobileMenu,
  onSharePostToChannel,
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
  const [pendingRepostIds, setPendingRepostIds] = useState<Set<string>>(
    new Set()
  );
  const [sharePost, setSharePost] = useState<FeedPost | null>(null);
  const [sharingChannelId, setSharingChannelId] = useState<string | null>(null);
  const [shareLinkCopied, setShareLinkCopied] = useState(false);
  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(
    null
  );
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    alt: string;
  } | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingPreviewUrlRef = useRef<string | null>(null);
  const pendingLikesRef = useRef<Set<string>>(new Set());
  const pendingRepostsRef = useRef<Set<string>>(new Set());
  const linkedPostHandledRef = useRef(false);
  const postsRef = useRef<FeedPost[]>([]);

  // Keep latest posts available to realtime handlers
  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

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

  // Close the share sheet on Escape (unless a share is currently in flight)
  useEffect(() => {
    if (!sharePost) return;
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !sharingChannelId) {
        setSharePost(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [sharePost, sharingChannelId]);

  // If the post being shared disappears from the feed, dismiss the share sheet
  useEffect(() => {
    if (!sharePost) return;
    if (!posts.some((post) => post.id === sharePost.id)) {
      setSharePost(null);
    }
  }, [posts, sharePost]);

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

    const rows = (postRows ?? []) as FeedPost[];
    const knownIds = new Set(rows.map((post) => post.id));
    const missingIds = new Set<string>();
    for (const post of rows) {
      if (post.repost_of_id && !knownIds.has(post.repost_of_id)) {
        missingIds.add(post.repost_of_id);
      }
    }

    // A copied post link may point at a post older than the latest 200 rows
    const linkedPostId = new URLSearchParams(window.location.search).get(
      "post"
    );
    if (linkedPostId && !knownIds.has(linkedPostId)) {
      missingIds.add(linkedPostId);
    }

    let extraRoots: FeedPost[] = [];
    if (missingIds.size > 0) {
      const { data: rootRows } = await supabase
        .from("feed_posts")
        .select("*")
        .in("id", Array.from(missingIds));
      extraRoots = ((rootRows ?? []) as FeedPost[]).filter(
        (root) => !knownIds.has(root.id)
      );
    }

    const list = [...rows, ...extraRoots];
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
          const rootId = incoming.repost_of_id ?? null;
          const needsRoot =
            Boolean(rootId) &&
            !postsRef.current.some((p) => p.id === rootId);

          setPosts((prev) =>
            prev.some((p) => p.id === incoming.id) ? prev : [incoming, ...prev]
          );

          // A repost can reference an original post outside the loaded window
          if (needsRoot && rootId) {
            void (async () => {
              const { data } = await supabase
                .from("feed_posts")
                .select("*")
                .eq("id", rootId)
                .maybeSingle();
              if (!data) return;
              const root = data as FeedPost;
              setPosts((prev) =>
                prev.some((p) => p.id === root.id)
                  ? prev
                  : [...prev, root]
              );
            })();
          }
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
          setPosts((prev) =>
            prev.filter(
              (p) => p.id !== deletedId && p.repost_of_id !== deletedId
            )
          );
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
      const uploadFile = await compressImageToWebp(image.file);
      const ext = getMediaExtension(uploadFile);
      const uniqueId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      uploadedPath = `${profile.id}/feed/${uniqueId}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("chat-media")
        .upload(uploadedPath, uploadFile, {
          contentType: uploadFile.type || image.file.type,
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
      const rawPath = url.slice(index + marker.length).split("?")[0];
      let path = rawPath;
      try {
        path = decodeURIComponent(rawPath);
      } catch {
        // Keep rawPath if URI decoding fails
      }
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

    setPosts((prev) =>
      prev.filter((p) => p.id !== post.id && p.repost_of_id !== post.id)
    );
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

  const handleToggleRepost = async (post: FeedPost) => {
    const rootId = post.repost_of_id ?? post.id;
    if (pendingRepostsRef.current.has(rootId)) return;

    pendingRepostsRef.current.add(rootId);
    setPendingRepostIds((prev) => {
      const next = new Set(prev);
      next.add(rootId);
      return next;
    });

    try {
      const existing = posts.find(
        (entry) =>
          entry.repost_of_id === rootId && entry.user_id === profile.id
      );

      if (existing) {
        const { error } = await supabase
          .from("feed_posts")
          .delete()
          .eq("id", existing.id);

        if (error) {
          showToast(`Could not remove repost: ${error.message}`, "error");
          return;
        }

        setPosts((prev) => prev.filter((entry) => entry.id !== existing.id));
        showToast("Repost removed");
        return;
      }

      const { data, error } = await supabase
        .from("feed_posts")
        .insert({
          user_id: profile.id,
          content: "",
          image_url: null,
          repost_of_id: rootId,
        })
        .select()
        .single();

      if (error) {
        if (error.code === "23505") {
          const { data: fresh } = await supabase
            .from("feed_posts")
            .select("*")
            .eq("user_id", profile.id)
            .eq("repost_of_id", rootId)
            .maybeSingle();

          if (fresh) {
            const existingRepost = fresh as FeedPost;
            setPosts((prev) =>
              prev.some((entry) => entry.id === existingRepost.id)
                ? prev
                : [existingRepost, ...prev]
            );
            showToast("Already reposted");
            return;
          }
        }
        showToast(`Could not repost: ${error.message}`, "error");
        return;
      }

      if (data) {
        const created = data as FeedPost;
        setPosts((prev) =>
          prev.some((entry) => entry.id === created.id)
            ? prev
            : [created, ...prev]
        );
      }
      setNowMs(Date.now());
      showToast("Reposted to the feed");
    } finally {
      pendingRepostsRef.current.delete(rootId);
      setPendingRepostIds((prev) => {
        if (!prev.has(rootId)) return prev;
        const next = new Set(prev);
        next.delete(rootId);
        return next;
      });
    }
  };

  const handleCopyPostLink = async (post: FeedPost) => {
    const rootId = post.repost_of_id ?? post.id;
    const link = `${window.location.origin}${window.location.pathname}?post=${encodeURIComponent(
      rootId
    )}#feed`;

    try {
      await navigator.clipboard.writeText(link);
      setShareLinkCopied(true);
      showToast("Post link copied");
      window.setTimeout(() => setShareLinkCopied(false), 1800);
    } catch {
      showToast("Could not copy the post link.", "error");
    }
  };

  const handleShareToChannel = async (channel: Channel) => {
    const target = sharePost;
    if (!target || sharingChannelId) return;

    setSharingChannelId(channel.id);
    const error = await onSharePostToChannel(channel.id, target);
    setSharingChannelId(null);

    if (error) {
      showToast(`Could not share post: ${error}`, "error");
      return;
    }

    setSharePost(null);
    showToast(`Shared to #${channel.name}`);
  };

  const toggleComments = (postId: string) => {
    setExpandedComments((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) next.delete(postId);
      else next.add(postId);
      return next;
    });
  };

  const handleAddComment = async (
    e: FormEvent | undefined,
    rootPostId: string,
    entryId: string
  ) => {
    e?.preventDefault();
    if (submittingCommentFor) return;

    const draft = (commentDrafts[entryId] ?? "").trim();
    if (!draft) return;
    if (draft.length > 1000) {
      showToast("Comments are limited to 1000 characters.", "error");
      return;
    }

    setSubmittingCommentFor(entryId);
    const { data, error } = await supabase
      .from("feed_comments")
      .insert({
        post_id: rootPostId,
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

    setCommentDrafts((prev) => ({ ...prev, [entryId]: "" }));
    if (data) {
      const created = data as FeedComment;
      setCommentsByPost((prev) => {
        const list = prev[rootPostId] ?? [];
        if (list.some((comment) => comment.id === created.id)) return prev;
        return { ...prev, [rootPostId]: [...list, created] };
      });
    }
    setNowMs(Date.now());
  };

  const rootPostsById = useMemo(() => {
    const map = new Map<string, FeedPost>();
    for (const post of posts) {
      if (!post.repost_of_id) map.set(post.id, post);
    }
    return map;
  }, [posts]);

  const repostCountsByPost = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const post of posts) {
      if (!post.repost_of_id) continue;
      counts[post.repost_of_id] = (counts[post.repost_of_id] ?? 0) + 1;
    }
    return counts;
  }, [posts]);

  const myRepostByPost = useMemo(() => {
    const map: Record<string, FeedPost> = {};
    for (const post of posts) {
      if (post.repost_of_id && post.user_id === profile.id) {
        map[post.repost_of_id] = post;
      }
    }
    return map;
  }, [posts, profile.id]);

  const shareChannelsByCategory = useMemo(() => {
    const groups = new Map<string, Channel[]>();
    for (const channel of channels) {
      if (channel.type === "voice") continue;
      const category = channel.category || "ROOMS";
      const list = groups.get(category);
      if (list) list.push(channel);
      else groups.set(category, [channel]);
    }
    return Array.from(groups.entries());
  }, [channels]);

  // Gravity-ranked "For You" vs newest-first "Latest"
  const sortedPosts = useMemo(() => {
    const ranked: Array<{
      post: FeedPost;
      displayPost: FeedPost;
      rootId: string;
      likeCount: number;
      commentCount: number;
      repostCount: number;
    }> = [];

    for (const post of posts) {
      const displayPost = post.repost_of_id
        ? rootPostsById.get(post.repost_of_id)
        : post;
      if (!displayPost) continue;

      ranked.push({
        post,
        displayPost,
        rootId: displayPost.id,
        likeCount: likesByPost[displayPost.id]?.length ?? 0,
        commentCount: commentsByPost[displayPost.id]?.length ?? 0,
        repostCount: repostCountsByPost[displayPost.id] ?? 0,
      });
    }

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
          b.repostCount,
          nowMs
        ) -
        calculateFeedHotScore(
          a.post,
          a.likeCount,
          a.commentCount,
          a.repostCount,
          nowMs
        );
      if (Math.abs(scoreDiff) > 1e-9) return scoreDiff;
      return (
        new Date(b.post.created_at).getTime() -
        new Date(a.post.created_at).getTime()
      );
    });
    return ranked;
  }, [
    posts,
    rootPostsById,
    likesByPost,
    commentsByPost,
    repostCountsByPost,
    sortMode,
    nowMs,
  ]);

  // Jump to the linked post when the feed is opened from a copied post link
  useEffect(() => {
    if (linkedPostHandledRef.current || loading || sortedPosts.length === 0) {
      return;
    }

    const linkedId = new URLSearchParams(window.location.search).get("post");
    if (!linkedId) {
      linkedPostHandledRef.current = true;
      return;
    }

    if (!sortedPosts.some((entry) => entry.rootId === linkedId)) return;

    linkedPostHandledRef.current = true;
    const frame = window.requestAnimationFrame(() => {
      const target =
        Array.from(
          document.querySelectorAll<HTMLElement>("[data-feed-post-id]")
        ).find((element) => element.dataset.feedPostId === linkedId) ?? null;
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedPostId(linkedId);
      window.setTimeout(() => {
        setHighlightedPostId((prev) => (prev === linkedId ? null : prev));
      }, 2200);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [loading, sortedPosts]);

  const profileName = getDisplayName(profile);
  const shareAuthor = sharePost ? profileMap.get(sharePost.user_id) : null;
  const shareAuthorName = getDisplayName(shareAuthor);
  const shareAuthorColor = shareAuthor?.avatar_color || "#0A84FF";
  const shareText = sharePost?.content.trim() ?? "";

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
                  loading="lazy"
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
              {sortedPosts.map(
                ({
                  post,
                  displayPost,
                  rootId,
                  likeCount,
                  commentCount,
                  repostCount,
                }) => {
                  const isRepostEntry = Boolean(post.repost_of_id);
                  const reposter = isRepostEntry
                    ? profileMap.get(post.user_id)
                    : null;
                  const reposterName = getDisplayName(reposter);
                  const author = profileMap.get(displayPost.user_id);
                  const authorName = getDisplayName(author);
                  const authorColor = author?.avatar_color || "#0A84FF";
                  const likedByMe = (likesByPost[rootId] ?? []).some(
                    (like) => like.user_id === profile.id
                  );
                  const comments = commentsByPost[rootId] ?? [];
                  const commentsOpen = expandedComments.has(post.id);
                  const canDelete =
                    !isRepostEntry &&
                    (displayPost.user_id === profile.id || isAdmin);
                  const isConfirmingDelete = confirmDeleteId === post.id;
                  const isDeleting = deletingPostId === post.id;
                  const draft = commentDrafts[post.id] ?? "";
                  const isSubmittingComment = submittingCommentFor === post.id;
                  const repostedByMe = Boolean(myRepostByPost[rootId]);
                  const isReposting = pendingRepostIds.has(rootId);
                  const text = displayPost.content.trim();
                  const imageAlt = text || `Photo from ${authorName}`;
                  const isHighlighted = highlightedPostId === rootId;

                  return (
                    <div
                      key={post.id}
                      data-feed-post-id={rootId}
                      className={`space-y-1.5 rounded-2xl transition-shadow ${
                        isHighlighted
                          ? "ring-2 ring-accent/40 ring-offset-2 ring-offset-chat"
                          : ""
                      }`}
                    >
                      {/* Repost attribution header */}
                      {isRepostEntry && (
                        <div className="flex min-w-0 items-center gap-1.5 px-2 text-[11px] text-muted">
                          <Repeat2 className="h-3.5 w-3.5 shrink-0 text-accent" />
                          <span className="truncate">
                            Reposted by{" "}
                            <span className="font-semibold text-primary">
                              {reposterName}
                            </span>
                            {post.user_id === profile.id && (
                              <span className="font-normal text-faint">
                                {" "}
                                (you)
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 text-faint">·</span>
                          <time
                            dateTime={post.created_at}
                            title={formatMessageTimestamp(post.created_at)}
                            className="shrink-0"
                          >
                            {formatRelativeTime(post.created_at)}
                          </time>
                        </div>
                      )}

                      <article className="overflow-hidden rounded-2xl border border-subtle bg-panel/80 shadow-panel backdrop-blur-xl transition-colors hover:border-strong">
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
                          {displayPost.user_id === profile.id && (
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
                            dateTime={displayPost.created_at}
                            title={formatMessageTimestamp(
                              displayPost.created_at
                            )}
                          >
                            {formatRelativeTime(displayPost.created_at)}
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
                    {displayPost.image_url && (
                      <div className="px-4 pt-3">
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: displayPost.image_url!,
                              alt: imageAlt,
                            })
                          }
                          title="Click to view full size"
                          className="group/img relative block w-full overflow-hidden rounded-xl border border-subtle bg-black/5 focus:outline-none focus:ring-2 focus:ring-accent/40"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={displayPost.image_url}
                            alt={imageAlt}
                            loading="lazy"
                            className="max-h-[520px] w-full object-cover transition duration-200 group-hover/img:brightness-95"
                          />
                        </button>
                      </div>
                    )}

                    {/* Action bar */}
                    <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-subtle px-2.5 py-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleLike(rootId)}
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

                      <button
                        type="button"
                        disabled={isReposting}
                        onClick={() => void handleToggleRepost(displayPost)}
                        aria-pressed={repostedByMe}
                        title={repostedByMe ? "Undo repost" : "Repost this post"}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:cursor-wait disabled:opacity-60 ${
                          repostedByMe
                            ? "bg-voice-active text-online hover:brightness-110"
                            : "text-secondary hover:bg-hover hover:text-primary"
                        }`}
                      >
                        {isReposting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Repeat2
                            className={`h-4 w-4 transition-transform ${
                              repostedByMe ? "scale-105" : ""
                            }`}
                          />
                        )}
                        <span>{repostedByMe ? "Reposted" : "Repost"}</span>
                        {repostCount > 0 && (
                          <span className="rounded-full bg-hover-strong px-1.5 py-0.5 text-[10px] font-bold">
                            {repostCount}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShareLinkCopied(false);
                          setSharePost(displayPost);
                        }}
                        title="Share post"
                        aria-label="Share post"
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-secondary transition hover:bg-hover hover:text-primary"
                      >
                        <Share2 className="h-4 w-4" />
                        <span>Share</span>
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
                          onSubmit={(e) =>
                            void handleAddComment(e, rootId, post.id)
                          }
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
                    </div>
                  );
                }
              )}
            </div>
          )}
        </div>
      </div>

      {/* Share Post Sheet */}
      {sharePost && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Share post"
          className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !sharingChannelId) {
              setSharePost(null);
            }
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-strong bg-panel shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-subtle px-4 py-3">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-primary">Share post</h2>
                <p className="mt-0.5 text-[11px] text-muted">
                  Copy the link or send a preview to a chat channel.
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(sharingChannelId)}
                onClick={() => setSharePost(null)}
                title="Close"
                aria-label="Close share sheet"
                className="shrink-0 rounded-full p-1.5 text-muted transition hover:bg-hover-strong hover:text-primary disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[80dvh] overflow-y-auto p-4">
              {/* Original post preview */}
              <div className="flex items-start gap-3 rounded-xl border border-subtle bg-elevated p-3">
                <Avatar
                  name={shareAuthorName}
                  color={shareAuthorColor}
                  src={shareAuthor?.avatar_url}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-primary">
                    {shareAuthorName}
                  </p>
                  {shareText ? (
                    <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-xs leading-relaxed text-secondary">
                      {shareText}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs italic text-muted">
                      Photo post
                    </p>
                  )}
                  {sharePost.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={sharePost.image_url}
                      alt={shareText || `Photo from ${shareAuthorName}`}
                      loading="lazy"
                      className="mt-2 h-28 w-full rounded-lg object-cover"
                    />
                  )}
                </div>
              </div>

              {/* Copy link */}
              <button
                type="button"
                onClick={() => void handleCopyPostLink(sharePost)}
                className="mt-3 flex w-full items-center gap-3 rounded-xl border border-subtle bg-panel px-3 py-2.5 text-left transition hover:border-accent/40 hover:bg-hover"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                    shareLinkCopied
                      ? "bg-voice-active text-online"
                      : "bg-active text-accent"
                  }`}
                >
                  {shareLinkCopied ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Link2 className="h-4 w-4" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-primary">
                    {shareLinkCopied ? "Link copied" : "Copy Post Link"}
                  </span>
                  <span className="block truncate text-[11px] text-muted">
                    Opens this post directly in the Feed
                  </span>
                </span>
              </button>

              {/* Share to a text channel */}
              <div className="mt-4">
                <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Share to a Chat Channel
                </p>
                {shareChannelsByCategory.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-dashed border-strong px-3 py-4 text-center text-xs text-muted">
                    No chat channels available yet.
                  </p>
                ) : (
                  <div className="mt-2 space-y-3">
                    {shareChannelsByCategory.map(([category, list]) => (
                      <div key={category}>
                        <p className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-faint">
                          {category}
                        </p>
                        <div className="space-y-1">
                          {list.map((channel) => {
                            const isSharingThis =
                              sharingChannelId === channel.id;
                            return (
                              <button
                                key={channel.id}
                                type="button"
                                disabled={Boolean(sharingChannelId)}
                                onClick={() =>
                                  void handleShareToChannel(channel)
                                }
                                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-hover disabled:cursor-wait disabled:opacity-60"
                              >
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-hover text-accent">
                                  <Hash className="h-4 w-4" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-medium text-primary">
                                    #{channel.name}
                                  </span>
                                  {channel.topic && (
                                    <span className="block truncate text-[11px] text-muted">
                                      {channel.topic}
                                    </span>
                                  )}
                                </span>
                                {isSharingThis ? (
                                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent" />
                                ) : (
                                  <Send className="h-3.5 w-3.5 shrink-0 text-muted" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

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
            loading="lazy"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
