Project Handoff: NERV02 (hearth-chat)


1. Current Tech Stack & Environment

• Local Path: C:\Users\Admin2\.gemini\antigravity\scratch\hearth-chat
• Repository: https://github.com/Jos4ke001/Nerv-Chat (main branch auto-deploys to Vercel)
• Live URL: https://hearth-chat-eight.vercel.app
• Frontend: Next.js 16 (App Router, Turbopack), React, TypeScript, Tailwind CSS (PWA-enabled)
• Backend & Storage: Supabase (PostgreSQL, Email+Password Auth, Realtime Presence/Postgres Changes, public Storage bucket chat-media)
• Voice Chat: LiveKit Cloud (@livekit/components-react, livekit-client, livekit-server-sdk) via /api/livekit/token
• Env Vars (.env.local & Vercel): NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET

2. Working Features

• UI & Theme: iMessage-inspired floating panel layout (10px padding, rounded-2xl corners) with Dark Mode and warm Light Mode (#FAF9F6 canvas, #F2F0EB sidebar, #EAE7E1 incoming bubbles, #007AFF outgoing bubbles) toggled via CSS variables/Tailwind dark: classes.
• Real-Time Chat & Media:
	• Sequential channel groups (channels.position, TEXT ordered first, admin ↑/↓ reordering).
	• Borderless media uploads (drag-and-drop, paste, picker): static images auto-compressed client-side to WebP (max 1920px, 0.82 quality), GIFs untouched, videos capped at 20 MB (preload="metadata"), images use loading="lazy".
	• Subtle contrast shadow vignette on text bubbles + radial vignette overlay when custom channel wallpapers (channels.background_url) are active; per-channel bubble accent colors (channels.accent_color).
	• Real-time emoji tapback reactions (message_reactions), message editing/deletion (authors + admins), and Feed-to-Chat share preview cards (feed_post_id, feed_post_snapshot).
• Voice Channels (VOICE CHANNELS):
	• LiveKit WebRTC rooms with pre-join participant previews via Supabase Realtime Presence.
	• Non-blocking active voice bar docked in the left sidebar above the user footer, showing custom user avatars (avatar_url) and speaking rings.
• Social Feed (Chat / Feed Switcher):
	• Dedicated Feed view (FeedView.tsx) with 15 MB image/GIF-only post limit, real-time likes (feed_likes), comments (feed_comments), reposts (repost_of_id), and For You (gravity ranking) vs. Latest sorting.
• Profiles & Admin Moderation:
	• Custom user avatars (avatar_url), cover banners (banner_url), bios, and 6 profile themes (profiles.profile_theme, e.g., crimson-eva).
	• Role-based admin controls (public.is_admin() SECURITY DEFINER RLS helper): promote/demote admins, rename/kick members, create/rename/delete channels & groups, and customize server name/icon/banner (server_settings table, id = 1).

3. Key Architectural Decisions & Rules

• RLS Recursion Prevention: All admin RLS policies must use public.is_admin() (SECURITY DEFINER)—never query profiles directly inside a profiles policy.
• No Email Confirmation / No Join Gate: Email confirmation is intentionally OFF in Supabase Auth; all authenticated users have immediate access without approval gates.
• Bandwidth Guardrails: Keep client-side WebP compression active for static images, loading="lazy" on <img>, preload="metadata" on <video>, and 20 MB max video size to stay well within Supabase Free Tier limits.
• AI Workflow Rules: Do not run terminal commands or open preview browsers inside AI agent loops; user builds/pushes manually in PowerShell (npm.cmd run build, git add ., git commit, git pull --rebase origin main, git push origin main).

4. Open / Pending Items

1. Profile & Server Branding Upload Caps: Enforce 7 MB max for animated GIFs (image/gif) and 6 MB max for static images (JPEG/PNG/WebP) specifically on user avatars/banners and server icons/banners (if not yet applied).
2. Server Settings Modal Polish: Nudge the Change Banner button in the Server Settings modal to the top-right of the banner preview so it doesn't overlap the circular server icon.
3. Optional Next Steps: Rename Vercel subdomain to nerv02.vercel.app and wrap the live URL into a ~5–10 MB Windows .exe 