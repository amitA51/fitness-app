/**
 * Fake Supabase backend for Playwright: a signed-in coach with no live server.
 *
 * - Seeds a session in localStorage under the key supabase-js reads
 *   (`sb-<project ref>-auth-token`, the storageKey src/lib/supabase.ts passes),
 *   with `expires_at` far in the future so auth-js never refreshes it.
 * - Answers every HTTP call to the project host from in-memory tables
 *   (coachFixtures.ts): PostgREST reads with filters / order / limit / embeds /
 *   counts, inserts, upserts, updates, deletes, the RPCs the coach screens call,
 *   storage signed URLs (a placeholder image), edge functions and auth.
 * - Mocks the realtime websocket without ever connecting to the server; the
 *   socket stays open and silent, so channels simply never receive events.
 *
 * Nothing is ever passed through to the network: an unmatched call to the
 * project gets an empty answer and is logged as UNKNOWN, so the log shows what
 * the fixture is missing. This is what keeps the walk off the live project.
 */

import fs from 'node:fs';
import type { BrowserContext, Request, Route } from '@playwright/test';
import { loadEnv } from 'vite';
import {
  CHECK_IN_PHOTO_PATH,
  COACH_EMAIL,
  COACH_ID,
  COACH_NAME,
  type Row,
  type Tables,
  buildCoachFixtures,
} from './coachFixtures';

// Playwright runs from the repo root (where playwright.config.ts lives); admin-qa.spec.ts relies on the same.
const REPO_ROOT = process.cwd();
const DAY = 86_400_000;

/** The project URL the dev server inlines, read the way Vite reads it. */
export function supabaseUrlFromEnv(): URL {
  const env = loadEnv('development', REPO_ROOT, 'VITE_');
  const raw = process.env.VITE_SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? '';
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(
      'fakeSupabase: VITE_SUPABASE_URL is not a URL. The app runs local-only without it, so there is no coach shell to walk.'
    );
  }
  if (url.protocol !== 'https:') throw new Error('fakeSupabase: VITE_SUPABASE_URL must be https');
  return url;
}

// ---- session ---------------------------------------------------------------

const b64url = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Who the fake session belongs to. `role` is the server role (profiles.role). */
export interface FakePersona {
  id: string;
  email: string;
  name: string;
  role: 'coach' | 'trainee';
}

const COACH_PERSONA: FakePersona = {
  id: COACH_ID,
  email: COACH_EMAIL,
  name: COACH_NAME,
  role: 'coach',
};

function fakeJwt(persona: FakePersona, now: number, expiresAt: number): string {
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const payload = b64url({
    sub: persona.id,
    email: persona.email,
    role: 'authenticated',
    aud: 'authenticated',
    iat: Math.floor(now / 1000),
    exp: expiresAt,
    session_id: 'e2e-fake-session',
  });
  return `${header}.${payload}.ZmFrZS1zaWduYXR1cmU`;
}

function fakeUser(persona: FakePersona, now: number): Row {
  const created = new Date(now - 200 * DAY).toISOString();
  return {
    id: persona.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: persona.email,
    email_confirmed_at: created,
    confirmed_at: created,
    last_sign_in_at: new Date(now - DAY).toISOString(),
    phone: '',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { full_name: persona.name },
    identities: [],
    is_anonymous: false,
    created_at: created,
    updated_at: created,
  };
}

function fakeSession(persona: FakePersona, now: number): Row {
  // 2100-01-01: never inside auth-js's refresh margin.
  const expiresAt = 4_102_444_800;
  return {
    access_token: fakeJwt(persona, now, expiresAt),
    token_type: 'bearer',
    expires_in: expiresAt - Math.floor(now / 1000),
    expires_at: expiresAt,
    refresh_token: 'e2e-fake-refresh-token',
    user: fakeUser(persona, now),
  };
}

