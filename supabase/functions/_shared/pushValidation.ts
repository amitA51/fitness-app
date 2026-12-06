// ============================================================================
// Shared Web Push SSRF & internal navigation path validators
// ----------------------------------------------------------------------------
// • isAllowedPushEndpoint(url): restricts outbound Web Push endpoints to HTTPS
//   URLs on explicit Web Push vendor domains, rejecting IP literals, private
//   hosts, userinfo credentials, and non-443 ports.
// • isSafeInternalPath(path): enforces relative in-app tap targets ('/...')
//   without protocol-relative hosts ('//'), control characters, backslashes,
//   or scheme-like prefixes.
// ============================================================================

const ALLOWED_EXACT_PUSH_HOSTS = new Set<string>([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
]);

const ALLOWED_PUSH_HOST_SUFFIXES = [
  '.googleapis.com',
  '.push.apple.com',
  '.notify.windows.com',
  '.push.services.mozilla.com',
] as const;

const VALID_DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4_OR_NUMERIC_HOST = /^\d+(?:\.\d+)*$/;

const isValidPublicHostname = (host: string): boolean => {
  if (!host || host.length > 253 || host.endsWith('.')) return false;
  if (host.startsWith('[') || host.includes(':')) return false;
  if (IPV4_OR_NUMERIC_HOST.test(host)) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }
  const labels = host.split('.');
  return labels.length >= 2 && labels.every((label) => VALID_DNS_LABEL.test(label));
};

/**
 * Verify that a stored push_subscriptions.endpoint targets a legitimate Web
 * Push vendor over HTTPS (port 443) and cannot be abused for SSRF.
 */
export function isAllowedPushEndpoint(url: unknown): url is string {
  if (typeof url !== 'string' || url.length === 0 || url.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port !== '' && parsed.port !== '443') return false;

  const host = parsed.hostname.toLowerCase();
  if (!isValidPublicHostname(host)) return false;

  if (ALLOWED_EXACT_PUSH_HOSTS.has(host)) return true;

  return ALLOWED_PUSH_HOST_SUFFIXES.some(
    (suffix) => host.endsWith(suffix) && host.length > suffix.length
  );
}

/**
 * Only safe relative in-app paths ('/...' but not '//host'), <= 300 chars,
 * no C0/DEL control characters or backslashes, and no scheme-like prefix.
 */
export function isSafeInternalPath(path: unknown): path is string {
  if (typeof path !== 'string') return false;
  if (!path.startsWith('/') || path.startsWith('//') || path.length > 300) return false;
  for (let i = 0; i < path.length; i++) {
    const code = path.charCodeAt(i);
    if (code <= 0x1f || code === 0x5c || code === 0x7f) return false;
  }
  return !/^\/\s*[a-zA-Z][a-zA-Z0-9+.-]*:/.test(path) && !/^\/\s*\w+:/.test(path);
}
