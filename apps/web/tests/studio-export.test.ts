import { describe, expect, it } from 'bun:test';
import { textEntry, zipEntries } from '../src/studio-export';
describe('ZIP encoder', () => {
  it('writes local and end-of-central-directory signatures', () => {
    const zip = zipEntries([textEntry('content.md', 'Hello')]);
    const reader = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(reader.getUint32(0, true)).toBe(0x04034b50);
    expect(reader.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(reader.getUint16(zip.length - 12, true)).toBe(1);
  });
});
