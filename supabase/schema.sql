-- ============================================================
-- Hearth Friend Group Chat — Supabase Database Setup
-- Paste this entire file into Supabase Dashboard -> SQL Editor
-- and click "Run". Safe to re-run (idempotent).
-- ============================================================

-- 1. Profiles table (linked 1-to-1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  display_name text,
  avatar_color text not null default '#5865F2',
  created_at timestamptz not null default now()
);

-- 1b. Profile role (admin | member) — safe to re-run
alter table public.profiles
  add column if not exists role text not null default 'member'
  check (role in ('admin', 'member'));

-- 1c. Profile pictures, cover banner, and bio — safe to re-run
alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists banner_url text,
  add column if not exists bio text,
  add column if not exists status text;

-- 1d. Curated profile card theme — safe to re-run
alter table public.profiles
  add column if not exists profile_theme text not null default 'default'
  check (profile_theme in (
    'default',
    'cyber-neon',
    'sunset-gold',
    'emerald-matrix',
    'midnight-indigo',
    'crimson-eva'
  ));

-- 2. Text channels table
create table if not exists public.channels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name ~ '^[a-z0-9][a-z0-9-]{0,31}$'),
  topic text,
  category text not null default 'HANGOUT',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 2b. Channel type (text | voice) — added after initial release, safe to re-run
alter table public.channels
  add column if not exists type text not null default 'text'
  check (type in ('text','voice'));

-- 2c. Admin wallpaper & outgoing bubble color per channel — safe to re-run
alter table public.channels
  add column if not exists background_url text,
  add column if not exists accent_color text;

-- 2d. Channel group ordering position (lower appears first) — safe to re-run
alter table public.channels
  add column if not exists position integer not null default 10;

-- 3. Messages table
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  content text not null default '',
  attachment_url text,
  attachment_type text check (attachment_type in ('image', 'video', 'feed_post')),
  feed_post_id uuid,
  feed_post_snapshot jsonb,
  reply_to_id uuid references public.messages (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  constraint messages_content_or_attachment_check check (
    char_length(content) <= 2000
    and (
      char_length(btrim(content)) > 0
      or attachment_url is not null
      or feed_post_id is not null
      or feed_post_snapshot is not null
    )
  )
);

-- 3b. Media attachment columns — safe to re-run on existing databases
alter table public.messages
  add column if not exists attachment_url text,
  add column if not exists attachment_type text
  check (attachment_type in ('image', 'video', 'feed_post'));

-- 3b-ii. Message reply reference — safe to re-run on existing databases
alter table public.messages
  add column if not exists reply_to_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.messages'::regclass
      and conname = 'messages_reply_to_id_fkey'
  ) then
    alter table public.messages
      add constraint messages_reply_to_id_fkey
      foreign key (reply_to_id) references public.messages (id) on delete set null;
  end if;
end $$;

-- Ensure existing databases allow empty content when an attachment is present
do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'messages'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%btrim(content)%'
      and con.conname <> 'messages_content_or_attachment_check'
  loop
    execute format('alter table public.messages drop constraint %I', constraint_name);
  end loop;

  if not exists (
    select 1
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'messages'
      and con.conname = 'messages_content_or_attachment_check'
  ) then
    alter table public.messages
      add constraint messages_content_or_attachment_check check (
        char_length(content) <= 2000
        and (
          char_length(btrim(content)) > 0
          or attachment_url is not null
          or feed_post_id is not null
          or feed_post_snapshot is not null
        )
      );
  end if;
end $$;

create index if not exists channels_created_by_idx
  on public.channels (created_by);

create index if not exists messages_channel_created_at_idx
  on public.messages (channel_id, created_at desc);

create index if not exists messages_user_id_idx
  on public.messages (user_id);

create index if not exists messages_reply_to_id_idx
  on public.messages (reply_to_id)
  where reply_to_id is not null;

-- 3c. Emoji tapback reactions
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (char_length(emoji) <= 16),
  created_at timestamptz not null default now(),
  constraint message_reactions_unique unique (message_id, user_id, emoji)
);

