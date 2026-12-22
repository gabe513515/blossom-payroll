import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const PREFIX = "enc:v1:";

function keyBytes(): Buffer {
  const configured = process.env.BANK_ENCRYPTION_KEY?.trim() ?? "";
  if (configured) {
    const hashed = createHash("sha256").update(configured).digest();
    return hashed;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("BANK_ENCRYPTION_KEY is required in production.");
  }
  return createHash("sha256").update("blossom-local-dev-bank-key").digest();
}

export function encryptSecret(plain: string): string {
  const value = plain.trim();
  if (!value) return "";
  if (value.startsWith(PREFIX)) return value;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyBytes(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptSecret(stored: string): string {
  const value = stored ?? "";
  if (!value) return "";
  if (!value.startsWith(PREFIX)) return value;
  const parts = value.slice(PREFIX.length).split(":");
  if (parts.length !== 3) return "";
  try {
    const iv = Buffer.from(parts[0], "base64url");
    const tag = Buffer.from(parts[1], "base64url");
    const data = Buffer.from(parts[2], "base64url");
    const decipher = createDecipheriv("aes-256-gcm", keyBytes(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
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
  return value.startsWith(PREFIX);
}