const CONSENT = JSON.stringify({
  necessary: true,
  analytics: false,
  marketing: false,
  version: '2026-06-09',
  decidedAt: '2026-10-28T22:00:00.000Z',
});

// ---- PostgREST emulation ---------------------------------------------------

type Predicate = (row: Row) => boolean;

/** Split on commas that are not inside parentheses or double quotes. */
function splitTopLevel(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = '';
  for (const ch of input) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === '(') depth += 1;
    if (!quoted && ch === ')') depth -= 1;
    if (!quoted && depth === 0 && ch === ',') {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.length > 0) parts.push(current);
  return parts.map((p) => p.trim()).filter((p) => p.length > 0);
}

const unquote = (v: string): string =>
  v.length >= 2 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1) : v;

function compare(cell: unknown, raw: string): number {
  if (typeof cell === 'number' && raw !== '' && Number.isFinite(Number(raw))) {
    return cell - Number(raw);
  }
  const a = String(cell);
  return a < raw ? -1 : a > raw ? 1 : 0;
}

function likeToRegExp(pattern: string, flags: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[*%]/g, '.*');
  return new RegExp(`^${escaped}$`, flags);
}

/** `op.value` (optionally `not.op.value`) applied to one column. */
function columnPredicate(column: string, expr: string): Predicate {
  if (expr.startsWith('not.')) {
    const inner = columnPredicate(column, expr.slice(4));
    return (row) => !inner(row);
  }
  const dot = expr.indexOf('.');
  const op = dot === -1 ? expr : expr.slice(0, dot);
  const value = dot === -1 ? '' : expr.slice(dot + 1);
  const cellOf = (row: Row): unknown => row[column];
  switch (op) {
    case 'eq':
      return (row) =>
        cellOf(row) !== null &&
        cellOf(row) !== undefined &&
        compare(cellOf(row), unquote(value)) === 0;
    case 'neq':
      return (row) =>
        cellOf(row) !== null &&
        cellOf(row) !== undefined &&
        compare(cellOf(row), unquote(value)) !== 0;
    case 'gt':
      return (row) => cellOf(row) != null && compare(cellOf(row), unquote(value)) > 0;
    case 'gte':
      return (row) => cellOf(row) != null && compare(cellOf(row), unquote(value)) >= 0;
    case 'lt':
      return (row) => cellOf(row) != null && compare(cellOf(row), unquote(value)) < 0;
    case 'lte':
      return (row) => cellOf(row) != null && compare(cellOf(row), unquote(value)) <= 0;
    case 'like':
      return (row) => likeToRegExp(unquote(value), '').test(String(cellOf(row) ?? ''));
    case 'ilike':
      return (row) => likeToRegExp(unquote(value), 'i').test(String(cellOf(row) ?? ''));
    case 'is':
      if (value === 'null') return (row) => cellOf(row) === null || cellOf(row) === undefined;
      if (value === 'true') return (row) => cellOf(row) === true;
      if (value === 'false') return (row) => cellOf(row) === false;
      return () => true;
    case 'in': {
      const list = splitTopLevel(value.replace(/^\(/, '').replace(/\)$/, '')).map(unquote);
      return (row) => cellOf(row) != null && list.some((v) => compare(cellOf(row), v) === 0);
    }
    case 'cs': {
      // Array / JSON containment, enough for `tags=cs.{a,b}`.
      const wanted = value
        .replace(/^[{[]/, '')
        .replace(/[}\]]$/, '')
        .split(',')
        .map(unquote);
      return (row) => {
        const cell = cellOf(row);
        return Array.isArray(cell) && wanted.every((w) => cell.map(String).includes(w));
      };
    }
    default:
      return () => true;
  }
}

