"use client";

export interface ImageCompressOptions {
  maxDimension?: number;
  quality?: number;
}

const DEFAULT_MAX_DIMENSION = 1200;
const DEFAULT_QUALITY = 0.8;

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Failed to decode image"));
    };
    img.src = objectUrl;
  });
}

function renderResizedCanvas(
  img: HTMLImageElement,
  maxDimension: number
): HTMLCanvasElement {
  const srcWidth = img.naturalWidth || img.width || maxDimension;
  const srcHeight = img.naturalHeight || img.height || maxDimension;
  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));

  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  return canvas;
}

/**
 * Client-side compressor: resizes to max 1200px width/height and encodes as WebP quality ~0.8
 * (with JPEG fallback if WebP encoding is unavailable).
 */
export async function compressImageToDataUrl(
  file: File,
  options: ImageCompressOptions = {}
): Promise<string> {
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options.quality ?? DEFAULT_QUALITY;
  const img = await loadImageFromFile(file);
  const canvas = renderResizedCanvas(img, maxDimension);
  const webp = canvas.toDataURL("image/webp", quality);
  if (webp.startsWith("data:image/webp")) {
    return webp;
  }
  return canvas.toDataURL("image/jpeg", quality);
}

export async function compressImageToBlob(
  file: File,
  options: ImageCompressOptions = {}
): Promise<{ blob: Blob; mimeType: "image/webp" | "image/jpeg" }> {
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options.quality ?? DEFAULT_QUALITY;
  const img = await loadImageFromFile(file);
  const canvas = renderResizedCanvas(img, maxDimension);

  const encode = (mime: "image/webp" | "image/jpeg") =>
    new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    });

  const webpBlob = await encode("image/webp");
  if (webpBlob && webpBlob.type === "image/webp") {
    return { blob: webpBlob, mimeType: "image/webp" };
  }
  const jpegBlob = await encode("image/jpeg");
  if (jpegBlob) {
    return { blob: jpegBlob, mimeType: "image/jpeg" };
  }
  throw new Error("Failed to encode compressed image");
}

export interface CloudUploadOutcome {
  ok: boolean;
  url: string;
  publicId?: string;
  warning?: string;
  isLocalFallback?: boolean;
}

/**
 * Compresses an image client-side (WebP ~0.8, max 1200px, JPEG fallback) and uploads to /api/upload-image.
 * Surfaces a clear non-secret warning if Cloudinary is unconfigured or fails instead of silently pretending it succeeded.
 */
export async function uploadCompressedImage(
  file: File,
  folder: "sofra/menus" | "sofra/billing" | "sofra/branding" | "sofra/cms",
  options: ImageCompressOptions = {}
): Promise<CloudUploadOutcome> {
  const { blob, mimeType } = await compressImageToBlob(file, options);
  const ext = mimeType === "image/webp" ? "webp" : "jpg";
  const form = new FormData();
  form.append("file", new File([blob], `upload.${ext}`, { type: mimeType }));
  form.append("folder", folder);

  try {
    const res = await fetch("/api/upload-image", {
      method: "POST",
      body: form,
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      url?: string;
      public_id?: string;
      fallbackRequired?: boolean;
      warning?: string;
      reason?: string;
    } | null;

    if (res.ok && data?.ok && data.url) {
      return {
        ok: true,
        url: data.url,
        publicId: data.public_id,
        isLocalFallback: false,
      };
    }

    const fallbackUrl = await compressImageToDataUrl(file, {
      maxDimension: Math.min(options.maxDimension ?? 900, 900),
      quality: 0.72,
    });
    return {
      ok: false,
      url: fallbackUrl,
      isLocalFallback: true,
      warning:
        data?.warning ||
        (data?.fallbackRequired
          ? "تم حفظ الصورة مضغوطة محلياً لأن Cloudinary غير مهيأ حالياً."
          : `تعذر الرفع إلى Cloudinary (${data?.reason || "upload_failed"}) — تم استخدام نسخة مضغوطة محلياً.`),
    };
  } catch {
    const fallbackUrl = await compressImageToDataUrl(file, {
      maxDimension: Math.min(options.maxDimension ?? 900, 900),
      quality: 0.72,
    });
    return {
      ok: false,
      url: fallbackUrl,
      isLocalFallback: true,
      warning: "تعذر الاتصال بخدمة الرفع السحابي — تم استخدام نسخة مضغوطة محلياً.",
    };
  }
}
