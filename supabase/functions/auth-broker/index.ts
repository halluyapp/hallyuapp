// auth-broker — the web relay for Rork Auth (api.rork.com).
//
// Browsers only send cross-origin calls to hosts that answer CORS for the calling origin.
// api.rork.com allowlists rork.com and *.rork.app, so from any other origin — GitHub Pages,
// localhost, a custom domain — every direct /oauth/* call is blocked before it leaves the page.
// Native apps never hit this. This function performs the same three calls server-to-server,
// where no CORS exists, injects the server-stored Rork app key when a web build omits it, and
// returns Rork's JSON and status code cleanly.
//
// It is a fixed relay, not an open one: the destination is one of exactly three Rork /oauth/*
// endpoints (plus a read-only GET /status check that never exposes secrets).

import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';

const brokerCorsHeaders = {
  ...corsHeaders,
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

const RORK_AUTH_URL = (Deno.env.get('RORK_AUTH_URL') || 'https://api.rork.com').replace(/\/$/, '');
const SERVER_APP_KEY = (
  Deno.env.get('RORK_APP_KEY') ||
  Deno.env.get('EXPO_PUBLIC_RORK_APP_KEY') ||
  ''
).trim();

const UPSTREAM: Record<string, string> = {
  initiate: `${RORK_AUTH_URL}/oauth/initiate`,
  token: `${RORK_AUTH_URL}/oauth/token`,
  refresh: `${RORK_AUTH_URL}/oauth/refresh`,
};

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: brokerCorsHeaders });

  const action = new URL(req.url).pathname.split('/').filter(Boolean).pop() ?? '';

  if (req.method === 'GET' && action === 'status') {
    return new Response(
      JSON.stringify({ configured: Boolean(SERVER_APP_KEY), broker: true }),
      {
        status: 200,
        headers: { ...brokerCorsHeaders, 'Content-Type': 'application/json' },
      },
    );
  }

  if (req.method !== 'POST') return errorResponse('POST only', 405);

  const upstream = UPSTREAM[action];
  if (!upstream) {
    return errorResponse(`Unknown auth action "${action}" — expected initiate, token, refresh or status`, 404);
  }

  let payload: Record<string, unknown>;
  try {
    const raw = await req.text();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return errorResponse('A JSON object request body is required', 400);
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return errorResponse('A JSON request body is required', 400);
  }

  const clientAppKey = typeof payload.app_key === 'string' ? payload.app_key.trim() : '';
  if (!clientAppKey && SERVER_APP_KEY) {
    payload = { ...payload, app_key: SERVER_APP_KEY };
  }

  if (typeof payload.app_key !== 'string' || !payload.app_key.trim()) {
    return jsonResponse({ error: 'Rork Auth app key is not configured on the auth broker.' }, 503);
  }

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(upstream, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    return errorResponse(`Rork Auth could not be reached: ${e instanceof Error ? e.message : String(e)}`, 502);
  }

  const text = await upstreamRes.text();
  return new Response(text, {
    status: upstreamRes.status,
    headers: { ...brokerCorsHeaders, 'Content-Type': 'application/json' },
  });
});
