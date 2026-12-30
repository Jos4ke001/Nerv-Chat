"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  VideoTrack,
  useIsSpeaking,
  useParticipants,
  type TrackReference,
} from "@livekit/components-react";
import {
  RemoteTrackPublication,
  type Participant,
} from "livekit-client";
import {
  Grid2x2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AVATAR_COLORS } from "@/lib/utils";
import type { Profile } from "@/types/chat";
import { Avatar } from "./Avatar";

export type ScreenShareQuality = "720p" | "1080p";

interface ScreenShareStageProps {
  channelName: string;
  profileById: Map<string, Profile>;
  screenShareTracks: TrackReference[];
  screenShareAudioTracks: TrackReference[];
  focusedIdentity: string;
  localIdentity: string;
  isMicrophoneEnabled: boolean;
  isLocalSharing: boolean;
  shareBusy: boolean;
  canScreenShare: boolean;
  quality: ScreenShareQuality;
  shareNotice: string | null;
  mutedAudioTrackSids: Set<string>;
  onSelectIdentity: (identity: string) => void;
  onToggleMic: () => void;
  onToggleScreenShare: () => void;
  onToggleQuality: () => void;
  onToggleStreamAudio: (trackSid: string) => void;
  onMinimize: () => void;
  onLeave: () => void;
}

