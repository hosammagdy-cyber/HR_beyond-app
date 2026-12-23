// Server-side BFF core for Beyond (Cloudflare Pages Functions ONLY — NEVER served in public/)
// Zero service_role keys, zero hardcoded secrets, zero direct writes to public.employees.

export const ALLOWED_DIRECTORY_KEYS = Object.freeze([
  'id', 'no', 'en', 'ar', 'title', 'dept', 'team', 'status', 'updated_at'
]);

export const DIRECTORY_SELECT_COLS = ALLOWED_DIRECTORY_KEYS.join(',');

const RPC_PATCH_FIELDS = { ar: 'ar', en: 'en', title: 'title' };
const RPC_ORG_FIELDS = { no: 'p_new_no', dept: 'p_dept', team: 'p_team' };

export function projectDirectoryRow(row) {
  const out = {};
  if (!row || typeof row !== 'object') return out;
  for (const key of ALLOWED_DIRECTORY_KEYS) {
    if (Object.hasOwn(row, key)) out[key] = row[key];
  }
  return out;
}

export function buildVersionSignal(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { token: 'empty:0', count: 0 };
  }
  let maxTs = '';
  for (const r of rows) {
    const u = String(r.updated_at || '');
    if (u > maxTs) maxTs = u;
  }
  // Signal contains NO employee names, IDs, or personal fields
  return { token: `${maxTs}:${rows.length}`, count: rows.length };
}

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY'
    }
  });
}

// Fail-closed cookie reader: expects an HttpOnly, Secure, SameSite=Lax cookie issued ONLY after approved SSO/OIDC callback
export function getSessionFromRequest(request, env) {
  const authEnabled = String(env?.BEYOND_SSO_ENABLED || '').toLowerCase() === 'true';
  if (!authEnabled) {
    return {
      authenticated: false,
      configured: false,
      code: 'AUTH_NOT_CONFIGURED',
      message: 'Independent SSO/OIDC login is not yet enabled in Supabase Auth. Beyond remains locked (fail-closed).'
    };
  }
  const cookieHeader = request.headers.get('Cookie') || '';
  const match = cookieHeader.match(/(?:^|;\s*)beyond_access_token=([^;]+)/);
  if (!match || !match[1]) {
    return {
      authenticated: false,
      configured: true,
      code: 'UNAUTHENTICATED',
      message: 'Sign in through the approved independent identity provider.'
    };
  }
  return {
    authenticated: true,
    configured: true,
    accessToken: decodeURIComponent(match[1])
  };
}

// Calls Supabase REST/RPC strictly using the authenticated user's JWT (NEVER service_role!)
export function createSupabaseUserHeaders(env, accessToken) {
  const anonKey = env?.SUPABASE_PUBLISHABLE_KEY || '';
  if (!anonKey || !accessToken) {
    throw new Error('Missing SUPABASE_PUBLISHABLE_KEY or user access token');
  }
  return {
    'apikey': anonKey,
    'Authorization': `Bearer ${accessToken}`,
    'Content-Type': 'application/json'
  };
}