create index if not exists message_reactions_message_id_idx
  on public.message_reactions (message_id);

-- Include all old columns in Realtime DELETE payloads
alter table public.message_reactions replica identity full;

-- 4. Helper for non-recursive admin RLS checks (SECURITY DEFINER)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 4b. Enable Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.channels enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;

-- Profiles policies
drop policy if exists "Authenticated users can view profiles" on public.profiles;
create policy "Authenticated users can view profiles"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Admins can update any profile" on public.profiles;
create policy "Admins can update any profile"
  on public.profiles for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete member profiles" on public.profiles;
create policy "Admins can delete member profiles"
  on public.profiles for delete
  to authenticated
  using (
    (select auth.uid()) <> id
    and public.is_admin()
  );

-- Channels policies
drop policy if exists "Authenticated users can view channels" on public.channels;
create policy "Authenticated users can view channels"
  on public.channels for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can create channels" on public.channels;
create policy "Authenticated users can create channels"
  on public.channels for insert
  to authenticated
  with check ((select auth.uid()) = created_by);

drop policy if exists "Channel creator can delete custom channels" on public.channels;
create policy "Channel creator can delete custom channels"
  on public.channels for delete
  to authenticated
  using ((select auth.uid()) = created_by and name <> 'general');

drop policy if exists "Admins can update channels" on public.channels;
create policy "Admins can update channels"
  on public.channels for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete channels" on public.channels;
create policy "Admins can delete channels"
  on public.channels for delete
  to authenticated
  using (public.is_admin());

-- Messages policies
drop policy if exists "Authenticated users can view messages" on public.messages;
create policy "Authenticated users can view messages"
  on public.messages for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can send messages" on public.messages;
create policy "Authenticated users can send messages"
  on public.messages for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can edit own messages" on public.messages;
create policy "Users can edit own messages"
  on public.messages for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own messages" on public.messages;
drop policy if exists "Authors and admins can delete messages" on public.messages;
create policy "Authors and admins can delete messages"
  on public.messages for delete
  to authenticated
  using ((select auth.uid()) = user_id or public.is_admin());

-- Message reactions policies
drop policy if exists "Authenticated users can view reactions" on public.message_reactions;
create policy "Authenticated users can view reactions"
  on public.message_reactions for select
  to authenticated
  using (true);

drop policy if exists "Users can add own reactions" on public.message_reactions;
create policy "Users can add own reactions"
  on public.message_reactions for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can remove own reactions" on public.message_reactions;
create policy "Users can remove own reactions"
  on public.message_reactions for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 5. Automatically create a profile when someone signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_username text;
  clean_username text;
  final_username text;
  chosen_color text;
begin
  raw_username := coalesce(
    new.raw_user_meta_data ->> 'username',
    split_part(new.email, '@', 1),
    'friend'
  );

  clean_username := lower(regexp_replace(raw_username, '[^a-zA-Z0-9_-]', '', 'g'));
  if clean_username = '' then
    clean_username := 'friend';
  end if;

  final_username := left(clean_username, 24);

  -- Append short id suffix if username is already taken
  if exists (select 1 from public.profiles where username = final_username) then
    final_username := left(clean_username, 19) || '-' || left(new.id::text, 4);
  end if;

  chosen_color := coalesce(
    nullif(new.raw_user_meta_data ->> 'avatar_color', ''),
    (array['#5865F2', '#57F287', '#FEE75C', '#EB459E', '#3BA55D', '#FAA61A', '#1ABC9C', '#9B59B6'])
      [1 + floor(random() * 8)::int]
  );

  insert into public.profiles (id, username, display_name, avatar_color)
  values (
    new.id,
    final_username,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), raw_username),
    chosen_color
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Lock down trigger function so it cannot be called directly via the Data API
revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 6. Seed starter friend group channels
insert into public.channels (name, topic, category)
values
  ('general', 'Main hangout — say hi and drop whatever is on your mind.', 'HANGOUT'),
  ('random', 'Shower thoughts, links, chaos, and late-night tangents.', 'HANGOUT'),
  ('gaming', 'Squad up, clip highlights, and game night planning.', 'INTERESTS'),
  ('music', 'Share tracks, playlists, and what is on repeat today.', 'INTERESTS'),
  ('media', 'Movies, shows, memes, and screenshots.', 'INTERESTS')
