"use client";

import { useState, type FormEvent } from "react";
import { Loader2, LogOut, X } from "lucide-react";
import type { Profile } from "@/types/chat";
import { AVATAR_COLORS, getDisplayName } from "@/lib/utils";
import { Avatar } from "./Avatar";

interface ProfileModalProps {
  profile: Profile;
  email: string;
  onClose: () => void;
  onSave: (updates: {
    display_name: string;
    avatar_color: string;
  }) => Promise<string | null>;
  onSignOut: () => Promise<void>;
}

export function ProfileModal({
  profile,
  email,
  onClose,
  onSave,
  onSignOut,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(getDisplayName(profile));
  const [avatarColor, setAvatarColor] = useState(profile.avatar_color);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      setError("Display name cannot be empty.");
      return;
    }

    setError(null);
    setSaving(true);
    const err = await onSave({
      display_name: trimmed,
      avatar_color: avatarColor,
    });
    setSaving(false);

    if (err) {
      setError(err);
    } else {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-[#161618] shadow-2xl">
        {/* Profile banner */}
        <div
          className="relative h-20 w-full transition-colors"
          style={{ backgroundColor: avatarColor }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile settings"
            className="absolute right-3 top-3 rounded-full bg-black/40 p-1.5 text-white transition hover:bg-black/60"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5">
          <div className="-mt-8 mb-3 flex items-end justify-between">
            <div className="rounded-full bg-[#161618] p-1">
              <Avatar
                name={displayName || profile.username}
                color={avatarColor}
                size="lg"
                online
                showStatus
                ringColor="#161618"
              />
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-[#FF453A]/15 px-3.5 py-1.5 text-xs font-medium text-[#FF8A82] transition hover:bg-[#FF453A] hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log Out
            </button>
          </div>

          <div className="mb-4 rounded-xl border border-white/[0.06] bg-[#0D0D0F] px-3.5 py-2.5">
            <p className="text-base font-bold text-[#F5F5F7]">
              {displayName || profile.username}
            </p>
            <p className="text-xs text-[#8E8E93]">
              @{profile.username} • {email}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 pb-5">
          <div>
            <label
              htmlFor="profile-display-name"
              className="mb-1.5 block text-xs font-medium text-[#AEAEB2]"
            >
              Display Name
            </label>
            <input
              id="profile-display-name"
              type="text"
              maxLength={32}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-white/[0.08] bg-[#0D0D0F] px-3.5 py-2.5 text-sm text-[#F5F5F7] outline-none transition focus:border-[#0A84FF]"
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
                    aria-label={`Pick avatar color ${color}`}
                    className={`h-8 w-8 rounded-full transition ${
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

          {error && (
            <div className="rounded-xl border border-[#FF453A]/35 bg-[#FF453A]/15 px-3 py-2 text-xs text-[#FF8A82]">
              {error}
            </div>
          )}

          <div className="-mx-5 -mb-5 flex items-center justify-end gap-2 border-t border-white/[0.06] bg-[#111113] px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-sm font-medium text-[#AEAEB2] transition hover:text-[#F5F5F7]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-[#0A84FF] to-[#0066CC] px-5 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
