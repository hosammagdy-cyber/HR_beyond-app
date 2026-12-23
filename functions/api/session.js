import { getSessionFromRequest, jsonResponse } from '../_lib/beyond_core.js';

export async function onRequestGet({ request, env }) {
  const session = getSessionFromRequest(request, env);
  if (!session.authenticated) {
    return jsonResponse({
      authenticated: false,
      configured: session.configured,
      code: session.code,
      message: session.message,
      redirectUrl: env?.BEYOND_REDIRECT_URL || null
    }, 200);
  }
  return jsonResponse({
    authenticated: true,
    configured: true,
    pollIntervalSeconds: 15
  }, 200);
}