on conflict (name) do nothing;

-- 7. Enable Supabase Realtime for live chat & channel list updates
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'channels'
  ) then
    alter publication supabase_realtime add table public.channels;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_reactions'
  ) then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;

-- 8. Supabase Storage bucket for chat media (20 MB max to protect free tier, images/GIFs/videos only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-media',
  'chat-media',
  true,
  20971520,
  array[
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'video/mp4',
    'video/webm',
    'video/quicktime'
  ]
)
on conflict (id) do update set
  public = true,
  file_size_limit = 20971520,
  allowed_mime_types = array[
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'video/mp4',
    'video/webm',
    'video/quicktime'
  ];

drop policy if exists "Public can view chat media" on storage.objects;
create policy "Public can view chat media"
  on storage.objects for select
  to public
  using (bucket_id = 'chat-media');

drop policy if exists "Authenticated users can upload chat media" on storage.objects;
create policy "Authenticated users can upload chat media"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can delete own chat media" on storage.objects;
create policy "Users can delete own chat media"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 9. Server identity (singleton row id = 1: name, icon, cover banner)
create table if not exists public.server_settings (
  id integer primary key default 1 check (id = 1),
  name text not null default '[NERV]' check (char_length(btrim(name)) between 1 and 32),
  avatar_url text,
  banner_url text
);

insert into public.server_settings (id, name)
values (1, '[NERV]')
on conflict (id) do nothing;

alter table public.server_settings enable row level security;

drop policy if exists "Authenticated users can view server settings" on public.server_settings;
create policy "Authenticated users can view server settings"
  on public.server_settings for select
  to authenticated
  using (true);

drop policy if exists "Admins can insert server settings" on public.server_settings;
create policy "Admins can insert server settings"
  on public.server_settings for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can update server settings" on public.server_settings;
create policy "Admins can update server settings"
  on public.server_settings for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Realtime publication for server identity updates
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'server_settings'
  ) then
    alter publication supabase_realtime add table public.server_settings;
  end if;
end $$;

-- ============================================================
-- 10. Social Feed — posts, reposts, likes, comments, and chat share previews
-- ============================================================

create table if not exists public.feed_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  content text not null default '',
  image_url text,
  repost_of_id uuid references public.feed_posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  constraint feed_posts_content_or_image_check check (
    char_length(content) <= 2000
    and (
      char_length(btrim(content)) > 0
      or image_url is not null
      or repost_of_id is not null
    )
  ),
  constraint feed_posts_no_self_repost_check check (
    repost_of_id is null or repost_of_id <> id
  )
);

-- 10a. Reposts — safe to re-run on existing databases
alter table public.feed_posts
  add column if not exists repost_of_id uuid references public.feed_posts (id) on delete cascade;

alter table public.feed_posts
  drop constraint if exists feed_posts_content_or_image_check;
alter table public.feed_posts
  add constraint feed_posts_content_or_image_check check (
    char_length(content) <= 2000
    and (
      char_length(btrim(content)) > 0
      or image_url is not null
      or repost_of_id is not null
    )
  );

alter table public.feed_posts
  drop constraint if exists feed_posts_no_self_repost_check;
alter table public.feed_posts
  add constraint feed_posts_no_self_repost_check check (
    repost_of_id is null or repost_of_id <> id
  );

create index if not exists feed_posts_created_at_idx
  on public.feed_posts (created_at desc);

create index if not exists feed_posts_user_id_idx
  on public.feed_posts (user_id);

create index if not exists feed_posts_repost_of_id_idx
  on public.feed_posts (repost_of_id);

create unique index if not exists feed_posts_user_repost_unique
  on public.feed_posts (user_id, repost_of_id)
  where repost_of_id is not null;