/** `or=(a.eq.1,and(b.gt.2,c.is.null))` and friends. */
function logicPredicate(kind: 'or' | 'and', body: string): Predicate {
  const inner = body.replace(/^\(/, '').replace(/\)$/, '');
  const parts = splitTopLevel(inner).map((part): Predicate => {
    const nested = /^(not\.)?(and|or)\((.*)\)$/s.exec(part);
    if (nested) {
      const p = logicPredicate(nested[2] as 'or' | 'and', `(${nested[3]})`);
      return nested[1] ? (row) => !p(row) : p;
    }
    const dot = part.indexOf('.');
    return columnPredicate(part.slice(0, dot), part.slice(dot + 1));
  });
  return kind === 'or' ? (row) => parts.some((p) => p(row)) : (row) => parts.every((p) => p(row));
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

function filtersOf(url: URL, note: (s: string) => void): Predicate[] {
  const out: Predicate[] = [];
  for (const [key, value] of url.searchParams) {
    if (RESERVED.has(key)) continue;
    if (key === 'or' || key === 'and') {
      out.push(logicPredicate(key, value));
      continue;
    }
    if (key.includes('.')) {
      note(`embedded filter ignored: ${key}=${value}`);
      continue;
    }
    out.push(columnPredicate(key, value));
  }
  return out;
}

interface SelectItem {
  kind: 'star' | 'column' | 'embed' | 'count';
  name: string;
  alias: string;
  table?: string;
  hint?: string;
  inner?: SelectItem[];
}

function parseSelect(select: string | null): SelectItem[] {
  if (!select) return [{ kind: 'star', name: '*', alias: '*' }];
  return splitTopLevel(select).map((item): SelectItem => {
    const embed = /^(?:(\w+):)?(\w+)(?:!(\w+))?\((.*)\)$/s.exec(item);
    if (embed) {
      const [, alias, table, hint, inner] = embed;
      if (table === 'count' && !inner)
        return { kind: 'count', name: 'count', alias: alias ?? 'count' };
      return {
        kind: 'embed',
        name: table ?? '',
        alias: alias ?? table ?? '',
        table,
        hint,
        inner: parseSelect(inner || '*'),
      };
    }
    if (item === '*') return { kind: 'star', name: '*', alias: '*' };
    if (item === 'count') return { kind: 'count', name: 'count', alias: 'count' };
    const [aliasPart, columnPart] = item.includes(':') ? item.split(':', 2) : [undefined, item];
    const base = (columnPart ?? '').split('::')[0]?.split('->')[0] ?? '';
    return { kind: 'column', name: base, alias: aliasPart ?? base };
  });
}

/** Many-to-one FK column from a constraint name: coach_clients_client_id_profile_fkey -> client_id. */
function fkColumnFromHint(table: string, hint: string | undefined): string | null {
  if (!hint || !hint.endsWith('fkey')) return null;
  const rest = hint.startsWith(`${table}_`) ? hint.slice(table.length + 1) : hint;
  const match = /^(.*?_id)(?:_|$)/.exec(rest);
  return match?.[1] ?? null;
}

/** One-to-many embeds the app uses without a hint: parent table -> child column. */
const CHILD_FK: Record<string, Record<string, string>> = {
  client_groups: { client_group_members: 'group_id', group_messages: 'group_id' },
};

class FakeDb {
  constructor(
    readonly tables: Tables,
    private readonly note: (s: string) => void
  ) {}

  rowsOf(table: string): Row[] {
    let rows = this.tables[table];
    if (!rows) {
      rows = [];
      this.tables[table] = rows;
    }
    return rows;
  }

  has(table: string): boolean {
    return table in this.tables;
  }

  project(table: string, row: Row, items: SelectItem[]): Row {
    const out: Row = {};
    for (const item of items) {
      if (item.kind === 'star') Object.assign(out, row);
      else if (item.kind === 'column') out[item.alias] = row[item.name] ?? null;
      else if (item.kind === 'embed') out[item.alias] = this.embed(table, row, item);
    }
    return out;
  }

  private embed(table: string, row: Row, item: SelectItem): unknown {
    const target = item.table ?? '';
    const inner = item.inner ?? [];
    const fkCol = fkColumnFromHint(table, item.hint);
    if (fkCol) {
      const found = this.rowsOf(target).find((r) => r.id === row[fkCol]);
      return found ? this.project(target, found, inner) : null;
    }
    const childCol = CHILD_FK[table]?.[target];
    if (childCol) {
      const children = this.rowsOf(target).filter((r) => r[childCol] === row.id);
      if (inner.length === 1 && inner[0]?.kind === 'count') return [{ count: children.length }];
      return children.map((c) => this.project(target, c, inner));
    }
    const singular = `${target.replace(/s$/, '')}_id`;
    if (singular in row) {
      const found = this.rowsOf(target).find((r) => r.id === row[singular]);
      return found ? this.project(target, found, inner) : null;
    }
    this.note(`UNRESOLVED EMBED ${table} -> ${item.alias}:${target}!${item.hint ?? ''}`);
    return null;
  }
}

function sortRows(rows: Row[], order: string | null): Row[] {
  if (!order) return rows;
  const keys = order.split(',').map((part) => {
    const [column = '', ...mods] = part.split('.');
    return {
      column,
      desc: mods.includes('desc'),
      nullsFirst:
        mods.includes('nullsfirst') || (!mods.includes('nullslast') && mods.includes('desc')),
    };
  });
  return [...rows].sort((a, b) => {
    for (const k of keys) {
      const av = a[k.column];
      const bv = b[k.column];
      if (av == null && bv == null) continue;
      if (av == null) return k.nullsFirst ? -1 : 1;
      if (bv == null) return k.nullsFirst ? 1 : -1;
      const c =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv));
      if (c !== 0) return k.desc ? -c : c;
    }
    return 0;
  });
}

