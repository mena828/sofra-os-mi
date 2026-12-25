import { NextResponse } from "next/server";
import {
  isAllowedCloudinaryFolder,
  isAllowedImageMime,
  MAX_IMAGE_BYTES,
  uploadImageToCloudinary,
} from "@/lib/cloudinary";

export async function POST(req: Request) {
  try {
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
