"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useIsSpeaking,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTracks,
} from "@livekit/components-react";
import {
  ConnectionState,
  RemoteTrackPublication,
  Track,
  type Participant,
  type ScreenShareCaptureOptions,
  type TrackPublishOptions,
} from "livekit-client";
import {
  Loader2,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Tv,
  Volume2,
} from "lucide-react";
import { AVATAR_COLORS } from "@/lib/utils";
import type { Profile } from "@/types/chat";
import { Avatar } from "./Avatar";
import {
  ScreenShareStage,
  type ScreenShareQuality,
} from "./ScreenShareStage";

interface VoiceRoomProps {
  channelId: string;
  channelName: string;
  profiles: Profile[];
  screenShareHostEl?: HTMLElement | null;
  onLeave: () => void;
}

const DOCK_CLASSES = "shrink-0 border-t border-subtle bg-dock px-3 py-2.5";

const SCREEN_SHARE_PRESETS: Record<
  ScreenShareQuality,
  { width: number; height: number; frameRate: number; maxBitrate: number }
> = {
  "720p": {
    width: 1280,
    height: 720,
    frameRate: 30,
    maxBitrate: 1_500_000,
  },
  "1080p": {
    width: 1920,
    height: 1080,
    frameRate: 30,
    maxBitrate: 3_000_000,
  },
};

function supportsDisplayMedia(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getDisplayMedia === "function"
  );
}

function getBrowserFlags() {
  if (typeof navigator === "undefined") {
    return { isFirefox: false, isSafari: false };
  }
  const ua = navigator.userAgent;
  const isFirefox = /\bFirefox\b/i.test(ua);
  const isSafari =
    /\bSafari\b/i.test(ua) && !/\bChrome|Chromium|Edg|OPR|Firefox\b/i.test(ua);
  return { isFirefox, isSafari };
}

function buildScreenShareOptions(
  quality: ScreenShareQuality,
  includeAudio: boolean
): ScreenShareCaptureOptions {
  const preset = SCREEN_SHARE_PRESETS[quality];
  const { isFirefox, isSafari } = getBrowserFlags();

  const options: ScreenShareCaptureOptions = {
    video: true,
    audio: includeAudio,
    contentHint: "detail",
  };

  // Avoid specifying resolution on Safari 17+ due to WebKit low-res capture bug
  if (!isSafari) {
    options.resolution = {
      width: preset.width,
      height: preset.height,
      frameRate: preset.frameRate,
    };
  }

  // Only pass Chromium-specific display surface hints outside Firefox
  if (!isFirefox) {
    options.systemAudio = includeAudio ? "include" : "exclude";
    options.selfBrowserSurface = "exclude";
    options.surfaceSwitching = "include";
  }

  return options;
}

function buildPublishOptions(quality: ScreenShareQuality): TrackPublishOptions {
  const preset = SCREEN_SHARE_PRESETS[quality];
  return {
    simulcast: false,
    videoEncoding: {
      maxBitrate: preset.maxBitrate,
      maxFramerate: preset.frameRate,
    },
  };
}

function isPickerCancelError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? String(error.name) : "";
  return name === "NotAllowedError" || name === "AbortError";
}

function isAudioCaptureUnsupportedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? String(error.name) : "";
  return (
    name === "NotSupportedError" ||
    name === "OverconstrainedError" ||
    name === "TypeError" ||
    name === "NotReadableError"
  );
}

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
  screenShareHostEl,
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
      options={{ adaptiveStream: true, dynacast: true }}
      onDisconnected={onLeave}
    >
      <RoomAudioRenderer />
      <VoiceBar
        channelName={channelName}
        profiles={profiles}
        screenShareHostEl={screenShareHostEl}
        onLeave={onLeave}
      />
    </LiveKitRoom>
  );
}