// ---- RPCs ------------------------------------------------------------------

function rpc(db: FakeDb, name: string, args: Row, note: (s: string) => void): unknown {
  switch (name) {
    case 'coach_thread_summaries': {
      const byClient = new Map<string, Row[]>();
      for (const m of db.rowsOf('messages')) {
        if (m.coach_id !== COACH_ID) continue;
        const list = byClient.get(m.client_id as string) ?? [];
        list.push(m);
        byClient.set(m.client_id as string, list);
      }
      return [...byClient].map(([clientId, list]) => {
        const sorted = sortRows(list, 'created_at.desc');
        return {
          client_id: clientId,
          last_body: sorted[0]?.body ?? null,
          last_at: sorted[0]?.created_at ?? null,
          unread: list.filter((m) => m.sender_id !== COACH_ID && m.read_at == null).length,
        };
      });
    }
    case 'group_thread_summaries': {
      const out: Row[] = [];
      for (const g of db.rowsOf('client_groups')) {
        const msgs = sortRows(
          db.rowsOf('group_messages').filter((m) => m.group_id === g.id),
          'created_at.desc'
        );
        const lastRead = (g.coach_last_read_at as string | null) ?? '';
        out.push({
          group_id: g.id,
          role: 'coach',
          last_body: msgs[0]?.body ?? null,
          last_at: msgs[0]?.created_at ?? null,
          unread: msgs.filter((m) => m.sender_id !== COACH_ID && String(m.created_at) > lastRead)
            .length,
        });
      }
      return out;
    }
    case 'current_legal_versions':
    case 'current_entitlement':
      return [];
    case 'set_group_members': {
      const groupId = (args._group_id ?? args.group_id) as string | undefined;
      const members = (args._client_ids ?? args.client_ids ?? args._member_ids) as unknown;
      if (groupId && Array.isArray(members)) {
        const rows = db.rowsOf('client_group_members');
        for (let i = rows.length - 1; i >= 0; i--)
          if (rows[i]?.group_id === groupId) rows.splice(i, 1);
        for (const id of members)
          rows.push({ group_id: groupId, client_id: id, last_read_at: null });
      } else {
        note(`set_group_members: unexpected args ${JSON.stringify(args).slice(0, 200)}`);
      }
      return null;
    }
    default:
      note(`UNKNOWN rpc ${name} ${JSON.stringify(args).slice(0, 200)}`);
      return [];
  }
}

