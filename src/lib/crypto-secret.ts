import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const LEGACY_PREFIX = "enc:v1:";
const BYTES_PREFIX = "encb:v1:";

export type EnvelopeKey = {
  keyId: string;
  bytes: Buffer;
};

function hashKey(material: string): Buffer {
  return createHash("sha256").update(material).digest();
}

function configuredMaterial(): string {
  return process.env.BANK_ENCRYPTION_KEY?.trim() ?? "";
}

function previousMaterial(): string {
  return process.env.BANK_ENCRYPTION_KEY_PREVIOUS?.trim() ?? "";
}

export function activeKeyId(): string {
  return (process.env.BANK_ENCRYPTION_KEY_ID?.trim() || "k1").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "k1";
}

/** KMS-ready envelope: wrap/unwrap data keys. Local AES uses BANK_ENCRYPTION_KEY as the KEK. */
export function currentEnvelopeKey(): EnvelopeKey {
  const configured = configuredMaterial();
  if (configured) return { keyId: activeKeyId(), bytes: hashKey(configured) };
  if (process.env.NODE_ENV === "production") {
    throw new Error("BANK_ENCRYPTION_KEY is required in production.");
  }
  return { keyId: "dev", bytes: hashKey("blossom-local-dev-bank-key") };
}

function keyForId(keyId: string): Buffer {
  const current = currentEnvelopeKey();
  if (keyId === current.keyId || keyId === "legacy" || keyId === "dev") {
    if (keyId === "dev" && current.keyId !== "dev") return hashKey("blossom-local-dev-bank-key");
    return current.bytes;
  }
  const previous = previousMaterial();
  if (previous) return hashKey(previous);
  return current.bytes;
}

function seal(plain: Buffer, prefix: string): string {
  const key = currentEnvelopeKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key.bytes, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${prefix}${key.keyId}:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

function open(stored: string, prefix: string): Buffer | null {
  if (!stored.startsWith(prefix) && !(prefix === LEGACY_PREFIX && stored.startsWith("enc:v1:"))) return null;
  const body = stored.startsWith(prefix) ? stored.slice(prefix.length) : stored.slice("enc:v1:".length);
  const parts = body.split(":");
  try {
    let keyId = "legacy";
    let ivPart: string;
    let tagPart: string;
    let dataPart: string;
    if (parts.length === 3) {
      [ivPart, tagPart, dataPart] = parts;
    } else if (parts.length === 4) {
      [keyId, ivPart, tagPart, dataPart] = parts;
    } else {
      return null;
    }
    const decipher = createDecipheriv("aes-256-gcm", keyForId(keyId), Buffer.from(ivPart, "base64url"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(dataPart, "base64url")), decipher.final()]);
  } catch {
    return null;
  }
}

export function encryptSecret(plain: string): string {
  const value = plain.trim();
  if (!value) return "";
  if (value.startsWith(LEGACY_PREFIX) || value.startsWith(BYTES_PREFIX)) return value;
  return seal(Buffer.from(value, "utf8"), LEGACY_PREFIX);
}

export function decryptSecret(stored: string): string {
  const value = stored ?? "";
  if (!value) return "";
  if (!value.startsWith(LEGACY_PREFIX)) return value;
  const opened = open(value, LEGACY_PREFIX);
  return opened ? opened.toString("utf8") : "";
}

export function encryptBytes(bytes: Buffer): string {
  if (!bytes.length) return "";
  return seal(bytes, BYTES_PREFIX);
}

export function decryptBytes(stored: string): Buffer {
  const value = stored ?? "";
  if (!value) return Buffer.alloc(0);
  if (value.startsWith(BYTES_PREFIX)) {
    return open(value, BYTES_PREFIX) ?? Buffer.alloc(0);
  }
  if (value.startsWith(LEGACY_PREFIX)) {
    const text = decryptSecret(value);
    return Buffer.from(text, "base64");
  }
  return Buffer.from(value, "base64");
}

export function encryptDocumentPayload(base64OrCipher: string): string {
  if (!base64OrCipher) return "";
  if (base64OrCipher.startsWith(BYTES_PREFIX) || base64OrCipher.startsWith(LEGACY_PREFIX)) return base64OrCipher;
  return encryptBytes(Buffer.from(base64OrCipher, "base64"));
}

export function decryptDocumentPayload(stored: string): string {
  if (!stored) return "";
  if (stored.startsWith(BYTES_PREFIX) || stored.startsWith(LEGACY_PREFIX)) {
    return decryptBytes(stored).toString("base64");
  }
  return stored;
}

export function maskAccount(value: string): string {
  const digits = decryptSecret(value).replace(/\D/g, "");
  if (digits.length < 4) return digits ? "••••" : "";
  return `••••${digits.slice(-4)}`;
}

export function last4(value: string): string {
  const digits = decryptSecret(value).replace(/\D/g, "");
  return digits.slice(-4);
}

export function isEncryptedSecret(value: string): boolean {
  return value.startsWith(LEGACY_PREFIX) || value.startsWith(BYTES_PREFIX);
}

export function reencryptSecret(stored: string): string {
  const plain = decryptSecret(stored);
  if (!plain) return stored;
  return encryptSecret(plain);
}
