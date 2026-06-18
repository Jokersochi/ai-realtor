/**
 * IP-диапазоны ЮKassa для webhook'ов.
 * Актуальный список: https://yookassa.ru/developers/using-api/webhooks#ip
 * Обновлять по мере изменений ЮKassa.
 */
const ALLOWED_CIDRS = [
  '185.71.76.0/27',
  '185.71.77.0/27',
  '77.75.153.0/25',
  '77.75.156.11/32',
  '77.75.156.35/32',
  '77.75.154.128/25',
  '2a02:5180::/32',
];

export function verifyYukassaIpAllowlist(ip: string): boolean {
  if (!ip) return false;
  if (process.env.NODE_ENV === 'development' && process.env.YUKASSA_SKIP_IP_CHECK === 'true') {
    return true;
  }
  return ALLOWED_CIDRS.some((cidr) => ipInCidr(ip, cidr));
}

function ipInCidr(ip: string, cidr: string): boolean {
  const parts = cidr.split('/');
  const range = parts[0];
  const bitsStr = parts[1];
  if (!range || !bitsStr) return false;
  const bits = parseInt(bitsStr, 10);
  if (ip.includes(':') || range.includes(':')) return false; // IPv6 — упрощённо пропускаем
  const ipNum = ipv4ToInt(ip);
  const rangeNum = ipv4ToInt(range);
  if (ipNum == null || rangeNum == null) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipNum & mask) === (rangeNum & mask);
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return ((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0;
}