// ---- HTTP plumbing ---------------------------------------------------------

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS',
  'access-control-expose-headers': 'Content-Range, Date, X-Supabase-Api-Version',
};

async function json(
  route: Route,
  status: number,
  body: unknown,
  extra: Record<string, string> = {}
) {
  await route.fulfill({
    status,
    headers: {
      ...CORS,
      'content-type': 'application/json; charset=utf-8',
      date: new Date().toUTCString(),
      ...extra,
    },
    body: body === undefined ? '' : JSON.stringify(body),
  });
}

async function empty(route: Route, status: number, extra: Record<string, string> = {}) {
  await route.fulfill({
    status,
    headers: { ...CORS, date: new Date().toUTCString(), ...extra },
    body: '',
  });
}

function bodyOf(request: Request): unknown {
  try {
    return request.postDataJSON();
  } catch {
    return null;
  }
}

const PHOTO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800"><rect width="600" height="800" fill="#9aa5ad"/><circle cx="300" cy="230" r="110" fill="#d8dde1"/><rect x="170" y="370" width="260" height="330" rx="60" fill="#d8dde1"/></svg>`;

export interface FakeSupabase {
  /** The live in-memory tables; a test may read what the app wrote. */
  tables: Tables;
  /** Every request the harness answered, one line each. */
  calls: string[];
  /** Calls the fixture could not answer from a known table or RPC. */
  unknown: string[];
  /** The project host being faked. */
  host: string;
  /** Storage uploads, as `<bucket>/<path>` (bytes are not kept). */
  uploads: string[];
}

export interface FakeCoachOptions {
  /** Appends one line per call; UNKNOWN lines mark what the fixture lacks. */
  logFile?: string;
  /** Prefix for every log line, e.g. the screen being walked. */
  label?: string;
  now?: number;
}

export interface FakeUserOptions extends FakeCoachOptions {
  persona: FakePersona;
  /** The tables this persona's screens read (built fresh per test). */
  tables: Tables;
  /**
   * Default true: a session is already stored when the page loads. false: no
   * session; the account is created during the test (POST /auth/v1/signup or a
   * password sign-in answers with this persona's session).
   */
  signedIn?: boolean;
  /** Default true: onboarding is marked done before the page loads. */
  onboardingDone?: boolean;
}

/**
 * Sign a coach in for every page of `context` and answer all Supabase traffic
 * from fixtures. Call before the first navigation.
 */
export async function installFakeCoach(
  context: BrowserContext,
  options: FakeCoachOptions = {}
): Promise<FakeSupabase> {
  const now = options.now ?? Date.now();
  return installFakeUser(context, {
    ...options,
    now,
    persona: COACH_PERSONA,
    tables: buildCoachFixtures(now),
  });
}

/**
 * Sign `persona` in (or prepare its sign-up) for every page of `context`, and
 * answer all Supabase traffic from `tables`. Call before the first navigation.
 */
