// A small QR encoder for one job: the app's own download link, offline.
// Byte mode, version 4 (33x33), error correction M, mask 0, no external service.

const SIZE = 33;
const DATA_CODEWORDS = 64; // 2 blocks x 32
const EC_PER_BLOCK = 18;
const BLOCKS = 2;

const GF_EXP: number[] = new Array(512);
const GF_LOG: number[] = new Array(256);
(function initGf() {
    let x = 1;
    for (let i = 0; i < 255; i += 1) {
        GF_EXP[i] = x;
        GF_LOG[x] = i;
        x <<= 1;
        if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree: number): number[] {
    let poly = [1];
    for (let i = 0; i < degree; i += 1) {
        const next = new Array(poly.length + 1).fill(0);
        for (let j = 0; j < poly.length; j += 1) {
            next[j] ^= poly[j];
            next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
        }
        poly = next;
    }
    return poly;
}

function rsEncode(data: number[], ecCount: number): number[] {
    const gen = rsGenerator(ecCount);
    const res = new Array(ecCount).fill(0);
    for (let i = 0; i < data.length; i += 1) {
        const factor = data[i] ^ res[0];
        res.shift();
        res.push(0);
        for (let j = 0; j < ecCount; j += 1) res[j] ^= gfMul(gen[j + 1], factor);
    }
    return res;
}

function buildCodewords(text: string): number[] {
    const bytes = Array.from(new TextEncoder().encode(text));
    const bits: number[] = [];
    const push = (value: number, len: number) => {
        for (let i = len - 1; i >= 0; i -= 1) bits.push((value >> i) & 1);
    };
    push(0b0100, 4); // byte mode
    push(bytes.length, 8); // versions 1-9 use an 8-bit count
    bytes.forEach((b) => push(b, 8));
    const capacityBits = DATA_CODEWORDS * 8;
    const terminator = Math.min(4, capacityBits - bits.length);
    push(0, terminator);
    while (bits.length % 8 !== 0) bits.push(0);
    const words: number[] = [];
    for (let i = 0; i < bits.length; i += 8) {
        let byte = 0;
        for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
        words.push(byte);
    }
    const pad = [0xec, 0x11];
    let k = 0;
    while (words.length < DATA_CODEWORDS) {
        words.push(pad[k % 2]);
        k += 1;
    }
    return words;
}

function interleave(words: number[]): number[] {
    const dataBlocks: number[][] = [];
    const ecBlocks: number[][] = [];
    const per = DATA_CODEWORDS / BLOCKS;
    for (let b = 0; b < BLOCKS; b += 1) {
        const block = words.slice(b * per, (b + 1) * per);
        dataBlocks.push(block);
        ecBlocks.push(rsEncode(block, EC_PER_BLOCK));
    }
    const out: number[] = [];
    for (let i = 0; i < per; i += 1) for (let b = 0; b < BLOCKS; b += 1) out.push(dataBlocks[b][i]);
    for (let i = 0; i < EC_PER_BLOCK; i += 1) for (let b = 0; b < BLOCKS; b += 1) out.push(ecBlocks[b][i]);
    return out;
}

type Grid = { modules: boolean[][]; reserved: boolean[][] };

function newGrid(): Grid {
    return {
        modules: Array.from({ length: SIZE }, () => new Array(SIZE).fill(false)),
        reserved: Array.from({ length: SIZE }, () => new Array(SIZE).fill(false)),
    };
}

function setModule(g: Grid, x: number, y: number, dark: boolean, reserve = true) {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
    g.modules[y][x] = dark;
    if (reserve) g.reserved[y][x] = true;
}

function placeFinder(g: Grid, cx: number, cy: number) {
    for (let dy = -4; dy <= 4; dy += 1) {
        for (let dx = -4; dx <= 4; dx += 1) {
            const x = cx + dx;
            const y = cy + dy;
            if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
            const dist = Math.max(Math.abs(dx), Math.abs(dy));
            setModule(g, x, y, dist !== 2 && dist !== 4);
        }
    }
}

function placeAlignment(g: Grid, cx: number, cy: number) {
    for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
            const dist = Math.max(Math.abs(dx), Math.abs(dy));
            setModule(g, cx + dx, cy + dy, dist !== 1);
        }
    }
}

function placeTiming(g: Grid) {
    for (let i = 8; i < SIZE - 8; i += 1) {
        setModule(g, i, 6, i % 2 === 0);
        setModule(g, 6, i, i % 2 === 0);
    }
}

function placeFormat(g: Grid, mask: number) {
    // EC level M = 00, mask pattern, BCH(15,5) + 0x5412
    const data = (0b00 << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = (i: number) => ((bits >> i) & 1) === 1;

    for (let i = 0; i <= 5; i += 1) setModule(g, 8, i, bit(i));
    setModule(g, 8, 7, bit(6));
    setModule(g, 8, 8, bit(7));
    setModule(g, 7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) setModule(g, 14 - i, 8, bit(i));

    for (let i = 0; i < 8; i += 1) setModule(g, SIZE - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) setModule(g, 8, SIZE - 15 + i, bit(i));
    setModule(g, 8, SIZE - 8, true); // dark module
}

function maskBit(mask: number, x: number, y: number): boolean {
    switch (mask) {
        case 0: return (x + y) % 2 === 0;
        case 1: return y % 2 === 0;
        case 2: return x % 3 === 0;
        case 3: return (x + y) % 3 === 0;
        case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
        case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
        case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
        default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    }
}

/** Returns the QR as rows of booleans (true = dark), 33x33. */
export function qrMatrix(text: string, mask = 0): boolean[][] {
    const g = newGrid();
    placeFinder(g, 3, 3);
    placeFinder(g, SIZE - 4, 3);
    placeFinder(g, 3, SIZE - 4);
    placeAlignment(g, 26, 26);
    placeTiming(g);
    placeFormat(g, mask);

    const codewords = interleave(buildCodewords(text));
    const bits: number[] = [];
    codewords.forEach((w) => {
        for (let i = 7; i >= 0; i -= 1) bits.push((w >> i) & 1);
    });

    let index = 0;
    let upward = true;
    for (let right = SIZE - 1; right > 0; right -= 2) {
        if (right === 6) right -= 1; // skip the vertical timing column
        for (let step = 0; step < SIZE; step += 1) {
            const y = upward ? SIZE - 1 - step : step;
            for (let col = 0; col < 2; col += 1) {
                const x = right - col;
                if (g.reserved[y][x]) continue;
                const bit = index < bits.length ? bits[index] === 1 : false;
                index += 1;
                g.modules[y][x] = maskBit(mask, x, y) ? !bit : bit;
            }
        }
        upward = !upward;
    }
    return g.modules;
}
