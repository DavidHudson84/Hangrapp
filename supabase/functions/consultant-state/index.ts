// consultant-state, as deployed to the Hangr database (hangr-ops) for the Saturday move.
// Same rules as supabase/functions/state (the old project), reading and writing
// consultant.businesses, plus quickPicks: the business's own common answers, readable
// by everyone in the business and written only by roles holding 'claims'
// (owner, admin, manager).
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { createClient as __cc } from "jsr:@supabase/supabase-js@2";
const __CFG: Record<string, unknown> = await (async () => {
  try {
    const a = __cc(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data } = await a.schema("consultant").rpc("config");
    return (data ?? {}) as Record<string, unknown>;
  } catch { return {}; }
})();
const __MAP: Record<string, string> = { RESEND_API_KEY: "resend_key", EMAIL_FROM: "email_from",
  ALLOWED_ORIGIN: "allowed_origin", APP_SIGNIN_URL: "app_signin_url", TRIAL_INBOX: "trial_inbox",
  ALLOW_CUSTOMER_SEND: "allow_customer_send" };
function cenv(name: string): string | undefined {
  const k = __MAP[name];
  if (k && __CFG[k] !== undefined && __CFG[k] !== null && __CFG[k] !== "") return String(__CFG[k]);
  return Deno.env.get(name);
}
async function mfaBlock(auth: string): Promise<Response | null> {
  const c = __cc(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: auth } } });
  const { data } = await c.schema("consultant").rpc("my_access");
  if (data && (data as Record<string, unknown>).mfa_needed) {
    return new Response(JSON.stringify({ error: "Enter the code from your authenticator app to carry on.", code: "mfa_required" }),
      { status: 403, headers: { "Access-Control-Allow-Origin": cenv("ALLOWED_ORIGIN") ?? "*",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "content-type": "application/json" } });
  }
  return null;
}

const cors = {
  'Access-Control-Allow-Origin': cenv('ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'content-type': 'application/json' },
  });

const MAX_BLOB = 12_000_000;

const ROLE_CAPS: Record<string, string[]> = {
  owner: ['chats.all', 'letters.all', 'claims', 'priceLists', 'documents', 'knowledge.edit',
          'staffRecords', 'financials', 'settings', 'training.manage', 'training.signoff'],
  admin: ['chats.all', 'letters.all', 'claims', 'priceLists', 'documents', 'knowledge.edit',
          'staffRecords', 'financials', 'settings', 'training.manage', 'training.signoff'],
  manager: ['chats.all', 'letters.all', 'claims', 'priceLists', 'documents', 'training.signoff'],
  staff: ['priceLists', 'documents'],
};

const can = (role: string, cap: string) => (ROLE_CAPS[role] ?? ROLE_CAPS.staff).includes(cap);

const HR_LETTERS = new Set([
  'first-warning', 'final-warning', 'show-cause', 'conversion', 'hours-change', 'redundancy',
]);

const DOC_STAFF_SAFE = new Set(['Equipment manual', 'SOP / procedure']);

const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

const idOf = (x: Record<string, unknown>) => String(x?.id ?? '');
const touched = (x: Record<string, unknown>) => Number(x?.updatedAt ?? x?.createdAt ?? 0);

const ownedBy = (uid: string) => (x: Record<string, unknown>) =>
  x && x.createdBy ? x.createdBy === uid : false;

const ownsLetter = (uid: string) => (l: Record<string, unknown>) =>
  ownedBy(uid)(l) && !HR_LETTERS.has(String(l?.type ?? ''));

const docVisible = (d: Record<string, unknown>, role: string) => {
  if (!d) return false;
  if (role !== 'staff') return true;
  if (d.staffVisible === false) return false;
  return DOC_STAFF_SAFE.has(String(d.type ?? ''));
};

const STAFF_SAFE_FIELDS = ['id', 'name', 'userId', 'startDate'];
const redactStaff = (s: Record<string, unknown>) => {
  const out: Record<string, unknown> = {};
  for (const f of STAFF_SAFE_FIELDS) if (f in s) out[f] = s[f];
  return out;
};

const redactProfile = (p: Record<string, unknown>, role: string) => {
  if (can(role, 'settings')) return p;
  const out = { ...p };
  delete out.ownerPin;
  return out;
};

// The business's own common answers: { list: [text] }. Text only, trimmed and capped,
// so a save can't turn this into a place to park anything else.
const cleanPicks = (v: unknown): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const [k, list] of Object.entries(obj(v))) {
    if (!/^[A-Za-z]{1,40}$/.test(k) || !Array.isArray(list)) continue;
    out[k] = Array.from(new Set(list.filter((x) => typeof x === 'string')
      .map((x) => x.trim().slice(0, 300)).filter(Boolean))).slice(0, 100);
  }
  return out;
};