export async function installFakeUser(
  context: BrowserContext,
  options: FakeUserOptions
): Promise<FakeSupabase> {
  const now = options.now ?? Date.now();
  const { persona } = options;
  const signedIn = options.signedIn ?? true;
  const projectUrl = supabaseUrlFromEnv();
  const ref = projectUrl.hostname.split('.')[0] ?? '';
  const storageKey = `sb-${ref}-auth-token`;
  const session = fakeSession(persona, now);
  const state: FakeSupabase = {
    tables: options.tables,
    calls: [],
    unknown: [],
    host: projectUrl.host,
    uploads: [],
  };
  const write = (line: string): void => {
    if (options.logFile) {
      fs.appendFileSync(options.logFile, `${options.label ? `[${options.label}] ` : ''}${line}\n`);
    }
  };
  const record = (line: string): void => {
    state.calls.push(line);
    write(line);
  };
  const note = (line: string): void => {
    const tagged =
      line.startsWith('UNKNOWN') || line.startsWith('UNRESOLVED') ? line : `NOTE ${line}`;
    if (tagged.startsWith('UNKNOWN') || tagged.startsWith('UNRESOLVED')) state.unknown.push(tagged);
    write(tagged);
  };
  const db = new FakeDb(state.tables, note);

  await context.addInitScript(
    ({ key, value, userId, role, consent, seedSession, onboardingDone }) => {
      // Runs on every navigation: a signed-out walk must keep the session the
      // sign-up stored, so only a signed-in walk writes one.
      if (seedSession) {
        localStorage.setItem(key, value);
        // Same account as last time: no account-switch wipe of local data.
        localStorage.setItem('sparkos_last_user_id', userId);
        localStorage.setItem('cached_role', role);
      }
      if (onboardingDone) localStorage.setItem('onboarding_completed', 'true');
      localStorage.setItem('guidance_welcome_seen_v1', 'true');
      localStorage.setItem('guidance_hint_workout_v1', 'true');
      localStorage.setItem('tracking_consent', consent);
      localStorage.removeItem('skip_auth');
    },
    {
      key: storageKey,
      value: JSON.stringify(session),
      userId: persona.id,
      role: persona.role,
      consent: CONSENT,
      seedSession: signedIn,
      onboardingDone: options.onboardingDone ?? true,
    }
  );

  // Realtime: mocked socket, never connected to the server.
  await context.routeWebSocket(
    (url) => url.host === projectUrl.host,
    (ws) => {
      record(`WS ${new URL(ws.url()).pathname}`);
      ws.onMessage(() => {
        /* silent: no join replies, no events */
      });
    }
  );

  // Every other request to the project host, including any path not listed below.
  await context.route(
    (url) => url.host === projectUrl.host,
    async (route, request) => {
      const url = new URL(request.url());
      const method = request.method();
      const p = url.pathname;
      const line = `${method} ${p}${url.search ? `?${decodeURIComponent(url.search.slice(1))}` : ''}`;
      record(line);
      if (method === 'OPTIONS') return empty(route, 204);
      try {
        if (p.startsWith('/rest/v1/')) return await handleRest(route, request, url, db, note);
        if (p.startsWith('/auth/v1/')) return await handleAuth(route, request, p, session, note);
        if (p.startsWith('/storage/v1/'))
          return await handleStorage(route, request, p, note, state.uploads);
        if (p.startsWith('/functions/v1/')) {
          // Not coach data: the shell asks whether Strava is linked on every load.
          if (p === '/functions/v1/strava') return await json(route, 200, { connected: false });
          if (p === '/functions/v1/coach-invite-accept') {
            const body = (bodyOf(request) ?? {}) as { code?: string };
            return await json(route, 200, acceptInvite(db, persona, String(body.code ?? '')));
          }
          // A sent message pings the other side's phone; nothing to deliver here.
          if (p === '/functions/v1/coach-push-send') return await json(route, 200, { sent: 0 });
          note(`UNKNOWN function ${p} ${JSON.stringify(bodyOf(request)).slice(0, 200)}`);
          return await json(route, 200, {});
        }
        note(`UNKNOWN path ${line}`);
        return await json(route, 404, { message: 'not faked' });
      } catch (err) {
        note(`UNKNOWN harness error on ${line}: ${String(err).slice(0, 200)}`);
        return json(route, 500, { message: 'fake harness error' });
      }
    }
  );

  return state;
}

/**
 * coach-invite-accept, as supabase/functions/coach-invite-accept answers it:
 * a pending, unexpired code links the caller to the inviting coach (active,
 * with consent) and marks the invite accepted.
 */
