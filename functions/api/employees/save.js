import { getSessionFromRequest, saveEmployeeViaApprovedRpc, createSupabaseUserHeaders, jsonResponse } from '../../_lib/beyond_core.js';

export async function onRequestPost({ request, env }) {
  const session = getSessionFromRequest(request, env);
  if (!session.authenticated) {
    return jsonResponse({ ok: false, code: session.code, draftKept: true, message: session.message }, 401);
  }
  const supabaseUrl = env?.SUPABASE_URL;
  if (!supabaseUrl) {
    return jsonResponse({ ok: false, code: 'MISCONFIGURED', draftKept: true, message: 'SUPABASE_URL not configured.' }, 500);
  }
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ ok: false, code: 'BAD_REQUEST', draftKept: true, message: 'Invalid JSON body.' }, 400);
  }

  // Fetch caller's real role/permissions from profiles using their own JWT (never trust client-sent perms)
  const headers = createSupabaseUserHeaders(env, session.accessToken);
  const userResp = await fetch(`${supabaseUrl}/auth/v1/user`, { headers });
  if (!userResp.ok) {
    return jsonResponse({ ok: false, code: 'UNAUTHENTICATED', draftKept: true, message: 'Invalid or expired session.' }, 401);
  }
  const authUser = await userResp.json();
  const profResp = await fetch(
    `${supabaseUrl}/rest/v1/profiles?select=role,can_assign_projects&email=eq.${encodeURIComponent(String(authUser.email || '').toLowerCase())}&limit=1`,
    { headers }
  );
  const profRows = profResp.ok ? await profResp.json() : [];
  const role = (profRows && profRows[0] && profRows[0].role) || 'Viewer';
  const perms = {
    role,
    canEdit: /owner|admin|super/i.test(role),
    canAssignProjects: Boolean(/owner/i.test(role) || (profRows && profRows[0] && profRows[0].can_assign_projects))
  };

  const result = await saveEmployeeViaApprovedRpc({
    supabaseUrl,
    env,
    accessToken: session.accessToken,
    perms,
    orig: body.orig,
    draft: body.draft,
    baseUpdatedAt: body.baseUpdatedAt,
    reason: body.reason
  });
  return jsonResponse(result, result.httpStatus || 200);
}
