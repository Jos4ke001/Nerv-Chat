# Hearth — Friend Group Chat PWA

A dark-mode, Discord-style Progressive Web App built with **Next.js (App Router)**, **Tailwind CSS**, and **Supabase** for authentication, real-time text chat channels, typing indicators, and online member presence.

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
- Dark-mode Discord-inspired layout (server rail, collapsible channel categories, chat feed, toggleable member list, mobile drawers)
- Email/password authentication with display name & avatar color picker
- Profile settings modal (update display name & avatar color live across all members)
- Real-time messages, edits, deletes, and unread channel indicators via Supabase Realtime
- Live online/offline member list via Supabase Presence
- Live typing indicators via Supabase Broadcast
- Create new text channels right from the sidebar
- Installable Progressive Web App with Web App Manifest, custom icons, and lightweight service worker