function acceptInvite(db: FakeDb, persona: FakePersona, rawCode: string): Row {
  const code = rawCode.trim().toUpperCase();
  if (persona.role === 'coach') return { ok: false, error: 'coaches_cannot_join' };
  const invite = db.rowsOf('coach_invites').find((r) => r.code === code);
  if (!invite || invite.status !== 'pending') return { ok: false, error: 'invalid' };
  if (Date.parse(String(invite.expires_at)) < Date.now()) return { ok: false, error: 'expired' };
  const links = db.rowsOf('coach_clients');
  const existing = links.find(
    (r) => r.coach_id === invite.coach_id && r.client_id === persona.id && r.status === 'active'
  );
  if (existing) return { ok: false, error: 'already' };
  const stamp = new Date().toISOString();
  links.push({
    id: crypto.randomUUID(),
    coach_id: invite.coach_id,
    client_id: persona.id,
    status: 'active',
    consent_at: stamp,
    scopes: { workouts: true, nutrition: true, body: true },
    tags: [],
    created_at: stamp,
    updated_at: stamp,
  });
  invite.status = 'accepted';
  invite.client_id = persona.id;
  return { ok: true, coachId: invite.coach_id };
}

async function handleAuth(
  route: Route,
  request: Request,
  p: string,
  session: Row,
  note: (s: string) => void
) {
  const method = request.method();
  if (p === '/auth/v1/user') return json(route, 200, session.user);
  if (p === '/auth/v1/token') return json(route, 200, session);
  // A project that confirms addresses automatically answers sign-up with a session.
  if (p === '/auth/v1/signup' && method === 'POST') return json(route, 200, session);
  if (p === '/auth/v1/logout') return empty(route, 204);
  if (p === '/auth/v1/settings') {
    return json(route, 200, {
      external: { email: true, google: true, apple: true },
      disable_signup: false,
    });
  }
  note(`UNKNOWN auth ${method} ${p}`);
  return json(route, 200, {});
}

async function handleStorage(
  route: Route,
  request: Request,
  p: string,
  note: (s: string) => void,
  uploads: string[]
) {
  // upload: POST (or PUT on upsert) /object/<bucket>/<path>
  const upload = /^\/storage\/v1\/object\/(?!sign\/|public\/|authenticated\/)([^/]+)\/(.+)$/.exec(
    p
  );
  if (upload && (request.method() === 'POST' || request.method() === 'PUT')) {
    const key = `${upload[1]}/${decodeURIComponent(upload[2] ?? '')}`;
    uploads.push(key);
    return json(route, 200, { Key: key, Id: crypto.randomUUID() });
  }
  // createSignedUrls: POST /object/sign/<bucket> {expiresIn, paths}
  const batch = /^\/storage\/v1\/object\/sign\/([^/]+)$/.exec(p);
  if (batch && request.method() === 'POST') {
    const body = (bodyOf(request) ?? {}) as { paths?: string[] };
    return json(
      route,
      200,
      (body.paths ?? []).map((itemPath) => ({
        path: itemPath,
        signedURL: `/object/sign/${batch[1]}/${itemPath}?token=e2e`,
        error: null,
      }))
    );
  }
  // createSignedUrl: POST /object/sign/<bucket>/<path>
  const single = /^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/.exec(p);
  if (single && request.method() === 'POST') {
    return json(route, 200, { signedURL: `/object/sign/${single[1]}/${single[2]}?token=e2e` });
  }
  // The image itself (signed, public or authenticated download).
  if (
    /^\/storage\/v1\/object\/(sign|public|authenticated)\//.test(p) &&
    request.method() === 'GET'
  ) {
    if (!decodeURIComponent(p).endsWith(CHECK_IN_PHOTO_PATH))
      note(`NOTE image for unknown path ${p}`);
    return route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'image/svg+xml' },
      body: PHOTO_SVG,
    });
  }
  note(`UNKNOWN storage ${request.method()} ${p}`);
  return json(route, 200, {});
}

