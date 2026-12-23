"use client";

import { useEffect, useState } from "react";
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
import { Avatar } from "./Avatar";

interface VoiceRoomProps {
  channelId: string;
  channelName: string;
  onLeave: () => void;
}

const BAR_CLASSES =
  "safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-[#161618]/95 backdrop-blur-xl";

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
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#FF453A] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#D73A31]"
    >
      <PhoneOff className="h-3.5 w-3.5" />
      Leave
    </button>
  );
}

export function VoiceRoom({ channelId, channelName, onLeave }: VoiceRoomProps) {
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
      <div className={BAR_CLASSES}>
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <p className="min-w-0 truncate text-sm text-[#FF8A82]">
            {error ?? "Voice is not configured — set NEXT_PUBLIC_LIVEKIT_URL."}
          </p>
          <LeaveButton onLeave={onLeave} />
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className={BAR_CLASSES}>
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <p className="flex min-w-0 items-center gap-2 text-sm text-[#AEAEB2]">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#0A84FF]" />
            <span className="truncate">Joining #{channelName}…</span>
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
      <VoiceBar channelName={channelName} onLeave={onLeave} />
    </LiveKitRoom>
  );
}

function VoiceBar({
  channelName,
  onLeave,
}: {
  channelName: string;
  onLeave: () => void;
}) {
  const room = useRoomContext();
  const participants = useParticipants();
  const { isMicrophoneEnabled, localParticipant } = useLocalParticipant();

  const isConnected = room.state === ConnectionState.Connected;

  return (
    <div className={BAR_CLASSES}>
      <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2.5">
        {/* Room label */}
        <div className="flex shrink-0 items-center gap-2">
          <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[#30D158]/15">
            <Volume2 className="h-4 w-4 text-[#30D158]" />
            {isConnected && (
              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#30D158]" />
            )}
          </span>
          <div className="hidden min-w-0 sm:block">
            <p className="truncate text-sm font-semibold text-[#F5F5F7]">
              {channelName}
            </p>
            <p className="truncate text-[11px] text-[#8E8E93]">
              {isConnected ? `${participants.length} in room` : "Connecting…"}
            </p>
          </div>
        </div>

        {/* Participants */}
        <div className="nerv-scroll-thin flex min-w-0 flex-1 items-center gap-3 overflow-x-auto py-0.5">
          {participants.map((participant) => (
            <ParticipantChip
              key={participant.identity}
              participant={participant}
              isSelf={participant.identity === localParticipant.identity}
            />
          ))}
        </div>

        {/* Controls */}
        <div className="flex shrink-0 items-center gap-1.5">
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
            className={`rounded-full p-2 transition ${
              isMicrophoneEnabled
                ? "text-[#AEAEB2] hover:bg-white/[0.08] hover:text-[#F5F5F7]"
                : "bg-[#FF453A]/20 text-[#FF8A82] hover:bg-[#FF453A]/30"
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
            className="rounded-full bg-[#FF453A]/15 p-2 text-[#FF8A82] transition hover:bg-[#FF453A]/30"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function ParticipantChip({
  participant,
  isSelf,
}: {
  participant: Participant;
  isSelf: boolean;
}) {
  const isSpeaking = useIsSpeaking(participant);
  const name = participant.name?.trim() || participant.identity;

  return (
    <div className="flex shrink-0 items-center gap-1.5" title={name}>
      <span
        className={`flex rounded-full ring-2 transition ${
          isSpeaking ? "ring-[#30D158]" : "ring-transparent"
        }`}
      >
        <Avatar
          name={name}
          color={colorForIdentity(participant.identity)}
          size="xs"
        />
      </span>
      <span className="max-w-24 truncate text-[11px] text-[#AEAEB2]">
        {name}
        {isSelf && <span className="text-[#636366]"> (you)</span>}
      </span>
    </div>
  );
}