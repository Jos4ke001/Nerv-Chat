"use client";

import { useState, type FormEvent } from "react";
import { Hash, Loader2, Volume2, X } from "lucide-react";
import { slugifyChannelName } from "@/lib/utils";

interface CreateChannelModalProps {
  defaultCategory: string;
  defaultType?: "text" | "voice";
  categories: string[];
  onClose: () => void;
  onCreate: (input: {
    name: string;
    topic: string;
    category: string;
    type: "text" | "voice";
  }) => Promise<string | null>;
}

export function CreateChannelModal({
  defaultCategory,
  defaultType = "text",
  categories,
  onClose,
  onCreate,
}: CreateChannelModalProps) {
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [category, setCategory] = useState(defaultCategory || "HANGOUT");
  const [channelType, setChannelType] = useState<"text" | "voice">(defaultType);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const slug = slugifyChannelName(name);
  const uniqueCategories = Array.from(
    new Set(["HANGOUT", "INTERESTS", defaultCategory, ...categories].filter(Boolean))
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!slug) {
      setError("Enter a valid channel name using letters or numbers.");
      return;
    }

    setSubmitting(true);
    const err = await onCreate({
      name: slug,
      topic: topic.trim(),
      category: category.trim().toUpperCase() || "HANGOUT",
      type: channelType,
    });
    setSubmitting(false);

    if (err) {
      setError(err);
    } else {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-strong bg-panel shadow-panel">
        <div className="flex items-start justify-between px-5 pt-5">
          <div>
            <h2 className="text-lg font-bold text-primary">New Room</h2>
            <p className="mt-0.5 text-xs text-muted">
              in {category || "HANGOUT"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-full p-1.5 text-muted transition hover:bg-hover-strong hover:text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div>
            <label
              htmlFor="channel-name"
              className="mb-1.5 block text-xs font-medium text-secondary"
            >
              Room Name
            </label>
            <div className="relative">
              <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                id="channel-name"
                type="text"
                autoFocus
                maxLength={32}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="late-night-chats"
                className="w-full rounded-xl border border-subtle bg-input py-2.5 pl-9 pr-3 text-sm text-primary placeholder-faint outline-none transition focus:border-accent"
              />
            </div>
            {name && (
              <p className="mt-1 text-[11px] text-muted">
                Will be created as{" "}
                <span className="font-mono text-body">
                  {channelType === "text"
                    ? `#${slug || "..."}`
                    : `${slug || "..."} (voice)`}
                </span>
              </p>
            )}
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-secondary">
              Room Type
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setChannelType("text")}
                aria-pressed={channelType === "text"}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition ${
                  channelType === "text"
                    ? "border-accent/60 bg-active font-medium text-primary"
                    : "border-subtle bg-input text-muted hover:text-primary"
                }`}
              >
                <Hash className="h-4 w-4" />
                Text
              </button>
              <button
                type="button"
                onClick={() => setChannelType("voice")}
                aria-pressed={channelType === "voice"}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition ${
                  channelType === "voice"
                    ? "border-online/60 bg-voice-active font-medium text-primary"
                    : "border-subtle bg-input text-muted hover:text-primary"
                }`}
              >
                <Volume2 className="h-4 w-4" />
                Voice
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="channel-category"
              className="mb-1.5 block text-xs font-medium text-secondary"
            >
              Group
            </label>
            <select
              id="channel-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-subtle bg-input px-3 py-2.5 text-sm text-primary outline-none transition focus:border-accent"
            >
              {uniqueCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="channel-topic"
              className="mb-1.5 block text-xs font-medium text-secondary"
            >
              Topic <span className="font-normal text-faint">(optional)</span>
            </label>
            <input
              id="channel-topic"
              type="text"
              maxLength={120}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="What should people talk about here?"
              className="w-full rounded-xl border border-subtle bg-input px-3 py-2.5 text-sm text-primary placeholder-faint outline-none transition focus:border-accent"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger-text">
              {error}
            </div>
          )}

          <div className="-mx-5 -mb-4 mt-2 flex items-center justify-end gap-2 border-t border-subtle bg-elevated px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-sm font-medium text-secondary transition hover:text-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !slug}
              className="inline-flex items-center gap-2 rounded-full bg-accent dark:bg-gradient-to-b dark:from-accent dark:to-accent-deep px-5 py-2 text-sm font-medium text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Room
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