async function handleRest(
  route: Route,
  request: Request,
  url: URL,
  db: FakeDb,
  note: (s: string) => void
) {
  const method = request.method();
  const headers = request.headers();
  const accept = headers.accept ?? '';
  const prefer = headers.prefer ?? '';
  const wantsObject = accept.includes('vnd.pgrst.object');
  const resource = url.pathname.slice('/rest/v1/'.length);

  if (resource.startsWith('rpc/')) {
    const name = resource.slice(4);
    const args =
      method === 'GET' ? Object.fromEntries(url.searchParams) : ((bodyOf(request) ?? {}) as Row);
    const result = rpc(db, name, args, note);
    return json(route, 200, result);
  }

  const table = resource;
  if (!db.has(table))
    note(`UNKNOWN table ${method} ${table}?${decodeURIComponent(url.search.slice(1))}`);
  const rows = db.rowsOf(table);
  const items = parseSelect(url.searchParams.get('select'));
  const predicates = filtersOf(url, note);
  const matches = (row: Row): boolean => predicates.every((p) => p(row));
  const representation = prefer.includes('return=representation');

  const respondRows = async (status: number, list: Row[], total?: number) => {
    const projected = list.map((r) => db.project(table, r, items));
    const extra: Record<string, string> = {};
    if (prefer.includes('count=') || total !== undefined) {
      const count = total ?? list.length;
      extra['content-range'] = list.length > 0 ? `0-${list.length - 1}/${count}` : `*/${count}`;
    }
    if (method === 'HEAD') return empty(route, 200, extra);
    if (wantsObject) {
      if (projected.length !== 1) {
        return json(route, 406, {
          code: 'PGRST116',
          details: `The result contains ${projected.length} rows`,
          hint: null,
          message: 'JSON object requested, multiple (or no) rows returned',
        });
      }
      return json(route, status, projected[0], extra);
    }
    return json(route, status, projected, extra);
  };

  if (method === 'GET' || method === 'HEAD') {
    const filtered = sortRows(rows.filter(matches), url.searchParams.get('order'));
    const offset = Number(url.searchParams.get('offset') ?? 0) || 0;
    const limitParam = url.searchParams.get('limit');
    const page = filtered.slice(offset, limitParam ? offset + Number(limitParam) : undefined);
    return respondRows(200, page, filtered.length);
  }

  if (method === 'POST') {
    const raw = bodyOf(request);
    const incoming = (Array.isArray(raw) ? raw : [raw]).filter(
      (r): r is Row => r !== null && typeof r === 'object'
    );
    const upsert = prefer.includes('resolution=');
    const ignoreDuplicates = prefer.includes('resolution=ignore-duplicates');
    const conflictCols = (url.searchParams.get('on_conflict') ?? 'id').split(',');
    const written: Row[] = [];
    const stamp = new Date().toISOString();
    for (const item of incoming) {
      const existing = upsert
        ? rows.find((r) => conflictCols.every((c) => item[c] !== undefined && r[c] === item[c]))
        : undefined;
      if (existing) {
        if (!ignoreDuplicates) Object.assign(existing, item, { updated_at: stamp });
        written.push(existing);
        continue;
      }
      const created: Row = {
        id: crypto.randomUUID(),
        created_at: stamp,
        updated_at: stamp,
        ...item,
      };
      rows.push(created);
      written.push(created);
    }
    return representation ? respondRows(201, written) : empty(route, 201);
  }

  if (method === 'PATCH') {
    const patch = (bodyOf(request) ?? {}) as Row;
    const hit = rows.filter(matches);
    for (const r of hit) Object.assign(r, patch);
    return representation ? respondRows(200, hit) : empty(route, 204);
  }

  if (method === 'DELETE') {
    const hit = rows.filter(matches);
    for (const r of hit) rows.splice(rows.indexOf(r), 1);
    return representation ? respondRows(200, hit) : empty(route, 204);
  }

  note(`UNKNOWN method ${method} ${table}`);
  return json(route, 405, { message: 'method not faked' });
}
