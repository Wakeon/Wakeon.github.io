import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

function jsonResponse(body: Record<string, unknown>, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

Deno.serve(async (request: Request) => {
  const allowedOrigins = (Deno.env.get("APP_ORIGINS") || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const origin = request.headers.get("Origin") || "";

  if (!allowedOrigins.length || !allowedOrigins.includes(origin)) {
    return new Response("Origin is not allowed.", { status: 403 });
  }
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const dailyApiKey = Deno.env.get("DAILY_API_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !dailyApiKey) {
    console.error("Daily call function is missing required server secrets.");
    return jsonResponse({ error: "Call service is not configured." }, 503, origin);
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return jsonResponse({ error: "Authentication required." }, 401, origin);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userResult, error: userError } = await userClient.auth.getUser();
  if (userError || !userResult.user) {
    return jsonResponse({ error: "Invalid session." }, 401, origin);
  }

  let payload: { action?: string; callType?: string; conversationId?: string; callId?: string };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400, origin);
  }
  if (!payload || typeof payload !== "object") {
    return jsonResponse({ error: "Invalid request body." }, 400, origin);
  }

  const { data: isAdmin, error: adminError } = await userClient.rpc("is_gallery_admin");
  if (adminError) {
    console.error("Unable to verify call administrator privileges.", adminError);
    return jsonResponse({ error: "Unable to verify access." }, 500, origin);
  }

  let roomName: string;
  let ownerId: string;
  let callType: string;
  let conversationId = "";
  let roomUrl: string | undefined;
  let callId: string | null = null;
  let createdRequest = false;
  let isOwner = false;
  let expiresAt = Math.floor(Date.now() / 1000) + 60 * 60;

  if (payload.action === "create") {
    if (
      isAdmin ||
      typeof payload.conversationId !== "string" ||
      (payload.callType !== "audio" && payload.callType !== "video")
    ) {
      return jsonResponse({ error: "Invalid call request." }, 400, origin);
    }
    conversationId = payload.conversationId;
    const requestedCallType = payload.callType;

    const { data: conversation, error: conversationError } = await userClient
      .from("chat_conversations")
      .select("id,owner_id")
      .eq("id", conversationId)
      .maybeSingle();
    if (conversationError || !conversation || conversation.owner_id !== userResult.user.id) {
      return jsonResponse({ error: "Conversation not found." }, 404, origin);
    }

    const windowStart = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count, error: rateError } = await serviceClient
      .from("call_requests")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", userResult.user.id)
      .in("status", ["waiting", "active"])
      .gte("created_at", windowStart);
    if (rateError) {
      console.error("Unable to check call request rate limit.", rateError);
      return jsonResponse({ error: "Unable to start a call right now." }, 500, origin);
    }
    if ((count || 0) >= 2) {
      return jsonResponse({ error: "Please wait before requesting another call." }, 429, origin);
    }

    callType = requestedCallType;
    ownerId = userResult.user.id;
    roomName = `wlab-${crypto.randomUUID()}`;
  } else if (payload.action === "join") {
    if (!isAdmin || typeof payload.callId !== "string") {
      return jsonResponse({ error: "Administrator access required." }, 403, origin);
    }

    const { data: call, error: callError } = await serviceClient
      .from("call_requests")
      .select("id,room_name,room_url,owner_id,call_type,status,expires_at")
      .eq("id", payload.callId)
      .maybeSingle();
    if (callError || !call || new Date(call.expires_at).getTime() <= Date.now()) {
      return jsonResponse({ error: "Call request not found or expired." }, 404, origin);
    }
    if (!["waiting", "active"].includes(call.status)) {
      return jsonResponse({ error: "This call is no longer available." }, 409, origin);
    }

    callId = call.id;
    roomName = call.room_name;
    roomUrl = call.room_url;
    ownerId = call.owner_id;
    callType = call.call_type;
    isOwner = true;
    expiresAt = Math.floor(new Date(call.expires_at).getTime() / 1000);
  } else {
    return jsonResponse({ error: "Invalid action." }, 400, origin);
  }

  const dailyHeaders = {
    Authorization: `Bearer ${dailyApiKey}`,
    "Content-Type": "application/json",
  };

  if (payload.action === "create") {
    const roomResponse = await fetch("https://api.daily.co/v1/rooms", {
      method: "POST",
      headers: dailyHeaders,
      body: JSON.stringify({
        name: roomName,
        privacy: "private",
        properties: {
          exp: expiresAt,
          eject_at_room_exp: true,
          start_video_off: callType === "audio",
          enable_chat: false,
        },
      }),
    });
    if (!roomResponse.ok) {
      console.error("Daily room creation failed.", await roomResponse.text());
      return jsonResponse({ error: "Unable to create a call room." }, 502, origin);
    }
    const roomPayload = await roomResponse.json();
    let parsedRoomUrl: URL | null = null;
    try {
      parsedRoomUrl = new URL(roomPayload.url);
    } catch {
      parsedRoomUrl = null;
    }
    if (
      !parsedRoomUrl ||
      parsedRoomUrl.protocol !== "https:" ||
      !(parsedRoomUrl.hostname === "daily.co" || parsedRoomUrl.hostname.endsWith(".daily.co")) ||
      parsedRoomUrl.pathname !== `/${roomName}`
    ) {
      await fetch(`https://api.daily.co/v1/rooms/${encodeURIComponent(roomName)}`, {
        method: "DELETE",
        headers: dailyHeaders,
      });
      console.error("Daily returned an invalid room URL.");
      return jsonResponse({ error: "Unable to create a secure call room." }, 502, origin);
    }
    roomUrl = parsedRoomUrl.toString();

    const { data: requestId, error: reservationError } = await serviceClient.rpc("reserve_call_request", {
      p_conversation_id: conversationId,
      p_owner_id: ownerId,
      p_call_type: callType,
      p_room_name: roomName,
      p_room_url: roomUrl,
      p_expires_at: new Date(expiresAt * 1000).toISOString(),
    });
    if (reservationError) {
      await fetch(`https://api.daily.co/v1/rooms/${encodeURIComponent(roomName)}`, {
        method: "DELETE",
        headers: dailyHeaders,
      });
      if (reservationError.code === "P0002") {
        return jsonResponse({ error: reservationError.message }, 429, origin);
      }
      console.error("Unable to save the Daily call request.", reservationError);
      return jsonResponse({ error: "Unable to save the call request." }, 500, origin);
    }
    if (!requestId) {
      await fetch(`https://api.daily.co/v1/rooms/${encodeURIComponent(roomName)}`, {
        method: "DELETE",
        headers: dailyHeaders,
      });
      console.error("Call request reservation returned no identifier.");
      return jsonResponse({ error: "Unable to save the call request." }, 500, origin);
    }
    callId = requestId;
    createdRequest = true;
  }

  const tokenResponse = await fetch("https://api.daily.co/v1/meeting-tokens", {
    method: "POST",
    headers: dailyHeaders,
    body: JSON.stringify({
      properties: {
        room_name: roomName,
        exp: expiresAt,
        eject_at_token_exp: true,
        is_owner: isOwner,
        user_name: isOwner ? "W-LAB Admin" : "Portfolio Visitor",
        user_id: isOwner ? userResult.user.id : ownerId,
      },
    }),
  });
  if (!tokenResponse.ok) {
    if (payload.action === "create") {
      await fetch(`https://api.daily.co/v1/rooms/${encodeURIComponent(roomName)}`, {
        method: "DELETE",
        headers: dailyHeaders,
      });
      if (createdRequest && callId) {
        const { error: expireError } = await serviceClient
          .from("call_requests")
          .update({ status: "expired" })
          .eq("id", callId);
        if (expireError) console.error("Unable to expire the failed call request.", expireError);
      }
    }
    console.error("Daily meeting token creation failed.", await tokenResponse.text());
    return jsonResponse({ error: "Unable to create a secure call token." }, 502, origin);
  }

  if (payload.action === "join" && callId) {
    const { error: updateError } = await serviceClient
      .from("call_requests")
      .update({ status: "active" })
      .eq("id", callId);
    if (updateError) {
      console.error("Unable to mark the call as active.", updateError);
      return jsonResponse({ error: "Unable to join this call." }, 500, origin);
    }
  }

  const tokenPayload = await tokenResponse.json();
  if (!roomUrl) {
    console.error("Call room URL is missing.");
    return jsonResponse({ error: "Unable to resolve the call room." }, 500, origin);
  }

  return jsonResponse({ callId, roomUrl, token: tokenPayload.token }, 200, origin);
});