-- 10b. Shared Feed post previews in chat — reuses attachment_url, no media uploads
alter table public.messages
  add column if not exists feed_post_id uuid,
  add column if not exists feed_post_snapshot jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.messages'::regclass
      and conname = 'messages_feed_post_id_fkey'
  ) then
    alter table public.messages
      add constraint messages_feed_post_id_fkey
      foreign key (feed_post_id) references public.feed_posts (id) on delete set null;
  end if;
end $$;

create index if not exists messages_feed_post_id_idx
  on public.messages (feed_post_id)
  where feed_post_id is not null;

-- Refresh message checks so feed_post previews are valid even without text or images
do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'messages'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%attachment_type%'
  loop
    execute format('alter table public.messages drop constraint %I', constraint_name);
  end loop;
end $$;

alter table public.messages
  drop constraint if exists messages_attachment_type_check;
alter table public.messages
  add constraint messages_attachment_type_check
  check (attachment_type in ('image', 'video', 'feed_post'));

alter table public.messages
  drop constraint if exists messages_content_or_attachment_check;
alter table public.messages
  add constraint messages_content_or_attachment_check check (
    char_length(content) <= 2000
    and (
      char_length(btrim(content)) > 0
      or attachment_url is not null
      or feed_post_id is not null
      or feed_post_snapshot is not null
    )
  );

create table if not exists public.feed_likes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.feed_posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint feed_likes_post_user_unique unique (post_id, user_id)
);

create index if not exists feed_likes_post_id_idx
  on public.feed_likes (post_id);

create table if not exists public.feed_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.feed_posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists feed_comments_post_created_at_idx
  on public.feed_comments (post_id, created_at asc);

-- Include all columns in Realtime DELETE payloads
alter table public.feed_posts replica identity full;
alter table public.feed_likes replica identity full;
alter table public.feed_comments replica identity full;

-- Enable Row Level Security
alter table public.feed_posts enable row level security;
alter table public.feed_likes enable row level security;
alter table public.feed_comments enable row level security;

-- feed_posts policies
drop policy if exists "Authenticated users can view feed posts" on public.feed_posts;
create policy "Authenticated users can view feed posts"
  on public.feed_posts for select
  to authenticated
  using (true);

drop policy if exists "Users can create own feed posts" on public.feed_posts;
create policy "Users can create own feed posts"
  on public.feed_posts for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Authors can update own feed posts" on public.feed_posts;
create policy "Authors can update own feed posts"
  on public.feed_posts for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Authors and admins can delete feed posts" on public.feed_posts;
create policy "Authors and admins can delete feed posts"
  on public.feed_posts for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    or public.is_admin()
  );

-- feed_likes policies (one like per user per post)
drop policy if exists "Authenticated users can view feed likes" on public.feed_likes;
create policy "Authenticated users can view feed likes"
  on public.feed_likes for select
  to authenticated
  using (true);

drop policy if exists "Users can like feed posts" on public.feed_likes;
create policy "Users can like feed posts"
  on public.feed_likes for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can remove own feed likes" on public.feed_likes;
create policy "Users can remove own feed likes"
  on public.feed_likes for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- feed_comments policies
drop policy if exists "Authenticated users can view feed comments" on public.feed_comments;
create policy "Authenticated users can view feed comments"
  on public.feed_comments for select
  to authenticated
  using (true);

drop policy if exists "Users can comment on feed posts" on public.feed_comments;
create policy "Users can comment on feed posts"
  on public.feed_comments for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Comment authors and admins can delete feed comments" on public.feed_comments;
create policy "Comment authors and admins can delete feed comments"
  on public.feed_comments for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    or public.is_admin()
  );

-- Realtime for live feed posts, likes, and comments
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'feed_posts'
  ) then
    alter publication supabase_realtime add table public.feed_posts;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'feed_likes'
  ) then
    alter publication supabase_realtime add table public.feed_likes;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'feed_comments'
  ) then
    alter publication supabase_realtime add table public.feed_comments;
  end if;
end $$;

-- Feed images upload to the existing 'chat-media' bucket under <uid>/feed/...
-- Client validation enforces JPEG/PNG/GIF/WebP only and a 15 MB max size.