function VoiceBar({
  channelName,
  profiles,
  screenShareHostEl,
  onLeave,
}: {
  channelName: string;
  profiles: Profile[];
  screenShareHostEl?: HTMLElement | null;
  onLeave: () => void;
}) {
  const room = useRoomContext();
  const profileById = useMemo(() => {
    const map = new Map<string, Profile>();
    for (const p of profiles) map.set(p.id, p);
    return map;
  }, [profiles]);
  const participants = useParticipants();
  const { isMicrophoneEnabled, isScreenShareEnabled, localParticipant } =
    useLocalParticipant();
  const screenShareTracks = useTracks([Track.Source.ScreenShare], {
    onlySubscribed: false,
  });
  const screenShareAudioTracks = useTracks([Track.Source.ScreenShareAudio], {
    onlySubscribed: false,
  });

  const [shareBusy, setShareBusy] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [quality, setQuality] = useState<ScreenShareQuality>("720p");
  const [isStageOpen, setIsStageOpen] = useState(false);
  const [focusedIdentity, setFocusedIdentity] = useState<string | null>(null);
  const [mutedAudioTrackSids, setMutedAudioTrackSids] = useState<Set<string>>(
    () => new Set()
  );

  const canScreenShare = supportsDisplayMedia();
  const isConnected = room.state === ConnectionState.Connected;

  const sharingIdentities = useMemo(
    () => new Set(screenShareTracks.map((t) => t.participant.identity)),
    [screenShareTracks]
  );

  const effectiveFocusedIdentity = useMemo(() => {
    if (screenShareTracks.length === 0) return null;
    if (focusedIdentity && sharingIdentities.has(focusedIdentity)) {
      return focusedIdentity;
    }
    const firstRemote = screenShareTracks.find(
      (t) => t.participant.identity !== localParticipant.identity
    );
    return (firstRemote ?? screenShareTracks[0]).participant.identity;
  }, [
    screenShareTracks,
    focusedIdentity,
    sharingIdentities,
    localParticipant.identity,
  ]);

  const stageVisible =
    isStageOpen &&
    screenShareTracks.length > 0 &&
    Boolean(effectiveFocusedIdentity) &&
    Boolean(screenShareHostEl);

  const showTransientNotice = useCallback((message: string) => {
    setShareNotice(message);
    window.setTimeout(() => {
      setShareNotice((prev) => (prev === message ? null : prev));
    }, 4000);
  }, []);

  const handleToggleMic = useCallback(() => {
    localParticipant
      .setMicrophoneEnabled(!isMicrophoneEnabled)
      .catch(() => {
        // Mic capture can fail (permissions); state stays unchanged.
      });
  }, [localParticipant, isMicrophoneEnabled]);

  const handleToggleScreenShare = useCallback(async () => {
    if (shareBusy) return;

    if (isScreenShareEnabled) {
      setShareBusy(true);
      try {
        await localParticipant.setScreenShareEnabled(false);
      } catch {
        showTransientNotice("Could not stop screen share.");
      } finally {
        setShareBusy(false);
      }
      return;
    }

    if (!supportsDisplayMedia()) {
      showTransientNotice("Screen sharing isn't supported in this browser.");
      return;
    }

    setShareBusy(true);
    setShareNotice(null);

    try {
      const pub = await localParticipant.setScreenShareEnabled(
        true,
        buildScreenShareOptions(quality, true),
        buildPublishOptions(quality)
      );
      if (pub) {
        setFocusedIdentity(localParticipant.identity);
        setIsStageOpen(true);
      }
    } catch (firstError) {
      if (isPickerCancelError(firstError)) {
        return;
      }

      // Firefox and some Linux environments reject audio capture in getDisplayMedia;
      // fall back cleanly to video-only sharing.
      if (isAudioCaptureUnsupportedError(firstError)) {
        try {
          const pub = await localParticipant.setScreenShareEnabled(
            true,
            buildScreenShareOptions(quality, false),
            buildPublishOptions(quality)
          );
          if (pub) {
            setFocusedIdentity(localParticipant.identity);
            setIsStageOpen(true);
            showTransientNotice("Sharing screen without audio (browser limit)");
          }
          return;
        } catch (retryError) {
          if (isPickerCancelError(retryError)) return;
        }
      }

      showTransientNotice("Could not start screen share.");
    } finally {
      setShareBusy(false);
    }
  }, [
    shareBusy,
    isScreenShareEnabled,
    localParticipant,
    quality,
    showTransientNotice,
  ]);

  const handleToggleQuality = useCallback(() => {
    const next: ScreenShareQuality = quality === "720p" ? "1080p" : "720p";
    setQuality(next);

    if (!isScreenShareEnabled) return;

    const pub = localParticipant.getTrackPublication(Track.Source.ScreenShare);
    const mediaTrack = pub?.videoTrack?.mediaStreamTrack;
    const preset = SCREEN_SHARE_PRESETS[next];
    const { isSafari } = getBrowserFlags();

    if (mediaTrack && typeof mediaTrack.applyConstraints === "function" && !isSafari) {
      mediaTrack
        .applyConstraints({
          width: { ideal: preset.width, max: preset.width },
          height: { ideal: preset.height, max: preset.height },
          frameRate: { ideal: preset.frameRate, max: preset.frameRate },
        })
        .then(() => {
          showTransientNotice(
            next === "1080p"
              ? "Switched to 1080p 30fps (experimental)"
              : "Switched to 720p 30fps"
          );
        })
        .catch(() => {
          showTransientNotice(
            `Will use ${next === "1080p" ? "1080p Exp" : "720p 30"} on next share`
          );
        });
    } else {
      showTransientNotice(
        `Will use ${next === "1080p" ? "1080p Exp" : "720p 30"} on next share`
      );
    }
  }, [quality, isScreenShareEnabled, localParticipant, showTransientNotice]);

  const handleToggleStreamAudio = useCallback(
    (trackSid: string) => {
      const audioTrackRef = screenShareAudioTracks.find(
        (t) => t.publication.trackSid === trackSid
      );
      const publication = audioTrackRef?.publication;
      if (!(publication instanceof RemoteTrackPublication)) return;

      const currentlyMuted = mutedAudioTrackSids.has(trackSid);
      const nextMuted = !currentlyMuted;

      publication.setSubscribed(!nextMuted);
      setMutedAudioTrackSids((prev) => {
        const next = new Set(prev);
        if (nextMuted) next.add(trackSid);
        else next.delete(trackSid);
        return next;
      });
    },
    [screenShareAudioTracks, mutedAudioTrackSids]
  );

  const handleDisconnect = useCallback(() => {
    room.disconnect();
    onLeave();
  }, [room, onLeave]);

  const openStreamFor = useCallback((identity: string) => {
    setFocusedIdentity(identity);
    setIsStageOpen(true);
  }, []);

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
            onClick={handleToggleMic}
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
            onClick={() => void handleToggleScreenShare()}
            disabled={shareBusy || (!canScreenShare && !isScreenShareEnabled)}
            title={
              !canScreenShare && !isScreenShareEnabled
                ? "Screen sharing is not supported in this browser"
                : isScreenShareEnabled
                  ? "Stop sharing screen"
                  : "Share screen, window, or tab"
            }
            aria-label={
              isScreenShareEnabled ? "Stop sharing screen" : "Share screen"
            }
            className={`rounded-full p-1.5 transition disabled:cursor-not-allowed disabled:opacity-40 ${
              isScreenShareEnabled
                ? "bg-voice-active text-online hover:bg-danger/20 hover:text-danger-text"
                : "text-secondary hover:bg-hover-strong hover:text-primary"
            }`}
          >
            {isScreenShareEnabled ? (
              <MonitorOff className="h-4 w-4" />
            ) : (
              <MonitorUp className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={handleDisconnect}
            title="Leave voice"
            aria-label="Leave voice"
            className="rounded-full bg-danger/15 p-1.5 text-danger-text transition hover:bg-danger/30"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Watch Live banner when streams are active and stage is minimized */}
      {screenShareTracks.length > 0 && (
        <button
          type="button"
          onClick={() => {
            if (isStageOpen) {
              setIsStageOpen(false);
            } else if (effectiveFocusedIdentity) {
              openStreamFor(effectiveFocusedIdentity);
            }
          }}
          className={`mt-2 flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition ${
            isStageOpen
              ? "border-online/35 bg-voice-active text-online-soft hover:brightness-105"
              : "border-[#da373c]/40 bg-[#da373c]/15 text-primary hover:bg-[#da373c]/25"
          }`}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <Tv className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {isStageOpen
                ? "Hide Stream"
                : `Watch Live (${screenShareTracks.length})`}
            </span>
          </span>
          <span className="shrink-0 rounded bg-[#da373c] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
            Live
          </span>
        </button>
      )}

      {shareNotice && !stageVisible && (
        <p className="mt-1.5 truncate text-[10px] text-secondary">
          {shareNotice}
        </p>
      )}

      {/* Participants */}
      {participants.length > 0 && (
        <div className="nerv-scroll-thin mt-2 flex max-h-24 flex-wrap items-center gap-x-2.5 gap-y-1.5 overflow-y-auto border-t border-subtle pt-2">
          {participants.map((participant) => (
            <ParticipantChip
              key={participant.identity}
              participant={participant}
              memberProfile={profileById.get(participant.identity)}
              isSelf={participant.identity === localParticipant.identity}
              isSharing={sharingIdentities.has(participant.identity)}
              onWatch={() => openStreamFor(participant.identity)}
            />
          ))}
        </div>
      )}

      {/* Discord-style Theater Overlay portaled into ChatWorkspace <main> */}
      {stageVisible &&
        screenShareHostEl &&
        effectiveFocusedIdentity &&
        createPortal(
          <ScreenShareStage
            channelName={channelName}
            profileById={profileById}
            screenShareTracks={screenShareTracks}
            screenShareAudioTracks={screenShareAudioTracks}
            focusedIdentity={effectiveFocusedIdentity}
            localIdentity={localParticipant.identity}
            isMicrophoneEnabled={isMicrophoneEnabled}
            isLocalSharing={isScreenShareEnabled}
            shareBusy={shareBusy}
            canScreenShare={canScreenShare}
            quality={quality}
            shareNotice={shareNotice}
            mutedAudioTrackSids={mutedAudioTrackSids}
            onSelectIdentity={setFocusedIdentity}
            onToggleMic={handleToggleMic}
            onToggleScreenShare={() => void handleToggleScreenShare()}
            onToggleQuality={handleToggleQuality}
            onToggleStreamAudio={handleToggleStreamAudio}
            onMinimize={() => setIsStageOpen(false)}
            onLeave={handleDisconnect}
          />,
          screenShareHostEl
        )}
    </div>
  );
}

