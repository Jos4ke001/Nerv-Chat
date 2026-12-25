export interface ServerSettings {
  id: number;
  name: string;
  avatar_url: string | null;
  banner_url: string | null;
}

export interface Profile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_color: string;
  avatar_url?: string | null;
  banner_url?: string | null;
  role?: "admin" | "member" | string | null;
  bio?: string | null;
  status?: string | null;
  profile_theme?: string | null;
  created_at: string;
}

export interface Channel {
  id: string;
  name: string;
  topic: string | null;
  category: string;
  position: number;
  type: "text" | "voice";
  created_by: string | null;
  created_at: string;
  background_url?: string | null;
  accent_color?: string | null;
}

export type MessageAttachmentType = "image" | "video" | "feed_post";

export interface SharedFeedPostSnapshot {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  author_name?: string | null;
  author_username?: string | null;
  author_color?: string | null;
  author_avatar_url?: string | null;
}

export interface ChatMessage {
  id: string;
  channel_id: string;
  user_id: string;
  content: string;
  attachment_url?: string | null;
  attachment_type?: MessageAttachmentType | null;
  feed_post_id?: string | null;
  feed_post_snapshot?: SharedFeedPostSnapshot | null;
  reply_to_id?: string | null;
  reply_to?: {
    id: string;
    content: string;
    user_id: string;
    attachment_type?: MessageAttachmentType | null;
    attachment_url?: string | null;
  } | null;
  created_at: string;
  updated_at: string | null;
  profile?: Profile | null;
}

export interface MessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface FeedPost {
  id: string;
  user_id: string;
  content: string;
  image_url: string | null;
  repost_of_id?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface FeedLike {
  id: string;
  post_id: string;
  user_id: string;
  created_at: string;
}

export interface FeedComment {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string;
}

export interface PresenceMember {
  user_id: string;
  username: string;
  display_name: string;
  avatar_color: string;
  avatar_url?: string | null;
  online_at: string;
  voice_channel_id?: string | null;
}
