"use client";

import { useCallback, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/chat";
import { AVATAR_COLORS } from "@/lib/utils";
import { SetupScreen } from "./SetupScreen";
import { AuthScreen } from "./AuthScreen";
import { ChatWorkspace } from "./ChatWorkspace";

export function AppShell() {
  const configured = isSupabaseConfigured();
  const [booting, setBooting] = useState(configured);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);

  const ensureProfile = useCallback(async (authUser: User) => {
    const supabase = createClient();

    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", authUser.id)
      .maybeSingle();

    if (error) {
      setFatalError(
        `Connected to Supabase, but failed to read profiles: ${error.message}. Make sure you ran supabase/schema.sql in your SQL Editor.`
      );
      return null;
    }

    if (data) {
      setFatalError(null);
      return data as Profile;
    }

    // Fallback if user existed before the handle_new_user trigger was added
    const rawUsername =
      (authUser.user_metadata?.username as string | undefined) ||
      authUser.email?.split("@")[0] ||
      "friend";
    const clean = rawUsername
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 18);
    const fallbackUsername = `${clean || "friend"}-${authUser.id.slice(0, 4)}`;
    const color =
      (authUser.user_metadata?.avatar_color as string | undefined) ||
      AVATAR_COLORS[0];

    const { data: created, error: insertError } = await supabase
      .from("profiles")
      .upsert(
        {
          id: authUser.id,
          username: fallbackUsername,
          display_name:
            (authUser.user_metadata?.display_name as string | undefined) ||
            rawUsername,
          avatar_color: color,
        },
        { onConflict: "id" }
      )
      .select()
      .single();

    if (insertError) {
      setFatalError(`Could not create user profile: ${insertError.message}`);
      return null;
    }

    setFatalError(null);
    return created as Profile;
  }, []);

  useEffect(() => {
    if (!configured) return;

    const supabase = createClient();
    let mounted = true;

    async function hydrate(session: Session | null) {
      if (!mounted) return;
      if (!session?.user) {
        setUser(null);
        setProfile(null);
        setFatalError(null);
        setBooting(false);
        return;
      }

      setUser(session.user);
      const loaded = await ensureProfile(session.user);
      if (mounted) {
        setProfile(loaded);
        setBooting(false);
      }
    }

    supabase.auth.getSession().then(({ data }: { data: { session: Session | null } }) => {
      hydrate(data.session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event: string, session: Session | null) => {
      hydrate(session);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [configured, ensureProfile]);

  const handleSignOut = useCallback(async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
  }, []);

  const handleProfileUpdated = useCallback((updated: Profile) => {
    setProfile(updated);
  }, []);

  if (!configured) {
    return <SetupScreen />;
  }

  if (booting) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center bg-canvas text-primary">
        <div className="mb-3 flex h-14 w-14 animate-pulse items-center justify-center rounded-2xl bg-accent shadow-lg shadow-accent/25 dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep">
          <span className="font-mono text-sm font-bold tracking-tight text-white">
            [N]
          </span>
        </div>
        <p className="text-xs font-medium uppercase tracking-widest text-muted">
          Loading [NERV]
        </p>
      </div>
    );
  }

  if (fatalError) {
    return (
      <main className="flex h-dvh w-full items-center justify-center bg-canvas p-4">
        <div className="w-full max-w-md rounded-2xl border border-danger/30 bg-panel p-6 text-center shadow-panel">
          <h1 className="text-lg font-bold text-primary">
            Database setup needed
          </h1>
          <p className="mt-2 text-sm text-secondary">{fatalError}</p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white hover:bg-accent-deep"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-full bg-bubble-in px-5 py-2 text-sm font-medium text-body hover:bg-hover-strong"
            >
              Log Out
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!user || !profile) {
    return <AuthScreen />;
  }

  return (
    <ChatWorkspace
      initialProfile={profile}
      userEmail={user.email ?? ""}
      onSignOut={handleSignOut}
      onProfileUpdated={handleProfileUpdated}
    />
  );
}