function ParticipantChip({
  participant,
  memberProfile,
  isSelf,
  isSharing,
  onWatch,
}: {
  participant: Participant;
  memberProfile?: Profile;
  isSelf: boolean;
  isSharing: boolean;
  onWatch: () => void;
}) {
  const isSpeaking = useIsSpeaking(participant);
  const name = participant.name?.trim() || participant.identity;

  const content = (
    <>
      <span
        className={`flex rounded-full ring-2 transition ${
          isSpeaking ? "ring-online" : "ring-transparent"
        }`}
      >
        <Avatar
          name={name}
          color={
            memberProfile?.avatar_color ||
            colorForIdentity(participant.identity)
          }
          src={memberProfile?.avatar_url}
          size="xs"
        />
      </span>
      <span className="max-w-24 truncate text-[11px] text-secondary">
        {name}
        {isSelf && <span className="text-faint"> (you)</span>}
      </span>
      {isSharing && (
        <span className="shrink-0 rounded bg-[#da373c] px-1 py-px text-[8px] font-bold uppercase tracking-wider text-white">
          Live
        </span>
      )}
    </>
  );

  if (isSharing) {
    return (
      <button
        type="button"
        onClick={onWatch}
        title={`Watch ${name}'s screen`}
        className="flex shrink-0 items-center gap-1.5 rounded-full pr-1 transition hover:bg-hover-strong"
      >
        {content}
      </button>
    );
  }

  return (
    <div className="flex shrink-0 items-center gap-1.5" title={name}>
      {content}
    </div>
  );
}