// Disposable practice seeds for the mockup: random BIP-39 words to type, generated with
// a deliberately INVALID checksum so no wallet will accept them. For typing practice
// only; never for anything of value.
//
// Includes a small SHA-256 because crypto.subtle only exists in secure contexts, and
// the mockup is served over plain HTTP on the LAN.

(function (root) {
    'use strict';

    const K = new Uint32Array([
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ]);

    const rotr = (x, n) => (x >>> n) | (x << (32 - n));

    // SHA-256 of a Uint8Array, returned as a Uint8Array(32).
    function sha256(bytes) {
        const hash = new Uint32Array([
            0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
        ]);
        const total = ((bytes.length + 9 + 63) >> 6) << 6;
        const message = new Uint8Array(total);
        message.set(bytes);
        message[bytes.length] = 0x80;
        const view = new DataView(message.buffer);
        const bitLength = bytes.length * 8;
        view.setUint32(total - 8, Math.floor(bitLength / 0x100000000));
        view.setUint32(total - 4, bitLength >>> 0);

        const w = new Uint32Array(64);
        for (let offset = 0; offset < total; offset += 64) {
            for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
            for (let i = 16; i < 64; i++) {
                const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
                const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
                w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
            }
            let [a, b, c, d, e, f, g, h] = hash;
            for (let i = 0; i < 64; i++) {
                const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
                const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
                h = g; g = f; f = e; e = (d + t1) | 0;
                d = c; c = b; b = a; a = (t1 + t2) | 0;
            }
            hash[0] += a; hash[1] += b; hash[2] += c; hash[3] += d;
            hash[4] += e; hash[5] += f; hash[6] += g; hash[7] += h;
        }
        const out = new Uint8Array(32);
        const outView = new DataView(out.buffer);
        for (let i = 0; i < 8; i++) outView.setUint32(i * 4, hash[i]);
        return out;
    }

    // True when the words carry a valid BIP-39 checksum (the last ENT/32 bits equal the
    // first ENT/32 bits of SHA-256(entropy)).
    function checksumValid(words, wordlist) {
        const bits = words.map((word) => wordlist.indexOf(word).toString(2).padStart(11, '0')).join('');
        const checksumLength = bits.length / 33;
        const entropyLength = bits.length - checksumLength;
        const entropy = new Uint8Array(entropyLength / 8);
        for (let i = 0; i < entropy.length; i++) entropy[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
        const hashBits = Array.from(sha256(entropy), (byte) => byte.toString(2).padStart(8, '0')).join('');
        return hashBits.slice(0, checksumLength) === bits.slice(entropyLength);
    }

    // `count` uniformly random words (12 or 24) whose checksum is deliberately invalid.
    // randomUint16(n) must return n cryptographically random 16-bit values; 2048 divides
    // 65536, so masking to 11 bits stays uniform.
    function generate(count, wordlist, randomUint16) {
        for (;;) {
            const words = Array.from(randomUint16(count), (value) => wordlist[value & 2047]);
            if (!checksumValid(words, wordlist)) return words;
        }
    }

    const api = { sha256, checksumValid, generate };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.PracticeSeed = api;
})(typeof window !== 'undefined' ? window : this);
