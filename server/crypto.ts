import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "./db";

let cachedKey: Promise<CryptoKey> | null = null;

async function loadSecret(): Promise<Uint8Array> {
  const env = process.env.KEY_ENCRYPTION_SECRET;
  if (env && env.length >= 16) {
    return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env)));
  }
  const file = join(DATA_DIR, ".key_secret");
  if (!existsSync(file)) {
    mkdirSync(DATA_DIR, { recursive: true });
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    writeFileSync(file, Buffer.from(bytes).toString("hex"), { mode: 0o600 });
  }
  const hex = readFileSync(file, "utf8").trim();
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(hex)));
}

function getKey(): Promise<CryptoKey> {
  if (!cachedKey) {
    cachedKey = loadSecret().then((raw) =>
      crypto.subtle.importKey("raw", raw as unknown as BufferSource, { name: "AES-GCM" }, false, ["encrypt", "decrypt"])
    );
  }
  return cachedKey;
}

const b64 = (buf: ArrayBuffer | Uint8Array) => Buffer.from(buf as ArrayBuffer).toString("base64");
const fromB64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));

export async function encryptSecret(plain: string): Promise<{ ciphertext: string; iv: string }> {
  const key = await getKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as unknown as BufferSource }, key, new TextEncoder().encode(plain));
  return { ciphertext: b64(enc), iv: b64(iv) };
}

export async function decryptSecret(ciphertext: string, iv: string): Promise<string> {
  const key = await getKey();
  const dec = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(iv) as unknown as BufferSource }, key, fromB64(ciphertext) as unknown as BufferSource);
  return new TextDecoder().decode(dec);
}
