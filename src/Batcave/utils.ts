// SPDX-FileCopyrightText: 2026 The Inkdex maintainers
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { DOMAIN } from "./models";

const SAFE_ID = /^[A-Za-z0-9-]+$/;
const ENCODED_ID = /^(\d*)-?hx-([0-9a-f]+)$/i;

function cleanMangaId(mangaId: string): string {
  return mangaId
    .trim()
    .replace(/^https?:/i, "")
    .replace(/^\/\/[^/]+/, "")
    .replace(/[?#].*$/, "")
    .replace(/^\/+/, "")
    .replace(/\.html?$/i, "")
    .replace(/\/+$/, "")
    .trim();
}

function toMangaId(slug: string): string {
  if (SAFE_ID.test(slug)) return slug;

  const newsId = /^(\d+)-/.exec(slug)?.[1] ?? "";
  const rest = newsId ? slug.slice(newsId.length + 1) : slug;
  let hex = "";
  for (let i = 0; i < rest.length; i++) {
    hex += rest.charCodeAt(i).toString(16).padStart(4, "0");
  }
  return `${newsId}-hx-${hex}`;
}

function toSlug(mangaId: string): string {
  const id = cleanMangaId(mangaId);
  const match = ENCODED_ID.exec(id);
  if (!match) return id;

  const encoded = match[2] ?? "";
  let rest = "";
  for (let i = 0; i + 4 <= encoded.length; i += 4) {
    rest += String.fromCharCode(parseInt(encoded.slice(i, i + 4), 16));
  }
  const newsId = match[1];
  return newsId ? `${newsId}-${rest}` : rest;
}

export function parseMangaId(href: string | undefined): string | undefined {
  if (!href) return undefined;
  const slug = cleanMangaId(href);
  return slug.length > 0 ? toMangaId(slug) : undefined;
}

export function mangaUrl(mangaId: string): string {
  const path = toSlug(mangaId).split("/").map(encodeURIComponent).join("/");
  return `${DOMAIN}/${path}.html`;
}

export function parseNewsId(mangaId: string): string | undefined {
  return /^(\d+)/.exec(toSlug(mangaId))?.[1];
}

const SHA256_CONSTANTS = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

// Shared by both site PoW challenges: WebCrypto is not reliably available in
// the Paperback JS runtime.
function sha256Words(value: string): Uint32Array {
  const data = new Uint8Array(value.length);
  for (let i = 0; i < value.length; i++) {
    data[i] = value.charCodeAt(i) & 0xff;
  }

  const hash = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLength = data.length * 8;
  const paddedLength = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(data);
  padded[data.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(paddedLength - 4, bitLength >>> 0);

  const words = new Uint32Array(64);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i++) {
      words[i] = view.getUint32(offset + i * 4);
    }
    for (let i = 16; i < 64; i++) {
      const w15 = words[i - 15]!;
      const w2 = words[i - 2]!;
      const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
      const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
      words[i] = (words[i - 16]! + s0 + words[i - 7]! + s1) >>> 0;
    }

    let a = hash[0]!;
    let b = hash[1]!;
    let c = hash[2]!;
    let d = hash[3]!;
    let e = hash[4]!;
    let f = hash[5]!;
    let g = hash[6]!;
    let h = hash[7]!;

    for (let i = 0; i < 64; i++) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_CONSTANTS[i]! + words[i]!) >>> 0;
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = (hash[0]! + a) >>> 0;
    hash[1] = (hash[1]! + b) >>> 0;
    hash[2] = (hash[2]! + c) >>> 0;
    hash[3] = (hash[3]! + d) >>> 0;
    hash[4] = (hash[4]! + e) >>> 0;
    hash[5] = (hash[5]! + f) >>> 0;
    hash[6] = (hash[6]! + g) >>> 0;
    hash[7] = (hash[7]! + h) >>> 0;
  }

  return hash;
}

function sha256FirstWord(value: string): number {
  return sha256Words(value)[0]!;
}

function sha256Hex(value: string): string {
  let hex = "";
  for (const word of sha256Words(value)) {
    hex += word.toString(16).padStart(8, "0");
  }
  return hex;
}

// The reader's hydration challenge uses a SHA-256 proof of work: find n where
// the first `rv` bits of SHA-256(`${rk}|${rn}|${rp}|${n}`) are zero.
export function solveProofOfWork(rk: string, rp: string, rv: number): { rn: string; rs: string } {
  const bits = Math.max(8, Math.min(14, rv || 11));
  const mode = rp === "e" ? "e" : "r";
  let rn = "";
  while (rn.length < 16) {
    rn += Math.floor(Math.random() * 0x100000000)
      .toString(16)
      .padStart(8, "0");
  }
  rn = rn.slice(0, 16);

  const prefix = `${rk}|${rn}|${mode}|`;
  for (let n = 0; ; n++) {
    if (sha256FirstWord(`${prefix}${n}`) >>> (32 - bits) === 0) {
      return { rn: rn, rs: String(n) };
    }
  }
}

// The site's 404 bot-check page is a small JS proof-of-work (SHA-256 starts
// with "00") that posts to /_v. Solving it here avoids triggering Paperback's
// Cloudflare prompt for a challenge the website resolves without user input.
export function solveGuardChallenge(body: string): string {
  const token = body.match(/token:\s*"([^"]+)"/)?.[1];
  if (!token) throw new Error("No token found on the bot-check page");

  for (let nonce = 0; nonce < 1_000_000; nonce++) {
    const hash = sha256Hex(`${token}:${nonce}`);
    if (!hash.startsWith("00")) continue;

    const fields: [string, string][] = [
      ["token", token],
      ["mode", "modern"],
      ["workTime", "1"],
      ["iterations", String(nonce + 1)],
      ["hasCrypto", "1"],
      ["gms", "-1"],
      ["fi", "1"],
      ["rtc", "-1"],
      ["rtip", ""],
      ["pow_nonce", String(nonce)],
      ["pow_hash", hash],
      ["webdriver", "0"],
      ["touch", "0"],
      ["screen_w", "768"],
      ["screen_h", "1024"],
      ["screen_cd", "24"],
    ];
    return fields.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&");
  }

  throw new Error("Could not solve the bot-check challenge");
}