function forRole(stored: Record<string, unknown>, role: string, uid: string) {
  const mine = ownedBy(uid);
  const myLetter = ownsLetter(uid);

  const chats = arr(stored.chats);
  const problems = arr(stored.problems);
  const letters = arr(stored.letters);

  return {
    profile: redactProfile(obj(stored.profile), role),
    onboardingComplete: stored.onboardingComplete === true,

    chats: can(role, 'chats.all') ? chats : chats.filter(mine),
    activeChatId: stored.activeChatId ?? null,

    bills: can(role, 'financials') ? arr(stored.bills) : [],
    claims: can(role, 'claims') ? arr(stored.claims) : [],
    problems: can(role, 'claims') ? problems : problems.filter(mine),
    letters: can(role, 'letters.all') ? letters : letters.filter(myLetter),

    staff: can(role, 'staffRecords') ? arr(stored.staff) : arr(stored.staff).map(redactStaff),

    training: arr(stored.training),
    signoffs: arr(stored.signoffs),
    seenNotices: arr(stored.seenNotices),
    customCourses: arr(stored.customCourses),
    hiddenCourses: arr(stored.hiddenCourses),
    courseRules: obj(stored.courseRules),

    documents: can(role, 'documents')
      ? arr(stored.documents).filter((d) => docVisible(d, role))
      : [],
    priceLists: can(role, 'priceLists') ? arr(stored.priceLists) : [],
    quickPicks: cleanPicks(stored.quickPicks),

    staffMode: stored.staffMode === true,
    staffSessionStart: stored.staffSessionStart ?? 0,
  };
}

function mergeOwned(
  storedArr: Record<string, unknown>[],
  incomingArr: Record<string, unknown>[],
  owns: (x: Record<string, unknown>) => boolean,
) {
  const incomingById = new Map<string, Record<string, unknown>>();
  for (const item of incomingArr) if (owns(item) && idOf(item)) incomingById.set(idOf(item), item);

  const out: Record<string, unknown>[] = [];
  const seen = new Set<string>();

  for (const item of storedArr) {
    if (!owns(item)) { out.push(item); continue; }
    const updated = incomingById.get(idOf(item));
    if (updated) { out.push(updated); seen.add(idOf(item)); }
  }
  for (const [id, item] of incomingById) if (!seen.has(id)) out.push(item);

  return out;
}

function mergeById(
  storedArr: Record<string, unknown>[],
  incomingArr: Record<string, unknown>[],
  deleted: Set<string>,
) {
  const incomingById = new Map<string, Record<string, unknown>>();
  for (const item of incomingArr) if (idOf(item)) incomingById.set(idOf(item), item);

  const out: Record<string, unknown>[] = [];
  const seen = new Set<string>();

  for (const item of storedArr) {
    const id = idOf(item);
    if (id && deleted.has(id)) continue;
    const updated = id ? incomingById.get(id) : null;
    out.push(updated && touched(updated) >= touched(item) ? updated : item);
    if (id) seen.add(id);
  }
  for (const [id, item] of incomingById) if (!seen.has(id) && !deleted.has(id)) out.push(item);

  return out;
}

const allowedDeletes = (v: unknown, visible: Record<string, unknown>[]) => {
  const seen = new Set(visible.map(idOf).filter(Boolean));
  const out = new Set<string>();
  if (Array.isArray(v)) for (const x of v) if (typeof x === 'string' && seen.has(x)) out.add(x);
  return out;
};

function mergeAppendOnly(
  storedArr: Record<string, unknown>[],
  incomingArr: Record<string, unknown>[],
) {
  const byId = new Map<string, Record<string, unknown>>();
  for (const r of storedArr.concat(incomingArr)) if (r && idOf(r)) byId.set(idOf(r), r);
  const when = (r: Record<string, unknown>) => Number(r.completedAt ?? r.at ?? 0);
  return Array.from(byId.values()).sort((a, b) => when(b) - when(a));
}

function mergeNotices(storedArr: unknown[], incomingArr: unknown[]) {
  return Array.from(new Set(storedArr.concat(incomingArr).map(String)));
}