function colorForIdentity(identity: string): string {
  let hash = 0;
  for (let i = 0; i < identity.length; i += 1) {
    hash = (hash * 31 + identity.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getParticipantDisplay(
  participant: Participant,
  profileById: Map<string, Profile>
) {
  const memberProfile = profileById.get(participant.identity);
  const name =
    memberProfile?.display_name?.trim() ||
    participant.name?.trim() ||
    memberProfile?.username ||
    participant.identity;
  const color =
    memberProfile?.avatar_color || colorForIdentity(participant.identity);
  return { name, color, avatarUrl: memberProfile?.avatar_url ?? null };
}

export function ScreenShareStage({
  channelName,
  profileById,
  screenShareTracks,
  screenShareAudioTracks,
  focusedIdentity,
  localIdentity,
  isMicrophoneEnabled,
  isLocalSharing,
  shareBusy,
  canScreenShare,
  quality,
  shareNotice,
  mutedAudioTrackSids,
  onSelectIdentity,
  onToggleMic,
  onToggleScreenShare,
  onToggleQuality,
  onToggleStreamAudio,
  onMinimize,
  onLeave,
}: ScreenShareStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const participants = useParticipants();
  const [layoutMode, setLayoutMode] = useState<"focus" | "grid">("focus");
  const [isFullscreen, setIsFullscreen] = useState(false);

  const effectiveLayout =
    screenShareTracks.length > 1 ? layoutMode : "focus";

  const focusedTrack = useMemo(() => {
    return (
      screenShareTracks.find(
        (t) => t.participant.identity === focusedIdentity
      ) ?? screenShareTracks[0]
    );
  }, [screenShareTracks, focusedIdentity]);

  const focusedAudioTrack = useMemo(() => {
    if (!focusedTrack) return null;
    const identity = focusedTrack.participant.identity;
    return (
      screenShareAudioTracks.find(
        (t) => t.participant.identity === identity
      ) ?? null
    );
  }, [screenShareAudioTracks, focusedTrack]);

  const isFocusedLocal =
    focusedTrack?.participant.identity === localIdentity;
  const isFocusedAudioRemote =
    Boolean(focusedAudioTrack) &&
    focusedAudioTrack?.publication instanceof RemoteTrackPublication &&
    !isFocusedLocal;
  const focusedAudioSid = focusedAudioTrack?.publication.trackSid ?? null;
  const isFocusedAudioMuted = focusedAudioSid
    ? mutedAudioTrackSids.has(focusedAudioSid)
    : false;

  const sharingIdentities = useMemo(
    () => new Set(screenShareTracks.map((t) => t.participant.identity)),
    [screenShareTracks]
  );

  // Sync fullscreen icon state with browser fullscreen API
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Escape minimizes the theater when not in native fullscreen
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) {
        onMinimize();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onMinimize]);

  const toggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      void el.requestFullscreen().catch(() => {});
    }
  };

  if (!focusedTrack) return null;

  const focusedDisplay = getParticipantDisplay(
    focusedTrack.participant,
    profileById
  );

  return (
    <div
      ref={stageRef}
      role="region"
      aria-label={`Screen share theater for ${channelName}`}
      className="pointer-events-auto flex h-full w-full flex-col overflow-hidden bg-[#0b0c0f] text-[#f5f5f7]"
    >
      {/* Top Theater Header */}
      <header className="safe-top flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#111216]/90 px-3 backdrop-blur-md sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/8 px-2.5 py-1 text-xs font-medium text-white/85">
            <Volume2 className="h-3.5 w-3.5 text-[#30d158]" />
            <span className="max-w-28 truncate sm:max-w-44">
              {channelName}
            </span>
          </div>

          <span className="hidden h-4 w-px bg-white/15 sm:block" />

          <div className="flex min-w-0 items-center gap-2">
            <Avatar
              name={focusedDisplay.name}
              color={focusedDisplay.color}
              src={focusedDisplay.avatarUrl}
              size="xs"
            />
            <span className="truncate text-sm font-semibold text-white">
              {focusedDisplay.name}
              {isFocusedLocal && (
                <span className="ml-1 text-xs font-normal text-white/50">
                  (you)
                </span>
              )}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[#da373c] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
              Live
            </span>
            {isFocusedLocal && (
              <span className="hidden shrink-0 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white/80 sm:inline-flex">
                {quality === "1080p" ? "1080p 30 · Exp" : "720p 30"}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {screenShareTracks.length > 1 && (
            <div className="flex items-center rounded-full border border-white/10 bg-white/5 p-0.5">
              <button
                type="button"
                onClick={() => setLayoutMode("focus")}
                aria-pressed={effectiveLayout === "focus"}
                title="Focus view"
                aria-label="Focus view"
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  effectiveLayout === "focus"
                    ? "bg-white/15 text-white"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <Square className="h-3 w-3" />
                <span className="hidden sm:inline">Focus</span>
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode("grid")}
                aria-pressed={effectiveLayout === "grid"}
                title="Grid view"
                aria-label="Grid view"
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  effectiveLayout === "grid"
                    ? "bg-white/15 text-white"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <Grid2x2 className="h-3 w-3" />
                <span className="hidden sm:inline">Grid</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onMinimize}
            title="Minimize to chat (keeps stream running)"
            aria-label="Minimize to chat"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/8 px-3 py-1.5 text-xs font-medium text-white/90 transition hover:bg-white/15"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Chat</span>
          </button>
        </div>
      </header>

      {/* Main Theater Viewport */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden p-3 sm:p-4">
        {effectiveLayout === "grid" ? (
          <div
            className={`grid min-h-0 flex-1 gap-3 ${
              screenShareTracks.length <= 2
                ? "grid-cols-1 md:grid-cols-2"
                : "grid-cols-1 sm:grid-cols-2"
            }`}
          >
            {screenShareTracks.map((trackRef) => {
              const display = getParticipantDisplay(
                trackRef.participant,
                profileById
              );
              const isSelf = trackRef.participant.identity === localIdentity;
              const audioTrack = screenShareAudioTracks.find(
                (t) => t.participant.identity === trackRef.participant.identity
              );
              const isMuted = audioTrack
                ? mutedAudioTrackSids.has(audioTrack.publication.trackSid)
                : false;
              return (
                <div
                  key={trackRef.publication.trackSid}
                  onClick={() => {
                    onSelectIdentity(trackRef.participant.identity);
                    setLayoutMode("focus");
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectIdentity(trackRef.participant.identity);
                      setLayoutMode("focus");
                    }
                  }}
                  aria-label={`Focus ${display.name}'s screen`}
                  className="group relative flex min-h-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-white/12 bg-black transition hover:border-[#30d158]/70"
                >
                  <VideoTrack
                    trackRef={trackRef}
                    manageSubscription
                    className="h-full w-full object-contain"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-3 pb-2.5 pt-8">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar
                        name={display.name}
                        color={display.color}
                        src={display.avatarUrl}
                        size="xs"
                      />
                      <span className="truncate text-xs font-semibold text-white">
                        {display.name}
                        {isSelf ? " (you)" : ""}
                      </span>
                      <span className="rounded bg-[#da373c] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                        Live
                      </span>
                    </div>
                    {isMuted && !isSelf && (
                      <VolumeX className="h-3.5 w-3.5 shrink-0 text-white/75" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl">
            <VideoTrack
              trackRef={focusedTrack}
              manageSubscription
              onDoubleClick={toggleFullscreen}
              className="h-full w-full cursor-pointer object-contain"
            />

            {isFocusedLocal && (
              <div className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/65 px-3 py-1 text-[11px] font-medium text-white/90 backdrop-blur-md">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#30d158]" />
                You&apos;re sharing your screen
              </div>
            )}

            {shareNotice && (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-white/15 bg-black/75 px-3.5 py-1.5 text-xs text-white/90 backdrop-blur-md">
                {shareNotice}
              </div>
            )}
          </div>
        )}

        {/* Discord-style Bottom Stream & Participant Strip */}
        {(screenShareTracks.length > 1 || participants.length > 0) &&
          effectiveLayout === "focus" && (
            <div className="nerv-scroll-thin mt-3 flex shrink-0 items-stretch gap-2.5 overflow-x-auto pb-0.5">
              {screenShareTracks.map((trackRef) => {
                const isSelected =
                  trackRef.participant.identity ===
                  focusedTrack.participant.identity;
                const display = getParticipantDisplay(
                  trackRef.participant,
                  profileById
                );
                const isSelf = trackRef.participant.identity === localIdentity;
                return (
                  <button
                    key={trackRef.publication.trackSid}
                    type="button"
                    onClick={() =>
                      onSelectIdentity(trackRef.participant.identity)
                    }
                    className={`relative h-20 w-36 shrink-0 overflow-hidden rounded-xl border bg-black text-left transition ${
                      isSelected
                        ? "border-[#30d158] ring-2 ring-[#30d158]/40"
                        : "border-white/12 opacity-80 hover:border-white/30 hover:opacity-100"
                    }`}
                  >
                    {!isSelected ? (
                      <VideoTrack
                        trackRef={trackRef}
                        manageSubscription
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-white/5 px-2">
                        <Avatar
                          name={display.name}
                          color={display.color}
                          src={display.avatarUrl}
                          size="xs"
                        />
                        <span className="text-[10px] font-medium text-[#30d158]">
                          Watching
                        </span>
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/85 to-transparent px-2 pb-1.5 pt-4">
                      <span className="truncate text-[10px] font-semibold text-white">
                        {display.name}
                        {isSelf ? " (you)" : ""}
                      </span>
                      <span className="shrink-0 rounded bg-[#da373c] px-1 py-px text-[8px] font-bold uppercase text-white">
                        Live
                      </span>
                    </div>
                  </button>
                );
              })}

              {participants
                .filter((p) => !sharingIdentities.has(p.identity))
                .map((participant) => (
                  <TheaterParticipantTile
                    key={participant.identity}
                    participant={participant}
                    profileById={profileById}
                    isSelf={participant.identity === localIdentity}
                  />
                ))}
            </div>
          )}
      </div>

      {/* Bottom Discord-style Control Bar */}
      <footer className="safe-bottom flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-[#111216]/95 px-3 py-3 backdrop-blur-md">
        {/* Mic Toggle */}
        <button
          type="button"
          onClick={onToggleMic}
          title={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}
          aria-label={
            isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"
          }
          className={`flex h-11 w-11 items-center justify-center rounded-full transition ${
            isMicrophoneEnabled
              ? "bg-white/10 text-white hover:bg-white/20"
              : "bg-[#da373c] text-white hover:bg-[#c02d32]"
          }`}
        >
          {isMicrophoneEnabled ? (
            <Mic className="h-5 w-5" />
          ) : (
            <MicOff className="h-5 w-5" />
          )}
        </button>

        {/* Share / Stop Sharing */}
        <button
          type="button"
          onClick={onToggleScreenShare}
          disabled={shareBusy || (!canScreenShare && !isLocalSharing)}
          title={
            !canScreenShare && !isLocalSharing
              ? "Screen sharing is not supported in this browser"
              : isLocalSharing
                ? "Stop sharing your screen"
                : "Share screen, window, or tab"
          }
          aria-label={isLocalSharing ? "Stop sharing screen" : "Share screen"}
          className={`flex h-11 items-center gap-2 rounded-full px-4 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
            isLocalSharing
              ? "bg-[#23a55a] text-white hover:bg-[#da373c]"
              : "bg-white/10 text-white hover:bg-white/20"
          }`}
        >
          {isLocalSharing ? (
            <>
              <MonitorOff className="h-4 w-4" />
              <span className="hidden sm:inline">Stop Sharing</span>
            </>
          ) : (
            <>
              <MonitorUp className="h-4 w-4" />
              <span className="hidden sm:inline">Share</span>
            </>
          )}
        </button>

        {/* Quality Toggle (720p default / 1080p experimental) */}
        <button
          type="button"
          onClick={onToggleQuality}
          title={
            quality === "720p"
              ? "Switch to experimental 1080p 30fps (uses more LiveKit bandwidth)"
              : "Switch back to 720p 30fps (recommended for free tier)"
          }
          aria-label={`Stream quality: ${quality === "1080p" ? "1080p experimental" : "720p 30fps"}`}
          className={`inline-flex h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
            quality === "1080p"
              ? "border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              : "border-white/12 bg-white/8 text-white/85 hover:bg-white/15"
          }`}
        >
          {quality === "1080p" && <Sparkles className="h-3.5 w-3.5" />}
          <span>{quality === "1080p" ? "1080p Exp" : "720p 30"}</span>
        </button>

        {/* Stream Audio Mute (for remote streams with audio) */}
        {isFocusedAudioRemote && focusedAudioSid && (
          <button
            type="button"
            onClick={() => onToggleStreamAudio(focusedAudioSid)}
            title={
              isFocusedAudioMuted
                ? "Unmute stream audio"
                : "Mute stream audio"
            }
            aria-label={
              isFocusedAudioMuted
                ? "Unmute stream audio"
                : "Mute stream audio"
            }
            className={`flex h-11 w-11 items-center justify-center rounded-full transition ${
              isFocusedAudioMuted
                ? "bg-[#da373c]/25 text-[#ff8a82] hover:bg-[#da373c]/40"
                : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            {isFocusedAudioMuted ? (
              <VolumeX className="h-5 w-5" />
            ) : (
              <Volume2 className="h-5 w-5" />
            )}
          </button>
        )}

        {/* Fullscreen */}
        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
        >
          {isFullscreen ? (
            <Minimize2 className="h-5 w-5" />
          ) : (
            <Maximize2 className="h-5 w-5" />
          )}
        </button>

        {/* Disconnect */}
        <button
          type="button"
          onClick={onLeave}
          title="Leave voice"
          aria-label="Leave voice"
          className="flex h-11 items-center gap-1.5 rounded-full bg-[#da373c] px-4 text-xs font-semibold text-white transition hover:bg-[#c02d32]"
        >
          <PhoneOff className="h-4 w-4" />
          <span className="hidden sm:inline">Leave</span>
        </button>
      </footer>
    </div>
  );
}

function TheaterParticipantTile({
  participant,
  profileById,
  isSelf,
}: {
  participant: Participant;
  profileById: Map<string, Profile>;
  isSelf: boolean;
}) {
  const isSpeaking = useIsSpeaking(participant);
  const display = getParticipantDisplay(participant, profileById);

  return (
    <div
      className={`flex h-20 w-28 shrink-0 flex-col items-center justify-center gap-1.5 rounded-xl border bg-white/[0.04] px-2 transition ${
        isSpeaking
          ? "border-[#30d158] ring-2 ring-[#30d158]/30"
          : "border-white/10"
      }`}
    >
      <Avatar
        name={display.name}
        color={display.color}
        src={display.avatarUrl}
        size="sm"
      />
      <span className="max-w-full truncate text-[10px] font-medium text-white/80">
        {display.name}
        {isSelf ? " (you)" : ""}
      </span>
    </div>
  );
}
