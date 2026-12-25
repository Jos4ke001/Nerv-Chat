# Nerv — Friend Group Chat PWA

A dark-mode, iMessage/Telegram-inspired Progressive Web App built with **Next.js (App Router)**, **Tailwind CSS**, and **Supabase** for authentication, real-time text chat channels, typing indicators, and online member presence — plus **LiveKit Cloud** voice channels.

---

## Quick Start: Where to Paste Your Supabase URL & Anon Key

### 1. Create a Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a new free project.
2. Wait ~1 minute for the database to finish provisioning.

### 2. Run the Database Schema (One Click)
1. In your Supabase Dashboard, open **SQL Editor** in the left sidebar.
2. Click **New query**.
3. Copy the entire contents of [`supabase/schema.sql`](./supabase/schema.sql) and paste it into the editor.
4. Click **Run**.

This creates:
- `profiles` (usernames, display names, avatar colors + auto-profile trigger on sign-up)
- `channels` (pre-seeded with `#general`, `#random`, `#gaming`, `#music`, and `#media`)
- `messages` (real-time enabled with Row Level Security so users can only edit/delete their own messages)
- `feed_posts`, `feed_likes`, and `feed_comments` (Social Feed posts, likes, and comments — re-run `schema.sql` after pulling this update)

### 3. Find Your Supabase URL and Anon Key
In your Supabase Dashboard, open:
- **Project Settings → API** (or **Project Settings → API Keys**)

Copy:
- **Project URL** — looks like `https://abcdefghijklmno.supabase.co`
- **anon / public key** (or **Publishable key** starting with `sb_publishable_...`)

### 4. Paste Them Into `.env.local`
Open the file [`.env.local`](./.env.local) in the root of this project and replace the two placeholder lines:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_ANON_OR_PUBLISHABLE_KEY
```

*(There is also a template at `.env.local.example`.)*

### 5. Optional: Instant Friend Sign-Up (Skip Email Verification)
For a small friend group, you can disable email confirmation so friends can chat immediately after registering:
- Supabase Dashboard → **Authentication → Sign In / Providers → Email**
- Turn **OFF** `Confirm email` and click **Save**.

### 6. Run the App
```bash
npm install
npm run dev
```
*(If you were already running `npm run dev` before editing `.env.local`, press `Ctrl + C` and start it again so Next.js loads the new env vars.)*

Open `http://localhost:3000` in your browser. If your keys aren't pasted yet, Hearth will display an in-app **Connect Supabase** setup screen instead of crashing.

---

## Voice Channels (LiveKit Cloud)

Hearth includes Discord-style **voice channels** powered by [LiveKit Cloud](https://cloud.livekit.io). Audio is routed through a LiveKit project you create yourself — the app never sees your API secret in the browser.

### 1. Create a LiveKit Project
1. Sign up at [cloud.livekit.io](https://cloud.livekit.io) and create a project.
2. Open your project's **Settings** page.

### 2. Copy Your Credentials
- **API Key** and **API Secret** — server-only; the secret is used solely by the `/api/livekit/token` route to sign join tokens.
- **WebSocket URL** — looks like `wss://your-project.livekit.cloud`.

### 3. Add Them to `.env.local`
Append to [.env.local](./.env.local) (a template lives at `.env.local.example`):

```env
LIVEKIT_API_KEY=YOUR_LIVEKIT_API_KEY
LIVEKIT_API_SECRET=YOUR_LIVEKIT_API_SECRET
NEXT_PUBLIC_LIVEKIT_URL=wss://your-project.livekit.cloud
```

Then restart `npm run dev` so Next.js loads the new variables.

### 4. Update the Database (If Needed)
If your Supabase project was created **before** voice channels existed, re-run [`supabase/schema.sql`](./supabase/schema.sql) in the SQL Editor. It is safe to re-run — it adds the `type` column (`text` | `voice`) to `channels` with `add column if not exists`.

### 5. Deploying to Vercel
Vercel does not read `.env.local`. Add the same three variables under **Project → Settings → Environment Variables**.

### Using Voice Channels
- Click the **+** next to a category and pick **Voice** as the room type.
- Click a voice channel in the sidebar to join — a voice bar appears at the bottom of the screen.
- Toggle your mic with the mic button; leave with the red phone button.
- The connection stays alive while you switch text channels; joining another voice channel leaves the current one.
- Without LiveKit env vars set, clicking a voice channel shows a "not configured" message instead of crashing.

---

## Install as a PWA (Desktop & Phone)
Build and run in production mode so the service worker registers:
```bash
npm run build
npm run start
```
Then:
- **Chrome / Edge (Desktop):** Click the install icon in the address bar, or click **Install Hearth App** inside the app sidebar.
- **Android (Chrome):** Menu (⋮) → **Add to Home screen / Install app**.
- **iPhone / iPad (Safari):** **Share** → **Add to Home Screen**.

---

## Features Included
- Dark-mode iMessage/Telegram-inspired layout (collapsible channel categories, chat feed, centered Room Info & Members sheet, mobile drawers)
- Email/password authentication with display name & avatar color picker
- Profile settings modal with Cover Picture & Profile Picture uploads to `chat-media`, display name, and bio (gradient cover fallback based on avatar color)
- Admin Server Settings modal (`server_settings`, id = 1) for the sidebar server name, circular icon, and Room Info cover banner, uploaded to `chat-media` and synced live via Realtime
- Real-time messages, edits, deletes, and unread channel indicators via Supabase Realtime
- Dedicated Social Feed alongside Chat (sidebar Chat / Feed pill): text + image/GIF posts (15 MB cap, no videos), likes, expandable comments, author/admin post deletion, and a "For You" gravity-ranked vs "Latest" chronological toggle
- Live online/offline member list via Supabase Presence
- Live typing indicators via Supabase Broadcast
- Create new text or voice channels right from the sidebar
- Discord-style voice channels (LiveKit Cloud): join/leave, mute, speaking indicators, and a persistent voice bar that survives channel switching
- Installable Progressive Web App with Web App Manifest, custom icons, and lightweight service worker
