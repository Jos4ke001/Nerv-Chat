"use client";

import { useState } from "react";
import { Check, Copy, Database, KeyRound, Terminal, Hash } from "lucide-react";

const ENV_SNIPPET = `NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_ANON_OR_PUBLISHABLE_KEY`;

export function SetupScreen() {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ENV_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <main className="nerv-scroll flex h-dvh w-full items-center justify-center overflow-y-auto bg-canvas p-4 sm:p-6">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(10,132,255,0.16),transparent_42%),radial-gradient(circle_at_80%_80%,rgba(48,209,88,0.08),transparent_40%)]" />

      <div className="relative w-full max-w-2xl rounded-2xl border border-strong bg-panel p-6 shadow-panel sm:p-8">
        <div className="mb-6 flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent shadow-lg shadow-accent/25 dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep">
            <Hash className="h-6 w-6 text-white" strokeWidth={2.5} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-primary sm:text-2xl">
              Connect Supabase to launch [NERV]
            </h1>
            <p className="text-sm text-muted">
              One quick setup and your friend group chat is live in real time.
            </p>
          </div>
        </div>

        <ol className="space-y-4">
          <li className="rounded-lg border border-subtle bg-elevated/80 p-4 dark:bg-[#232428]">
            <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-primary">
              <Database className="h-4 w-4 text-accent dark:text-[#5865F2]" />
              <span>1. Create a free Supabase project &amp; run the schema</span>
            </div>
            <p className="text-sm leading-relaxed text-secondary">
              In your Supabase dashboard, open{" "}
              <span className="font-medium text-primary">SQL Editor</span>,
              paste the contents of{" "}
              <code className="rounded bg-input px-1.5 py-0.5 font-mono text-xs text-body">
                supabase/schema.sql
              </code>
              , and click <span className="font-medium text-primary">Run</span>.
              This creates the profiles, channels, and messages tables with
              realtime enabled.
            </p>
          </li>

          <li className="rounded-lg border border-subtle bg-elevated/80 p-4 dark:bg-[#232428]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                <KeyRound className="h-4 w-4 text-online dark:text-[#23A55A]" />
                <span>
                  2. Paste your URL &amp; anon key into{" "}
                  <code className="rounded bg-input px-1.5 py-0.5 font-mono text-xs text-body">
                    .env.local
                  </code>
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded bg-hover-strong px-2.5 py-1 text-xs font-medium text-body transition hover:bg-active dark:bg-[#383A40] dark:hover:bg-[#404249]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-online dark:text-[#23A55A]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <p className="mb-2.5 text-xs text-muted">
              Find both values in Supabase →{" "}
              <span className="text-body">Project Settings → API</span>{" "}
              (or <span className="text-body">API Keys</span> for your
              publishable key).
            </p>
            <pre className="overflow-x-auto rounded-md border border-subtle bg-input p-3 font-mono text-xs leading-relaxed text-body">
              {ENV_SNIPPET}
            </pre>
          </li>

          <li className="rounded-lg border border-subtle bg-elevated/80 p-4 dark:bg-[#232428]">
            <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-primary">
              <Terminal className="h-4 w-4 text-warning dark:text-[#F0B232]" />
              <span>3. Restart the dev server</span>
            </div>
            <p className="text-sm text-secondary">
              Stop the running server with{" "}
              <code className="rounded bg-input px-1.5 py-0.5 font-mono text-xs text-body">
                Ctrl + C
              </code>
              , then run{" "}
              <code className="rounded bg-input px-1.5 py-0.5 font-mono text-xs text-body">
                npm run dev
              </code>{" "}
              and refresh this page.
            </p>
          </li>
        </ol>

        <p className="mt-5 text-center text-xs text-muted">
          Tip: For instant sign-up with friends, you can turn off{" "}
          <span className="text-body">Confirm email</span> under Supabase →
          Authentication → Sign In / Providers → Email.
        </p>
      </div>
    </main>
  );
}
