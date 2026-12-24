import { createHash, createHmac } from "node:crypto";

export type StoredObject = {
  kind: "s3" | "postgres";
  key: string;
  contentBase64: string;
};

function s3Configured(): boolean {
  return Boolean(
    process.env.S3_BUCKET?.trim() &&
      process.env.S3_ACCESS_KEY_ID?.trim() &&
      process.env.S3_SECRET_ACCESS_KEY?.trim() &&
      (process.env.S3_ENDPOINT?.trim() || process.env.S3_REGION?.trim()),
  );
}

export function documentStorageKind(): "s3" | "postgres" {
  return s3Configured() ? "s3" : "postgres";
}

export async function storeDocumentBytes(companyId: number, filename: string, bytes: Buffer): Promise<StoredObject> {
  const key = `companies/${companyId}/documents/${Date.now()}-${safeName(filename)}`;
  if (!s3Configured()) {
    return { kind: "postgres", key, contentBase64: bytes.toString("base64") };
  }
  await putS3(key, bytes);
  return { kind: "s3", key, contentBase64: "" };
}

export async function loadDocumentBytes(kind: string, key: string, contentBase64: string): Promise<Buffer> {
  if (kind === "s3") return getS3(key);
  return Buffer.from(contentBase64, "base64");
}

function safeName(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "file";
}

async function putS3(key: string, bytes: Buffer): Promise<void> {
  const { url, headers } = signedS3("PUT", key, bytes);
  const response = await fetch(url, { method: "PUT", headers, body: new Uint8Array(bytes) });
  if (!response.ok) throw new Error("Could not store the uploaded file.");
}

async function getS3(key: string): Promise<Buffer> {
  const { url, headers } = signedS3("GET", key);
  const response = await fetch(url, { method: "GET", headers });
  if (!response.ok) throw new Error("Could not read the stored file.");
  return Buffer.from(await response.arrayBuffer());
}

function signedS3(method: "GET" | "PUT", key: string, body?: Buffer): { url: string; headers: Record<string, string> } {
  const bucket = process.env.S3_BUCKET!.trim();
  const region = process.env.S3_REGION?.trim() || "auto";
  const endpoint = (process.env.S3_ENDPOINT?.trim() || `https://s3.${region}.amazonaws.com`).replace(/\/+$/, "");
  const accessKey = process.env.S3_ACCESS_KEY_ID!.trim();
  const secret = process.env.S3_SECRET_ACCESS_KEY!.trim();
  const host = new URL(endpoint).host;
  const url = `${endpoint}/${bucket}/${key}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = createHash("sha256").update(body ?? "").digest("hex");
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [method, `/${bucket}/${key}`, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, createHash("sha256").update(canonicalRequest).digest("hex")].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secret}`, dateStamp), region), "s3"), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  return {
    url,
    headers: {
      host,
      "x-amz-date": amzDate,
      "x-amz-content-sha256": payloadHash,
      authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

function hmac(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;

export function detectDocumentType(bytes: Buffer, declared: string): { mime: string; ext: string } | null {
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return { mime: "application/pdf", ext: "pdf" };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { mime: "image/png", ext: "png" };
  }
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b && (declared.includes("word") || declared.includes("docx") || declared === "application/vnd.openxmlformats-officedocument.wordprocessingml.document")) {
    return { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: "docx" };
  }
  return null;
}

const UPLOAD_EXTENSIONS: Record<string, string> = {
  pdf: "pdf",
  docx: "docx",
  png: "png",
  jpg: "jpg",
  jpeg: "jpg",
};

/**
 * Validates an uploaded document by file extension and by magic bytes.
 * Returns the detected type only when the extension and contents agree.
 */
export function checkUploadedDocument(bytes: Buffer, filename: string, declaredType = ""): { mime: string; ext: string } | null {
  const ext = (filename.split(".").pop() ?? "").toLowerCase();
  const expected = filename.includes(".") ? UPLOAD_EXTENSIONS[ext] : undefined;
  if (!expected) return null;
  const detected = detectDocumentType(bytes, `${declaredType} ${filename}`);
  if (!detected || detected.ext !== expected) return null;
  if (detected.ext === "docx") {
    // A DOCX is a zip archive that contains the Word document part.
    const text = bytes.toString("latin1");
    if (!text.includes("[Content_Types].xml") || !text.includes("word/")) return null;
  }
  return detected;
}
