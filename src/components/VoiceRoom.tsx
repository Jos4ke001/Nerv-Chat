"use client";

import { useEffect, useMemo, useState } from "react";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useIsSpeaking,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
} from "@livekit/components-react";
import { ConnectionState, type Participant } from "livekit-client";
import { Loader2, Mic, MicOff, PhoneOff, Volume2 } from "lucide-react";
import { AVATAR_COLORS } from "@/lib/utils";
import type { Profile } from "@/types/chat";
import { Avatar } from "./Avatar";

interface VoiceRoomProps {
  channelId: string;
  channelName: string;
  profiles: Profile[];
  onLeave: () => void;
}

const DOCK_CLASSES = "shrink-0 border-t border-subtle bg-dock px-3 py-2.5";

function colorForIdentity(identity: string): string {
  let hash = 0;
  for (let i = 0; i < identity.length; i += 1) {
    hash = (hash * 31 + identity.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function LeaveButton({ onLeave }: { onLeave: () => void }) {
  return (
    <button
      type="button"
      onClick={onLeave}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-danger px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-danger-hover"
    >
      <PhoneOff className="h-3.5 w-3.5" />
      Leave
    </button>
  );
}

export function VoiceRoom({
  channelId,
  channelName,
  profiles,
  onLeave,
}: VoiceRoomProps) {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchToken() {
      try {
        const res = await fetch("/api/livekit/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channelId }),
        });
        const data = (await res.json().catch(() => null)) as
          | { token?: string; error?: string }
          | null;
        if (!res.ok || !data?.token) {
          throw new Error(data?.error ?? "Could not join the voice room.");
        }
        if (active) setToken(data.token);
      } catch (e) {
        if (active) {
          setError(
            e instanceof Error ? e.message : "Could not join the voice room."
          );
        }
      }
    }

    fetchToken();
    return () => {
      active = false;
    };
  }, [channelId]);

  const serverUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;

  if (error || !serverUrl) {
    return (
      <div className={DOCK_CLASSES}>
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-xs text-danger-text">
            {error ?? "Voice is not configured — set NEXT_PUBLIC_LIVEKIT_URL."}
          </p>
          <LeaveButton onLeave={onLeave} />
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className={DOCK_CLASSES}>
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-2 text-xs text-secondary">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
            <span className="truncate">Joining {channelName}…</span>
          </p>
          <LeaveButton onLeave={onLeave} />
        </div>
      </div>
    );
  }

  return (
    <LiveKitRoom
      serverUrl={serverUrl}
      token={token}
      audio={true}
      video={false}
      connect={true}
      onDisconnected={onLeave}
    >
      <RoomAudioRenderer />
      <VoiceBar
        channelName={channelName}
        profiles={profiles}
        onLeave={onLeave}
      />
    </LiveKitRoom>
  );
}

function VoiceBar({
  channelName,
  profiles,
  onLeave,
}: {
  channelName: string;
  profiles: Profile[];
  onLeave: () => void;
}) {
  const room = useRoomContext();
  const profileById = useMemo(() => {
    const map = new Map<string, Profile>();
    for (const p of profiles) map.set(p.id, p);
    return map;
  }, [profiles]);
  const participants = useParticipants();
  const { isMicrophoneEnabled, localParticipant } = useLocalParticipant();

  const isConnected = room.state === ConnectionState.Connected;

  return (
    <div className={DOCK_CLASSES}>
      <div className="flex items-center justify-between gap-2">
        {/* Room label */}
        <div className="flex min-w-0 items-center gap-2">
          <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-voice-active">
            <Volume2 className="h-3.5 w-3.5 text-online" />
            {isConnected && (
              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-online" />
            )}
          </span>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-xs font-semibold text-primary">
              {channelName}
            </p>
            <p className="truncate text-[11px] text-online">
              {isConnected ? `${participants.length} in room` : "Connecting…"}
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              localParticipant
                .setMicrophoneEnabled(!isMicrophoneEnabled)
                .catch(() => {
                  // Mic capture can fail (permissions); state stays unchanged.
                });
            }}
            title={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}
            aria-label={
              isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"
            }
            className={`rounded-full p-1.5 transition ${
              isMicrophoneEnabled
                ? "text-secondary hover:bg-hover-strong hover:text-primary"
                : "bg-danger/20 text-danger-text hover:bg-danger/30"
            }`}
          >
            {isMicrophoneEnabled ? (
              <Mic className="h-4 w-4" />
            ) : (
              <MicOff className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              room.disconnect();
              onLeave();
            }}
            title="Leave voice"
            aria-label="Leave voice"
            className="rounded-full bg-danger/15 p-1.5 text-danger-text transition hover:bg-danger/30"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Participants */}
      {participants.length > 0 && (
        <div className="nerv-scroll-thin mt-2 flex max-h-24 flex-wrap items-center gap-x-2.5 gap-y-1.5 overflow-y-auto border-t border-subtle pt-2">
          {participants.map((participant) => (
            <ParticipantChip
              key={participant.identity}
              participant={participant}
              memberProfile={profileById.get(participant.identity)}
              isSelf={participant.identity === localParticipant.identity}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ParticipantChip({
  participant,
  memberProfile,
  isSelf,
}: {
  participant: Participant;
  memberProfile?: Profile;
  isSelf: boolean;
}) {
  const isSpeaking = useIsSpeaking(participant);
  const name = participant.name?.trim() || participant.identity;

  return (
    <div className="flex shrink-0 items-center gap-1.5" title={name}>
      <span
        className={`flex rounded-full ring-2 transition ${
          isSpeaking ? "ring-online" : "ring-transparent"
        }`}
      >
        <Avatar
          name={name}
          color={memberProfile?.avatar_color || colorForIdentity(participant.identity)}
          src={memberProfile?.avatar_url}
          size="xs"
        />
      </span>
      <span className="max-w-24 truncate text-[11px] text-secondary">
        {name}
        {isSelf && <span className="text-faint"> (you)</span>}
      </span>
    </div>
  );
}