function mergeBlob(
  stored: Record<string, unknown>,
  incoming: Record<string, unknown>,
  role: string,
  uid: string,
  deletes: Record<string, unknown>,
) {
  const next: Record<string, unknown> = { ...stored };
  const whole = (key: string, cap: string) => {
    if (can(role, cap) && key in incoming) next[key] = incoming[key];
  };

  whole('profile', 'settings');
  whole('onboardingComplete', 'settings');
  whole('bills', 'financials');
  whole('staff', 'staffRecords');
  whole('customCourses', 'training.manage');
  whole('hiddenCourses', 'training.manage');
  whole('courseRules', 'training.manage');
  whole('documents', 'knowledge.edit');
  whole('priceLists', 'knowledge.edit');
  whole('staffMode', 'settings');
  whole('staffSessionStart', 'settings');
  if (can(role, 'claims') && 'quickPicks' in incoming) next.quickPicks = cleanPicks(incoming.quickPicks);

  if ('activeChatId' in incoming) next.activeChatId = incoming.activeChatId;

  const mine = ownedBy(uid);
  const shown = forRole(stored, role, uid);

  next.chats = can(role, 'chats.all')
    ? mergeById(arr(stored.chats), arr(incoming.chats), allowedDeletes(deletes.chats, arr(shown.chats)))
    : mergeOwned(arr(stored.chats), arr(incoming.chats), mine);

  next.problems = can(role, 'claims')
    ? mergeById(arr(stored.problems), arr(incoming.problems), allowedDeletes(deletes.problems, arr(shown.problems)))
    : mergeOwned(arr(stored.problems), arr(incoming.problems), mine);

  next.claims = can(role, 'claims')
    ? mergeById(arr(stored.claims), arr(incoming.claims), allowedDeletes(deletes.claims, arr(shown.claims)))
    : (stored.claims ?? []);

  next.letters = can(role, 'letters.all')
    ? mergeById(arr(stored.letters), arr(incoming.letters), allowedDeletes(deletes.letters, arr(shown.letters)))
    : mergeOwned(arr(stored.letters), arr(incoming.letters), ownsLetter(uid));

  next.training = mergeAppendOnly(arr(stored.training), arr(incoming.training));

  next.signoffs = can(role, 'training.signoff')
    ? mergeAppendOnly(arr(stored.signoffs), arr(incoming.signoffs))
    : (stored.signoffs ?? []);

  next.seenNotices = mergeNotices(
    Array.isArray(stored.seenNotices) ? stored.seenNotices : [],
    Array.isArray(incoming.seenNotices) ? incoming.seenNotices : [],
  );

  return next;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'Sign in first.' }, 401);

  const caller = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: auth } } },
  );
  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const { data: userData, error: userErr } = await caller.auth.getUser();
  const me = userData?.user;
  if (userErr || !me) return json({ error: 'Sign in first.' }, 401);

  const { data: mem } = await admin
    .schema('consultant').from('memberships')
    .select('business_id, role')
    .eq('user_id', me.id)
    .limit(1)
    .maybeSingle();

  if (!mem) return json({ error: 'This login is not attached to a business.', code: 'no_business' }, 403);

  const businessId = mem.business_id as string;
  const role = String(mem.role ?? 'staff');
  { const blocked = await mfaBlock(auth); if (blocked) return blocked; }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'Bad request.' }, 400);
  }
  const action = String(payload.action ?? '');

  if (action === 'load') {
    const { data: biz, error } = await admin
      .schema('consultant').from('businesses')
      .select('data')
      .eq('id', businessId)
      .single();
    if (error) {
      console.error('load failed', error.message);
      return json({ error: 'Your business could not be loaded.' }, 500);
    }
    return json({
      ok: true,
      role,
      userId: me.id,
      businessId,
      blob: forRole(obj(biz?.data), role, me.id),
    });
  }

  if (action === 'save') {
    const incoming = payload.blob;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      return json({ error: 'Nothing to save.' }, 400);
    }
    if (JSON.stringify(incoming).length > MAX_BLOB) {
      return json({ error: 'That is too large to save.' }, 413);
    }

    const { data: biz, error: readErr } = await admin
      .schema('consultant').from('businesses')
      .select('data')
      .eq('id', businessId)
      .single();
    if (readErr) {
      console.error('save read failed', readErr.message);
      return json({ error: 'That could not be saved.' }, 500);
    }

    const stored = obj(biz?.data);
    const next = mergeBlob(stored, incoming as Record<string, unknown>, role, me.id, obj(payload.deletes));

    const patch: Record<string, unknown> = { data: next };
    if (can(role, 'settings')) {
      const name = obj(next.profile).businessName;
      patch.name = typeof name === 'string' && name.trim() ? name.trim().slice(0, 200) : null;
    }

    const { error: writeErr } = await admin.schema('consultant').from('businesses').update(patch).eq('id', businessId);
    if (writeErr) {
      console.error('save write failed', writeErr.message);
      return json({ error: 'That could not be saved.' }, 500);
    }

    const visible = forRole(next, role, me.id);
    return json({
      ok: true,
      training: next.training ?? [],
      chats: visible.chats,
      problems: visible.problems,
      letters: visible.letters,
      claims: visible.claims,
    });
  }

  return json({ error: 'Unknown action.' }, 400);
});
