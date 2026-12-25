import type { CSSProperties } from "react";

export const PROFILE_THEME_IDS = [
  "default",
  "cyber-neon",
  "sunset-gold",
  "emerald-matrix",
  "midnight-indigo",
  "crimson-eva",
] as const;

export type ProfileThemeId = (typeof PROFILE_THEME_IDS)[number];

export interface ProfileThemeDefinition {
  id: ProfileThemeId;
  name: string;
  tagline: string;
  /** Swatch gradient used by the Profile Settings selector. */
  swatch: string;
  /** Custom border color for profile cards. */
  borderColor: string;
  /** Gradient tint layered over the panel surface. */
  cardTint: string;
  /** Outer card shadow / glow. */
  cardGlow: string;
  /** Lighter glow for compact member-list rows. */
  rowGlow: string;
  /** Accent color for theme-styled details. */
  accentColor: string;
  /** Badge accent styling (Admin badge, theme badge, status chips). */
  badge: CSSProperties;
}

export const PROFILE_THEMES: readonly ProfileThemeDefinition[] = [
  {
    id: "default",
    name: "Frosted Glass",
    tagline: "Clean neutral glass",
    swatch:
      "linear-gradient(135deg, #f8fafc 0%, #cbd5e1 46%, #64748b 100%)",
    borderColor: "var(--border-strong)",
    cardTint:
      "linear-gradient(140deg, rgba(255,255,255,0.12) 0%, rgba(148,163,184,0.08) 46%, rgba(15,23,42,0.06) 100%)",
    cardGlow: "var(--panel-shadow)",
    rowGlow: "none",
    accentColor: "var(--accent)",
    badge: {
      background: "var(--bg-active)",
      borderColor: "var(--border-strong)",
      color: "var(--accent-soft)",
    },
  },
  {
    id: "cyber-neon",
    name: "Cyber Neon",
    tagline: "Electric cyan & magenta",
    swatch:
      "linear-gradient(135deg, #0e7490 0%, #22d3ee 36%, #a21caf 68%, #ff2bd6 100%)",
    borderColor: "#22d3ee",
    cardTint:
      "linear-gradient(140deg, rgba(34,211,238,0.18) 0%, rgba(168,85,247,0.12) 44%, rgba(255,43,214,0.16) 74%, rgba(8,15,35,0.12) 100%)",
    cardGlow:
      "0 0 0 1px rgba(34,211,238,0.55), 0 0 26px rgba(34,211,238,0.30), 0 0 46px rgba(255,43,214,0.20), 0 24px 70px rgba(0,0,0,0.32)",
    rowGlow:
      "0 0 16px rgba(34,211,238,0.22), 0 0 26px rgba(255,43,214,0.12)",
    accentColor: "#22d3ee",
    badge: {
      background: "linear-gradient(135deg, #0891b2, #db2777)",
      borderColor: "rgba(103,232,249,0.75)",
      color: "#ffffff",
      boxShadow: "0 0 12px rgba(34,211,238,0.28)",
    },
  },
  {
    id: "sunset-gold",
    name: "Sunset Gold",
    tagline: "Warm amber & rose",
    swatch:
      "linear-gradient(135deg, #f59e0b 0%, #fb923c 40%, #f43f5e 78%, #fecdd3 100%)",
    borderColor: "#fb923c",
    cardTint:
      "linear-gradient(140deg, rgba(251,191,36,0.22) 0%, rgba(251,146,60,0.16) 42%, rgba(244,63,94,0.16) 76%, rgba(124,45,18,0.08) 100%)",
    cardGlow:
      "0 0 0 1px rgba(251,146,60,0.45), 0 16px 42px rgba(244,63,94,0.24), 0 24px 70px rgba(0,0,0,0.26)",
    rowGlow: "0 8px 20px rgba(251,146,60,0.18)",
    accentColor: "#fb923c",
    badge: {
      background: "linear-gradient(135deg, #d97706, #e11d48)",
      borderColor: "rgba(253,186,116,0.70)",
      color: "#fff7ed",
      boxShadow: "0 4px 12px rgba(244,63,94,0.22)",
    },
  },
  {
    id: "emerald-matrix",
    name: "Emerald Matrix",
    tagline: "Deep forest & emerald",
    swatch:
      "linear-gradient(135deg, #022c22 0%, #047857 45%, #10b981 75%, #a7f3d0 100%)",
    borderColor: "#10b981",
    cardTint:
      "linear-gradient(140deg, rgba(6,95,70,0.20) 0%, rgba(16,185,129,0.17) 42%, rgba(2,44,34,0.14) 74%, rgba(2,44,34,0.10) 100%)",
    cardGlow:
      "0 0 0 1px rgba(16,185,129,0.45), 0 16px 44px rgba(6,95,70,0.32), 0 24px 70px rgba(0,0,0,0.32)",
    rowGlow: "0 8px 20px rgba(16,185,129,0.18)",
    accentColor: "#34d399",
    badge: {
      background: "linear-gradient(135deg, #065f46, #10b981)",
      borderColor: "rgba(52,211,153,0.70)",
      color: "#ecfdf5",
      boxShadow: "0 0 12px rgba(16,185,129,0.25)",
    },
  },
  {
    id: "midnight-indigo",
    name: "Midnight Indigo",
    tagline: "Royal violet glow",
    swatch:
      "linear-gradient(135deg, #1e1b4b 0%, #4338ca 42%, #7c3aed 72%, #c4b5fd 100%)",
    borderColor: "#8b5cf6",
    cardTint:
      "linear-gradient(140deg, rgba(49,46,129,0.20) 0%, rgba(99,102,241,0.17) 42%, rgba(139,92,246,0.16) 74%, rgba(30,27,75,0.12) 100%)",
    cardGlow:
      "0 0 0 1px rgba(139,92,246,0.45), 0 16px 44px rgba(79,70,229,0.30), 0 24px 70px rgba(0,0,0,0.34)",
    rowGlow: "0 8px 20px rgba(99,102,241,0.20)",
    accentColor: "#a78bfa",
    badge: {
      background: "linear-gradient(135deg, #3730a3, #7c3aed)",
      borderColor: "rgba(196,181,253,0.70)",
      color: "#f5f3ff",
      boxShadow: "0 0 12px rgba(139,92,246,0.28)",
    },
  },
  {
    id: "crimson-eva",
    name: "Crimson EVA",
    tagline: "NERV red & charcoal",
    swatch:
      "linear-gradient(135deg, #18181b 0%, #3f3f46 36%, #991b1b 68%, #ef4444 100%)",
    borderColor: "#ef4444",
    cardTint:
      "linear-gradient(140deg, rgba(24,24,27,0.18) 0%, rgba(153,27,27,0.20) 42%, rgba(239,68,68,0.16) 74%, rgba(24,24,27,0.12) 100%)",
    cardGlow:
      "0 0 0 1px rgba(239,68,68,0.50), 0 16px 42px rgba(153,27,27,0.34), 0 24px 70px rgba(0,0,0,0.36)",
    rowGlow: "0 8px 20px rgba(239,68,68,0.18)",
    accentColor: "#f87171",
    badge: {
      background: "linear-gradient(135deg, #7f1d1d, #dc2626)",
      borderColor: "rgba(248,113,113,0.70)",
      color: "#fef2f2",
      boxShadow: "0 0 12px rgba(239,68,68,0.26)",
    },
  },
];

export function isProfileThemeId(value: unknown): value is ProfileThemeId {
  return (
    typeof value === "string" &&
    (PROFILE_THEME_IDS as readonly string[]).includes(value)
  );
}

export function getProfileTheme(value?: string | null): ProfileThemeDefinition {
  if (isProfileThemeId(value)) {
    return (
      PROFILE_THEMES.find((theme) => theme.id === value) ?? PROFILE_THEMES[0]
    );
  }
  return PROFILE_THEMES[0];
}

export function normalizeProfileTheme(value?: string | null): ProfileThemeId {
  return getProfileTheme(value).id;
}
