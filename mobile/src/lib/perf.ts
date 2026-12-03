/**
 * Performance logs (`[perf]`) for development and demo builds: one line per API
 * call, and one line for the first content of the launch. They never log a query
 * string, and a release build logs nothing (see `README.md`, « Performance logs »).
 */
import { config } from '@/lib/config';

const PREFIX = '[perf]';

/** Milliseconds since this module was first imported (`_layout.tsx` imports it first). */
const now = () => performance.now();
const launchStartedAt = now();
let launchMarked = false;

/** Timing the API sent in its `Server-Timing` header (`app;dur=…, db;dur=…;desc="2 queries"`). */
export interface ServerTiming {
  appMs?: number;
  dbMs?: number;
  queries?: number;
}

export interface RequestTiming {
  method: string;
  /** Full URL or path: only the path is logged. */
  url: string;
  /** HTTP status, or `ERR` when the call failed (network, timeout, cancellation). */
  status: number | 'ERR';
  durationMs: number;
  /** Raw `Server-Timing` header of the response, if any. */
  serverTiming?: string | null;
}

/**
 * On in development builds (`__DEV__`) and in demo builds (`EXPO_PUBLIC_DEMO_MODE`),
 * which run as a release build on the developer's phone. Off otherwise.
 */
export function isPerfLoggingEnabled(): boolean {
  return __DEV__ || config.demo;
}

/** A duration in milliseconds, as the server writes it (`41.2`, `22`). */
const DURATION = /^\d+(\.\d+)?$/;

/**
 * Reads a `Server-Timing` header. Tolerant: a missing header, an unknown metric,
 * a duration that is not a number or a `desc` without a count only leave the
 * matching value out.
 */
export function parseServerTiming(header: string | null | undefined): ServerTiming {
  const timing: ServerTiming = {};
  if (!header) return timing;

  for (const metric of header.split(',')) {
    const [nameRaw = '', ...params] = metric.split(';');
    const name = nameRaw.trim().toLowerCase();
    let durationMs: number | undefined;
    let desc: string | undefined;
    for (const param of params) {
      const eq = param.indexOf('=');
      if (eq < 0) continue;
      const key = param.slice(0, eq).trim().toLowerCase();
      const value = param
        .slice(eq + 1)
        .trim()
        .replace(/^"(.*)"$/, '$1');
      if (key === 'dur' && DURATION.test(value)) durationMs = Number(value);
      if (key === 'desc') desc = value;
    }

    if (name === 'app' && durationMs !== undefined) timing.appMs = durationMs;
    if (name === 'db') {
      if (durationMs !== undefined) timing.dbMs = durationMs;
      const count = desc?.match(/\d+/);
      if (count) timing.queries = Number(count[0]);
    }
  }
  return timing;
}

/** The path of a URL: no origin, no query string, no hash (`/api/v1/walks`). */
export function pathOf(url: string): string {
  const withoutOrigin = url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '');
  const path = withoutOrigin.split(/[?#]/, 1)[0] ?? '';
  return path || '/';
}

/**
 * Logs one line for an API call, for example
 * `[perf] GET /api/v1/walks 200 412ms app=41.2ms db=22.8ms queries=2`.
 * Nothing when logging is disabled.
 */
export function logRequestTiming({
  method,
  url,
  status,
  durationMs,
  serverTiming,
}: RequestTiming): void {
  if (!isPerfLoggingEnabled()) return;

  const parts = [PREFIX, method.toUpperCase(), pathOf(url), String(status)];
  parts.push(`${Math.round(durationMs)}ms`);
  if (serverTiming != null) {
    const timing = parseServerTiming(serverTiming);
    if (timing.appMs !== undefined) parts.push(`app=${timing.appMs}ms`);
    if (timing.dbMs !== undefined) parts.push(`db=${timing.dbMs}ms`);
    if (timing.queries !== undefined) parts.push(`queries=${timing.queries}`);
  }
  console.log(parts.join(' '));
}

export type LaunchMarkName = 'first-content';

/**
 * Logs how long the launch took to reach a named point, once per app run:
 * `[perf] launch first-content 1234ms`. Later calls are ignored.
 */
export function markLaunch(name: LaunchMarkName): void {
  if (launchMarked || !isPerfLoggingEnabled()) return;
  launchMarked = true;
  console.log(`${PREFIX} launch ${name} ${Math.round(now() - launchStartedAt)}ms`);
}
