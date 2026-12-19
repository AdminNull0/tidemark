import { StrKey } from '@stellar/stellar-sdk';

export const ALLOWED_OUTBOUND_HOSTS = new Set<string>([
  'soroban-testnet.stellar.org',
  'horizon-testnet.stellar.org',
  'friendbot.stellar.org',
  'null-ai-gateway.admin-null0.workers.dev',
]);

export function assertAllowedOutboundUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Outbound URL must use HTTPS');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    throw new Error('Blocked private or metadata IP target');
  }
  if (!ALLOWED_OUTBOUND_HOSTS.has(host)) {
    throw new Error(`Outbound host not allowlisted: ${host}`);
  }
  return parsed;
}

export function assertValidStellarPublicKey(address: unknown): string {
  if (typeof address !== 'string' || !StrKey.isValidEd25519PublicKey(address)) {
    throw new Error('Invalid Stellar G... public key');
  }
  return address;
}

export function assertPositiveAmount(value: unknown, maxAmount = 1_000_000): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0 || num > maxAmount) {
    throw new Error(`Amount must be between 0 and ${maxAmount}`);
  }
  return num;
}

export function securityHeaders(): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://soroban-testnet.stellar.org https://horizon-testnet.stellar.org https://friendbot.stellar.org; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  };
}

export function buildCorsHeaders(origin: string | null, requestUrl: string): Record<string, string> {
  const selfOrigin = new URL(requestUrl).origin;
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
  if (
    origin &&
    (origin === selfOrigin ||
      /^https:\/\/tidemark\.[a-z0-9-]+\.workers\.dev$/i.test(origin) ||
      /^https:\/\/tidemark\.null0\.dpdns\.org$/i.test(origin) ||
      /^http:\/\/(localhost|127\.0\.0\.1):(5178|8787|4173)$/i.test(origin))
  ) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}
