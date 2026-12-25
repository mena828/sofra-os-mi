import crypto from "crypto";

export const ALLOWED_CLOUDINARY_FOLDERS = [
  "sofra/menus",
  "sofra/billing",
  "sofra/branding",
  "sofra/cms",
] as const;

export type CloudinaryFolder = (typeof ALLOWED_CLOUDINARY_FOLDERS)[number];

export const ALLOWED_IMAGE_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

export type CloudinaryUploadResult =
  | { ok: true; url: string; public_id: string }
  | { ok: false; fallbackRequired: true; reason: "cloudinary_unconfigured" }
  | { ok: false; fallbackRequired?: false; reason: string };

export type CloudinaryDeleteResult =
  | { ok: true; result: string }
  | { ok: false; fallbackRequired: true; reason: "cloudinary_unconfigured" }
  | { ok: false; fallbackRequired?: false; reason: string };

function getCloudinaryConfig() {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || "").trim();

  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }
  return { cloudName, apiKey, apiSecret };
}

export function isAllowedCloudinaryFolder(folder: string): folder is CloudinaryFolder {
  return (ALLOWED_CLOUDINARY_FOLDERS as readonly string[]).includes(folder);
}

export function isAllowedImageMime(mime: string): boolean {
  return (ALLOWED_IMAGE_MIMES as readonly string[]).includes(mime.toLowerCase());
}

function signParams(params: Record<string, string | number>, apiSecret: string): string {
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return crypto
    .createHash("sha1")
    .update(`${sorted}${apiSecret}`)
    .digest("hex");
}

function applyDeliveryTransform(secureUrl: string): string {
  const marker = "/image/upload/";
  const idx = secureUrl.indexOf(marker);
  if (idx === -1) return secureUrl;
  const prefix = secureUrl.slice(0, idx + marker.length);
  const rest = secureUrl.slice(idx + marker.length);
  return `${prefix}f_auto,q_auto,c_limit,w_1200/${rest}`;
}

/**
 * Extracts a Cloudinary public_id from a secure delivery URL (skipping transforms and version).
 */
export function extractCloudinaryPublicId(url?: string | null): string | null {
  const trimmed = (url || "").trim();
  if (!trimmed || !/^https:\/\/res\.cloudinary\.com\//i.test(trimmed)) return null;
  const marker = "/image/upload/";
  const idx = trimmed.indexOf(marker);
  if (idx === -1) return null;
  const afterUpload = trimmed.slice(idx + marker.length).split("?")[0];
  const segments = afterUpload.split("/").filter(Boolean);
  if (segments.length === 0) return null;
  // Skip delivery transform segment(s) (contain commas or known transform prefixes)
  let i = 0;
  while (
    i < segments.length &&
    (segments[i].includes(",") || /^(c|w|h|f|q|dpr|e)_/i.test(segments[i]))
  ) {
    i++;
  }
  // Skip optional version segment (v1234567890)
  if (i < segments.length && /^v\d+$/i.test(segments[i])) {
    i++;
  }
  if (i >= segments.length) return null;
  const joined = segments.slice(i).join("/");
  return joined.replace(/\.[a-z0-9]+$/i, "") || null;
}

export async function uploadImageToCloudinary(params: {
  buffer: Buffer;
  mimeType: string;
  folder: string;
  fileName?: string;
}): Promise<CloudinaryUploadResult> {
  const { buffer, mimeType, folder, fileName = "upload" } = params;

  if (!isAllowedCloudinaryFolder(folder)) {
    return { ok: false, reason: "invalid_folder" };
  }
  if (!isAllowedImageMime(mimeType)) {
    return { ok: false, reason: "invalid_mime_type" };
  }
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
    return { ok: false, reason: "file_too_large" };
  }

  const cfg = getCloudinaryConfig();
  if (!cfg) {
    return {
      ok: false,
      fallbackRequired: true,
      reason: "cloudinary_unconfigured",
    };
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signParams({ folder, timestamp }, cfg.apiSecret);

  const form = new FormData();
  const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
  form.append("file", blob, fileName);
  form.append("api_key", cfg.apiKey);
  form.append("timestamp", String(timestamp));
  form.append("folder", folder);
  form.append("signature", signature);

  try {
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/image/upload`,
      {
        method: "POST",
        body: form,
      }
    );

    const data = (await res.json().catch(() => null)) as
      | { secure_url?: string; public_id?: string; error?: { message?: string } }
      | null;

    if (!res.ok || !data?.secure_url || !data?.public_id) {
      return {
        ok: false,
        reason: data?.error?.message || `cloudinary_upload_failed_${res.status}`,
      };
    }

    return {
      ok: true,
      url: applyDeliveryTransform(data.secure_url),
      public_id: data.public_id,
    };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "cloudinary_network_error",
    };
  }
}

export async function deleteCloudinaryAsset(
  publicId: string
): Promise<CloudinaryDeleteResult> {
  const cleanId = publicId.trim();
  if (!cleanId) {
    return { ok: false, reason: "missing_public_id" };
  }

  const cfg = getCloudinaryConfig();
  if (!cfg) {
    return {
      ok: false,
      fallbackRequired: true,
      reason: "cloudinary_unconfigured",
    };
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signParams({ public_id: cleanId, timestamp }, cfg.apiSecret);

  const body = new URLSearchParams({
    public_id: cleanId,
    api_key: cfg.apiKey,
    timestamp: String(timestamp),
    signature,
  });

  try {
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/image/destroy`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      }
    );

    const data = (await res.json().catch(() => null)) as
      | { result?: string; error?: { message?: string } }
      | null;

    if (!res.ok || !data?.result) {
      return {
        ok: false,
        reason: data?.error?.message || `cloudinary_destroy_failed_${res.status}`,
      };
    }

    return { ok: true, result: data.result };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "cloudinary_network_error",
    };
  }
}
