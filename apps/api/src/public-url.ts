import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export const isPublicIPv4 = (address: string): boolean => {
  if (isIP(address) !== 4) return false;
  const [a = 0, b = 0, c = 0] = address.split('.').map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && [0, 168].includes(b)) ||
    (a === 198 && [18, 19].includes(b)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
};

// Defense in depth only. Production additionally requires a network-layer
// egress policy that rejects non-public destinations and DNS rebinding.
export async function validatePublicUrl(input: string): Promise<URL> {
  const url = new URL(input);
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port && !['80', '443'].includes(url.port)) ||
    url.href.length > 2048
  ) {
    throw new Error('Only public HTTP(S) websites without credentials are supported.');
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (
    host === 'localhost' ||
    !host.includes('.') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Private network destinations are not supported.');
  }
  if (isIP(host)) {
    if (!isPublicIPv4(host)) throw new Error('Private network destinations are not supported.');
    return url;
  }
  const addresses = await lookup(host, { all: true });
  if (!addresses.length || addresses.some((entry) => !isPublicIPv4(entry.address))) {
    throw new Error('The website does not resolve exclusively to supported public IPv4 addresses.');
  }
  return url;
}
