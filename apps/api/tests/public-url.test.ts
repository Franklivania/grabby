import { describe, expect, it } from 'bun:test';
import { isPublicIPv4, validatePublicUrl } from '../src/public-url';
describe('public URL policy', () => {
  it('blocks private, loopback, link-local and carrier NAT', () => {
    [
      '127.0.0.1',
      '10.0.0.1',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '::1',
    ].forEach((ip) => expect(isPublicIPv4(ip)).toBe(false));
    expect(isPublicIPv4('8.8.8.8')).toBe(true);
  });
  it('rejects non-http, local host and credentials before network access', async () => {
    for (const url of [
      'file:///etc/passwd',
      'http://localhost',
      'http://127.0.0.1',
      'https://user:pass@example.com',
      'http://example.com:8080',
    ])
      await expect(validatePublicUrl(url)).rejects.toThrow();
  });
});
