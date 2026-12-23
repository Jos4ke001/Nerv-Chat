"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Eye, EyeOff, Sparkles, MessageCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AVATAR_COLORS } from "@/lib/utils";

type AuthMode = "signin" | "signup";

export function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [avatarColor, setAvatarColor] = useState<string>(AVATAR_COLORS[0]);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please enter your email and password.");
      return;
    }

    if (mode === "signup" && username.trim().length < 2) {
      setError("Choose a username with at least 2 characters.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    const supabase = createClient();

    try {
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) {
          setError(signInError.message);
        }
      } else {
        const cleanHandle = username
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, "");

        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              username: cleanHandle || trimmedEmail.split("@")[0],
              display_name: username.trim(),
              avatar_color: avatarColor,
            },
          },
        });

        if (signUpError) {
          setError(signUpError.message);
        } else if (!data.session) {
          setNotice(
            "Account created! Check your email to confirm your address, then sign in."
          );
          setMode("signin");
        }
      }
    } catch {
      setError("Something went wrong. Check your Supabase URL and key.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="nerv-scroll relative flex h-dvh w-full items-center justify-center overflow-y-auto bg-[#000000] p-4">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(10,132,255,0.2),transparent_52%),radial-gradient(ellipse_at_bottom_right,rgba(48,209,88,0.08),transparent_48%)]" />

      <div className="relative w-full max-w-[420px] rounded-3xl border border-white/[0.08] bg-[#161618]/90 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-b from-[#0A84FF] to-[#0066CC] shadow-lg shadow-[#0A84FF]/30">
            <MessageCircle className="h-7 w-7 text-white" strokeWidth={2.2} />
          </div>
          <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-0.5 font-mono text-xs font-semibold tracking-wider text-[#F5F5F7]">
            [NERV]
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#F5F5F7]">
            {mode === "signin" ? "Welcome back" : "Join [NERV]"}
          </h1>
          <p className="mt-1 text-sm text-[#8E8E93]">
            {mode === "signin"
              ? "Sign in to continue messaging your friends."
              : "Create your account to start chatting."}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <>
              <div>
                <label
                  htmlFor="auth-username"
                  className="mb-1.5 block text-xs font-medium text-[#AEAEB2]"
                >
                  Display Name
                </label>
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="nickname"
                  required
                  maxLength={24}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. Alex"
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0D0D0F] px-3.5 py-2.5 text-sm text-[#F5F5F7] placeholder-[#636366] outline-none transition focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/25"
                />
              </div>

              <div>
                <span className="mb-2 block text-xs font-medium text-[#AEAEB2]">
                  Avatar Color
                </span>
                <div className="flex flex-wrap gap-2.5">
                  {AVATAR_COLORS.map((color) => {
                    const selected = avatarColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setAvatarColor(color)}
                        aria-label={`Select color ${color}`}
                        className={`h-7 w-7 rounded-full transition ${
                          selected
                            ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#161618]"
                            : "opacity-80 hover:opacity-100"
                        }`}
                        style={{ backgroundColor: color }}
                      />
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-xs font-medium text-[#AEAEB2]"
            >
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-white/[0.08] bg-[#0D0D0F] px-3.5 py-2.5 text-sm text-[#F5F5F7] placeholder-[#636366] outline-none transition focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/25"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block text-xs font-medium text-[#AEAEB2]"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={
                  mode === "signin" ? "current-password" : "new-password"
                }
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-white/[0.08] bg-[#0D0D0F] py-2.5 pl-3.5 pr-10 text-sm text-[#F5F5F7] placeholder-[#636366] outline-none transition focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/25"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8E8E93] transition hover:text-[#F5F5F7]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#FF453A]/35 bg-[#FF453A]/15 px-3.5 py-2.5 text-xs text-[#FF8A82]"
            >
              {error}
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 rounded-xl border border-[#30D158]/35 bg-[#30D158]/15 px-3.5 py-2.5 text-xs text-[#8CE99A]">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#0A84FF] to-[#0066CC] py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#0A84FF]/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "signin" ? "Sign In" : "Create Account"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#8E8E93]">
          {mode === "signin" ? (
            <>
              New to [NERV]?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                  setNotice(null);
                }}
                className="font-medium text-[#0A84FF] hover:underline"
              >
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError(null);
                  setNotice(null);
                }}
                className="font-medium text-[#0A84FF] hover:underline"
              >
                Sign in
              </button>
            </>
          )}
        </p>
      </div>
    </main>
  );
}
