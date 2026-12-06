// ============================================================================
// Shared HTTP primitives for Edge Functions (pure Web Platform APIs)
// ----------------------------------------------------------------------------
// • readBoundedText / readBoundedJson: stream the request body via
//   req.body.getReader() and abort with 413 as soon as `maxBytes` is exceeded,
//   preventing Transfer-Encoding: chunked OOM bypasses.
// • fetchWithTimeout: wraps fetch with AbortSignal.timeout(timeoutMs) so no
//   upstream provider hang can pin an Edge Function isolate indefinitely.
// • getTrustedClientIp: prefers proxy-set cf-connecting-ip / x-real-ip over
//   x-forwarded-for (and falls back to the rightmost XFF hop rather than the
//   client-spoofable leftmost hop).
// ============================================================================

export type BoundedTextResult =
  | { ok: true; text: string; bytes: number }
  | { ok: false; status: 413 | 400; error: 'payload_too_large' | 'invalid_body' };

export type BoundedJsonResult<T = unknown> =
  | { ok: true; data: T; bytes: number }
  | { ok: false; status: 413 | 400; error: 'payload_too_large' | 'invalid_json' | 'invalid_body' };

/**
 * Stream the request body as UTF-8 text while enforcing a hard byte cap.
 * Rejects immediately with status 413 once `maxBytes` is exceeded — even when
 * Content-Length is omitted, malformed, or spoofed with chunked encoding.
 */
export async function readBoundedText(req: Request, maxBytes: number): Promise<BoundedTextResult> {
  const contentLengthRaw = req.headers.get('content-length');
  if (contentLengthRaw !== null) {
    const declared = Number(contentLengthRaw);
    if (Number.isFinite(declared) && declared > maxBytes) {
      try {
        await req.body?.cancel();
      } catch {
        // Ignore cancellation errors on already-closed streams.
      }
      return { ok: false, status: 413, error: 'payload_too_large' };
    }
  }

  if (!req.body) {
    return { ok: true, text: '', bytes: 0 };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Ignore cancellation errors.
        }
        return { ok: false, status: 413, error: 'payload_too_large' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: 'invalid_body' };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Already released or cancelled.
    }
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const text = new TextDecoder().decode(combined);
  return { ok: true, text, bytes: totalBytes };
}

/**
 * Stream and parse a JSON request body under a strict byte budget.
 */
export async function readBoundedJson<T = unknown>(
  req: Request,
  maxBytes: number
): Promise<BoundedJsonResult<T>> {
  const raw = await readBoundedText(req, maxBytes);
  if (!raw.ok) return raw;

  try {
    const data = JSON.parse(raw.text) as T;
    return { ok: true, data, bytes: raw.bytes };
  } catch {
    return { ok: false, status: 400, error: 'invalid_json' };
  }
}

/**
 * `fetch` bounded by `AbortSignal.timeout(timeoutMs)`. Combines with any
 * caller-supplied signal when `AbortSignal.any` is available.
 */
export function fetchWithTimeout(
  url: string | URL,
  init: RequestInit = {},
  timeoutMs = 10_000
): Promise<Response> {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal =
    init.signal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([init.signal, timeoutSignal])
      : (init.signal ?? timeoutSignal);
  return fetch(url, { ...init, signal });
}

const sanitizeIp = (raw: string | null): string | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;
  if (!/^[0-9a-fA-F.:]+$/.test(trimmed)) return null;
  return trimmed;
};

/**
 * Extract the best available trusted client IP for rate-limit keys.
 * Prefers proxy-injected single-value headers (`cf-connecting-ip`, `x-real-ip`)
 * and falls back to the rightmost `x-forwarded-for` hop rather than the
 * client-spoofable leftmost value.
 */
export function getTrustedClientIp(req: Request): string {
  const cfIp = sanitizeIp(req.headers.get('cf-connecting-ip'));
  if (cfIp) return cfIp;

  const realIp = sanitizeIp(req.headers.get('x-real-ip'));
  if (realIp) return realIp;

  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const hops = xff
      .split(',')
      .map((part) => sanitizeIp(part))
      .filter((ip): ip is string => ip !== null);
    const rightmost = hops[hops.length - 1];
    if (rightmost) return rightmost;
  }

  return 'unknown';
}
