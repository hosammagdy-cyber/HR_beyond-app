import { getSessionFromRequest, fetchDirectoryFromServer, buildVersionSignal, jsonResponse } from '../_lib/beyond_core.js';

export async function onRequestGet({ request, env }) {
  const session = getSessionFromRequest(request, env);
  if (!session.authenticated) {
    return jsonResponse({ ok: false, code: session.code }, 401);
  }
  const supabaseUrl = env?.SUPABASE_URL;
  if (!supabaseUrl) {
    return jsonResponse({ ok: false, code: 'MISCONFIGURED' }, 500);
  }
  const result = await fetchDirectoryFromServer({
    supabaseUrl,
    env,
    accessToken: session.accessToken
  });
  if (!result.ok) {
    return jsonResponse({ ok: false, code: 'UPSTREAM_ERROR' }, result.status || 502);
  }
  // Signal ONLY: no employee records, names, IDs, or personal data
  const signal = buildVersionSignal(result.rows);
  return jsonResponse({ ok: true, token: signal.token, count: signal.count }, 200);
}
