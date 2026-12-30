import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../src/sha256';

describe('sha256Hex', () => {
    it('matches the known vectors', () => {
        expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
        expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
        expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
            '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
        );
        expect(sha256Hex('a'.repeat(1000000))).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
    });

    it('matches node:crypto on strings around the block boundaries and non-ASCII text', () => {
        const samples = ['a'.repeat(55), 'a'.repeat(56), 'a'.repeat(63), 'a'.repeat(64), 'a'.repeat(65), 'ăîșțâ 日本語 \u{1F600} café', '\u0000\u0001', '\ud800'];
        for (let n = 0; n < 200; n += 7) {
            samples.push('x'.repeat(n));
        }
        for (const s of samples) {
            expect(sha256Hex(s)).toBe(createHash('sha256').update(s, 'utf8').digest('hex'));
        }
    });

    it('hashes bytes', () => {
        expect(sha256Hex([0x61, 0x62, 0x63])).toBe(sha256Hex('abc'));
        expect(sha256Hex(new Uint8Array([0xff, 0x00]))).toBe(createHash('sha256').update(Buffer.from([0xff, 0])).digest('hex'));
    });
});
