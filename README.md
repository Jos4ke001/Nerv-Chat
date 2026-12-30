# Fugitive — Real-Time Chat, Voice & Social Feed Progressive Web App

**Live Demo:** [hearth-chat-eight.vercel.app](https://hearth-chat-eight.vercel.app)

Fugitive;NERV02 is a full-stack, cross-platform Progressive Web App (PWA) designed for private communities and friend groups. Built with an iMessage-inspired floating panel interface (supporting both Dark Mode and warm Light Mode), it combines real-time messaging, 20 MB media sharing (with client-side WebP compression), low-latency WebRTC voice channels, a ranked Social Feed, and "no-Nitro" profile customization.

---

## Key Features

### Real-Time Chat & Media Sharing
* **Floating Panel UI (Dark & Warm Light Mode):** Responsive desktop and mobile layout featuring frosted-glass headers, `rounded-2xl` floating panels, and a persistent Light/Dark theme switcher.
* **20 MB Chat Media Pipeline:** Drag-and-drop, clipboard-paste, or upload images, animated GIFs, and inline HTML5 videos (MP4, WebM, MOV) rendered borderless inside chat bubbles via Supabase Storage, with client-side WebP compression for static images.
* **Interactive Messaging:** Real-time typing indicators, unread badges, date dividers, inline message editing/deletion, and live emoji tapback reactions (`message_reactions`).

### Dedicated Social Feed & Ranking Algorithm
* **Seamless Chat / Feed Switcher:** Toggle instantly between real-time chat rooms and a dedicated community Feed without losing scroll position or message drafts.
* **15 MB Image & GIF Posts:** Validated image-only post composer (JPEG, PNG, GIF, WebP) with lightbox previews, real-time likes, expandable comment threads, and one-tap reposts with `Reposted by` attribution.
* **Share Posts Anywhere:** Copy a deep link that jumps straight to a Feed post (`?post=...#feed`) or share an embedded Feed preview card to any chat channel — reusing the original attachment URL with no media re-upload.
* **For You (Hot) vs. Latest Ranking:** Ranks posts dynamically using a time-decay gravity engagement formula `(likes * 2 + comments * 3 + reposts * 4 + 1) / (hoursSincePosted + 2)^1.5` alongside chronological sorting.

### Low-Latency Voice Channels (WebRTC)
* **LiveKit Audio Rooms:** Dedicated **VOICE CHANNELS** section powered by LiveKit Cloud with server-side JWT token generation (`/api/livekit/token`).
* **Pre-Join Live Presence:** Real-time participant tracking via Supabase Realtime Presence so members see who is active in a voice channel before joining.
* **Non-Blocking Docked Controls:** Active voice bar docked cleanly inside the sidebar with live speaking rings, mute toggles, and disconnect controls—allowing uninterrupted texting while in voice chat.

### Custom Profile Themes & Admin Moderation
* **Free Profile Customization:** Animated GIF or static avatars, custom cover banners, bios, and 6 selectable profile card themes (e.g., *Crimson Eva*, *Cyber Neon*, *Sunset Gold*).
* **Granular Admin Controls:** Role-based permissions (`SECURITY DEFINER` RLS checks) allowing admins to customize the server name/icon/banner, set per-channel wallpapers and bubble accent colors, manage channel groups (`+ New Group`), promote/demote admins, and moderate members or messages.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS |
| **Backend & Database** | Supabase (PostgreSQL, Auth, Realtime Presence, Storage, RLS) |
| **Voice Infrastructure** | LiveKit Cloud (`livekit-client`, `@livekit/components-react`, `livekit-server-sdk`) |
| **Deployment & CI/CD** | Vercel (Automated GitHub branch previews & production deployments) |

---

## Architecture & Engineering Highlights

* **Database Security (RLS):** Engineered PostgreSQL Row-Level Security policies across 8+ relational tables (`profiles`, `channels`, `messages`, `message_reactions`, `server_settings`, `feed_posts`, `feed_likes`, `feed_comments`) using non-recursive `SECURITY DEFINER` helper functions.
* **Tiered Storage Validation:** Enforced client- and bucket-level MIME filtering and size caps (20 MB for chat attachments and wallpapers; 15 MB image-only for Feed posts; 7 MB GIF / 6 MB static image for profile & server branding) with PostgREST schema cache synchronization.
* **Collaborator Workflow:** Built using Git feature branches, pull requests, rebase conflict resolution, and automated Vercel production builds.

---

## Local Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Jos4ke001/Nerv-Chat.git
   cd Nerv-Chat
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   Create a `.env.local` file in the root directory:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
   NEXT_PUBLIC_LIVEKIT_URL=wss://your-project.livekit.cloud
   LIVEKIT_API_KEY=your_livekit_api_key
   LIVEKIT_API_SECRET=your_livekit_api_secret
   ```

4. **Run the development server:**
   ```bash
   npm run dev
   ```
