import { NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    channelId?: unknown;
  } | null;
  const channelId = typeof body?.channelId === "string" ? body.channelId : "";
  if (!channelId) {
    return NextResponse.json(
      { error: "channelId is required" },
      { status: 400 }
    );
  }

  const { data: channel, error: channelError } = await supabase
    .from("channels")
    .select("id, type")
    .eq("id", channelId)
    .maybeSingle();
  if (channelError || !channel || channel.type !== "voice") {
    return NextResponse.json(
      { error: "Voice room not found" },
      { status: 404 }
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, username, avatar_url, avatar_color")
    .eq("id", user.id)
    .maybeSingle();

  const displayName =
    profile?.display_name?.trim() ||
    profile?.username ||
    user.email?.split("@")[0] ||
    "friend";

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!apiKey || !apiSecret) {
    return NextResponse.json(
      { error: "LiveKit is not configured" },
      { status: 500 }
    );
  }

  const accessToken = new AccessToken(apiKey, apiSecret, {
    identity: user.id,
    name: displayName,
    metadata: JSON.stringify({
      avatar_url: profile?.avatar_url ?? null,
      avatar_color: profile?.avatar_color ?? null,
    }),
  });
  accessToken.addGrant({ roomJoin: true, room: channel.id });

  return NextResponse.json({ token: await accessToken.toJwt() });
}