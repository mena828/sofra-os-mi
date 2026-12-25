import { NextResponse } from "next/server";
import {
  isAllowedCloudinaryFolder,
  isAllowedImageMime,
  MAX_IMAGE_BYTES,
  uploadImageToCloudinary,
} from "@/lib/cloudinary";
import { getRequestAuthContext } from "@/lib/adminAuth";
import { enforceServerPlanLimit } from "@/lib/planLimits";

// In-memory rate limit for unauthenticated pre-session billing proof uploads (per IP)
const proofUploadHits = new Map<string, { count: number; resetAt: number }>();
const PROOF_RATE_WINDOW_MS = 15 * 60 * 1000;
const PROOF_RATE_MAX = 12;

function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function isProofUploadRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = proofUploadHits.get(ip);
  if (!entry || now > entry.resetAt) {
    proofUploadHits.set(ip, { count: 1, resetAt: now + PROOF_RATE_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > PROOF_RATE_MAX;
}

export async function POST(req: Request) {
  try {
    const cookieHeader = req.headers.get("cookie");
    const { isAdmin, sessionSlug } = await getRequestAuthContext(cookieHeader);

    const contentType = req.headers.get("content-type") || "";
    let folder = "";
    let mimeType = "";
    let fileName = "image";
    let buffer: Buffer | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const fileEntry = formData.get("file");
      const folderEntry = formData.get("folder");

      folder = typeof folderEntry === "string" ? folderEntry.trim() : "";

      if (!(fileEntry instanceof File)) {
        return NextResponse.json(
          { ok: false, reason: "missing_file" },
          { status: 400 }
        );
      }

      mimeType = fileEntry.type || "";
      fileName = fileEntry.name || "image";
      if (fileEntry.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { ok: false, reason: "file_too_large" },
          { status: 413 }
        );
      }

      const arrayBuf = await fileEntry.arrayBuffer();
      buffer = Buffer.from(arrayBuf);
    } else if (contentType.includes("application/json")) {
      const body = (await req.json().catch(() => null)) as
        | { dataUrl?: string; folder?: string; fileName?: string }
        | null;

      folder = (body?.folder || "").trim();
      fileName = body?.fileName || "image";
      const dataUrl = body?.dataUrl || "";
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        return NextResponse.json(
          { ok: false, reason: "invalid_data_url" },
          { status: 400 }
        );
      }
      mimeType = match[1];
      buffer = Buffer.from(match[2], "base64");
    } else {
      return NextResponse.json(
        { ok: false, reason: "unsupported_content_type" },
        { status: 415 }
      );
    }

    if (!isAllowedCloudinaryFolder(folder)) {
      return NextResponse.json(
        { ok: false, reason: "invalid_folder" },
        { status: 400 }
      );
    }

    // Auth & tenant-scope check:
    // - Authenticated restaurant owner (`sofra_session`) or Super Admin (`sofra_admin_session`) can upload to allowed folders.
    // - `sofra/cms` is strictly Super Admin only.
    // - Unauthenticated callers are ONLY allowed to upload pre-session signup billing proofs (`sofra/billing`) under strict IP rate limiting.
    if (folder === "sofra/cms" && !isAdmin) {
      return NextResponse.json(
        { ok: false, reason: "forbidden", error: "غير مصرح برفع صور الواجهة الرئيسية" },
        { status: sessionSlug ? 403 : 401 }
      );
    }

    if (!isAdmin && !sessionSlug) {
      if (folder !== "sofra/billing") {
        return NextResponse.json(
          { ok: false, reason: "unauthorized", error: "يجب تسجيل الدخول أولاً" },
          { status: 401 }
        );
      }
      if (isProofUploadRateLimited(getClientIp(req))) {
        return NextResponse.json(
          { ok: false, reason: "rate_limited", error: "تم تجاوز الحد المسموح لرفع إثباتات الدفع، حاول لاحقاً" },
          { status: 429 }
        );
      }
    }

    if (!isAdmin && sessionSlug && folder !== "sofra/billing") {
      const limitCheck = await enforceServerPlanLimit({
        slug: sessionSlug,
        quotaType: "aiImages",
      });
      if (!limitCheck.allowed) {
        return NextResponse.json(
          { ok: false, reason: "plan_limit", planLimitExceeded: true, error: limitCheck.error },
          { status: 403 }
        );
      }
    }

    if (!isAllowedImageMime(mimeType)) {
      return NextResponse.json(
        { ok: false, reason: "invalid_mime_type" },
        { status: 400 }
      );
    }

    if (!buffer || buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { ok: false, reason: "file_too_large" },
        { status: 413 }
      );
    }

    const result = await uploadImageToCloudinary({
      buffer,
      mimeType,
      folder,
      fileName,
    });

    if (!result.ok) {
      if (result.fallbackRequired) {
        return NextResponse.json(
          {
            ...result,
            warning:
              "Cloudinary غير مهيأ على الخادم — يرجى ضبط متغيرات Cloudinary أو استخدام ضغط محلي مؤقت.",
          },
          { status: 200 }
        );
      }
      return NextResponse.json(
        {
          ...result,
          warning: "فشل رفع الصورة إلى Cloudinary.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json(
      { ok: false, reason: "upload_error" },
      { status: 500 }
    );
  }
}