export async function fetchDirectoryFromServer({ supabaseUrl, env, accessToken, fetchImpl = fetch }) {
  const headers = createSupabaseUserHeaders(env, accessToken);
  const useRpc = String(env?.BEYOND_USE_DIRECTORY_RPC || '').toLowerCase() === 'true';
  const url = useRpc
    ? `${supabaseUrl}/rest/v1/rpc/beyond_list_directory`
    : `${supabaseUrl}/rest/v1/employees?select=${encodeURIComponent(DIRECTORY_SELECT_COLS)}&limit=1500`;
  const resp = await fetchImpl(url, {
    method: useRpc ? 'POST' : 'GET',
    headers,
    body: useRpc ? '{}' : undefined
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    return { ok: false, status: resp.status, error: errText || `HTTP ${resp.status}`, rows: [] };
  }
  const raw = await resp.json();
  const rows = Array.isArray(raw) ? raw.map(projectDirectoryRow) : [];
  return { ok: true, status: 200, rows };
}

export async function saveEmployeeViaApprovedRpc({
  supabaseUrl,
  env,
  accessToken,
  perms,
  orig,
  draft,
  baseUpdatedAt,
  reason,
  fetchImpl = fetch
}) {
  if (!perms || !perms.canEdit) {
    return { ok: false, httpStatus: 403, code: 'FORBIDDEN', draftKept: true, message: 'You do not have permission to edit employee records.' };
  }
  if (!orig || orig.id == null) {
    return { ok: false, httpStatus: 400, code: 'INVALID_EMPLOYEE', draftKept: true, message: 'Missing employee identifier.' };
  }
  if (draft && Object.hasOwn(draft, 'status') && String(draft.status ?? '').trim() !== String(orig.status ?? '').trim()) {
    return { ok: false, httpStatus: 400, code: 'STATUS_READ_ONLY', draftKept: true, message: 'Employment status is read-only in Beyond. Use HRMgr Live status approval workflow.' };
  }
  const expected = baseUpdatedAt === undefined || baseUpdatedAt === null ? '' : String(baseUpdatedAt).trim();
  if (!expected) {
    return { ok: false, httpStatus: 400, code: 'MISSING_VERSION', draftKept: true, message: 'Record version (updated_at) is required before saving. Reload and retry.' };
  }

  const p_fields = {};
  const org = {};
  const changed = [];
  for (const [k, rpcKey] of Object.entries(RPC_PATCH_FIELDS)) {
    if (!Object.hasOwn(draft || {}, k)) continue;
    const ov = String(orig[k] ?? '').trim();
    const nv = String(draft[k] ?? '').trim();
    if (ov !== nv) {
      p_fields[rpcKey] = nv;
      changed.push(k);
    }
  }
  for (const [k, rpcParam] of Object.entries(RPC_ORG_FIELDS)) {
    if (!Object.hasOwn(draft || {}, k)) continue;
    const ov = String(orig[k] ?? '').trim();
    const nv = String(draft[k] ?? '').trim();
    if (ov !== nv) {
      org[rpcParam] = nv;
      changed.push(k);
    }
  }
  if (!changed.length) {
    return { ok: true, httpStatus: 200, code: 'NO_CHANGE', record: projectDirectoryRow(orig), changed: [] };
  }
  let cleanReason = null;
  if (Object.keys(org).length > 0) {
    if (!(perms.role === 'Owner' || perms.canAssignProjects)) {
      return { ok: false, httpStatus: 403, code: 'FORBIDDEN', draftKept: true, message: 'Org/assignment changes require separate permission.' };
    }
    cleanReason = String(reason || '').trim();
    if (cleanReason.length < 5) {
      return { ok: false, httpStatus: 400, code: 'REASON_REQUIRED', draftKept: true, message: 'Enter a reason of at least 5 characters for org changes.' };
    }
  }

  const payload = Object.assign(
    {
      p_emp: orig.id,
      p_fields,
      p_new_no: null,
      p_dept: null,
      p_team: null,
      p_reason: cleanReason,
      p_expected_at: expected
    },
    org
  );

  const headers = createSupabaseUserHeaders(env, accessToken);
  const resp = await fetchImpl(`${supabaseUrl}/rest/v1/rpc/save_employee_revision_s`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });

  if (!resp.ok) {
    let errObj = {};
    try { errObj = await resp.json(); } catch (_) {}
    const code = String(errObj.code || '');
    const msg = String(errObj.message || `HTTP ${resp.status}`);
    if (code === '55000' && msg === 'Revision S Save is paused') {
      return { ok: false, httpStatus: 423, code: 'PAUSED', draftKept: true, message: 'Employee Save is temporarily paused. Your draft is preserved.' };
    }
    if (code === '40001') {
      return { ok: false, httpStatus: 409, code: 'CONFLICT', draftKept: true, message: 'Conflict: record was modified after you opened it. Draft preserved.' };
    }
    if (code === '42501' || resp.status === 401 || resp.status === 403 || /permission|denied|unauthorized|rls/i.test(msg)) {
      return { ok: false, httpStatus: 403, code: 'FORBIDDEN', draftKept: true, message: 'Save rejected by server permissions. Draft preserved.' };
    }
    return { ok: false, httpStatus: resp.status || 500, code: 'ERROR', draftKept: true, message: msg };
  }

  const savedEdit = await resp.json().catch(() => null);
  const version = savedEdit && savedEdit.version;
  if (!version) {
    return { ok: false, httpStatus: 502, code: 'UNCONFIRMED', draftKept: true, message: 'Could not confirm save (missing revision version). Draft preserved.' };
  }

  const updated = projectDirectoryRow(Object.assign({}, orig, p_fields, { updated_at: String(version) }));
  if (Object.hasOwn(org, 'p_new_no')) updated.no = org.p_new_no;
  if (Object.hasOwn(org, 'p_dept')) updated.dept = org.p_dept;
  if (Object.hasOwn(org, 'p_team')) updated.team = org.p_team;

  return {
    ok: true,
    httpStatus: 200,
    code: 'SAVED',
    version: String(version),
    record: updated,
    changed
  };
}
