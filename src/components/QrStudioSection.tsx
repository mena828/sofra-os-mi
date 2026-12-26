"use client";

import React, { useMemo, useState } from "react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { RestaurantConfig } from "@/lib/types";
import {
  AlertTriangle,
  Check,
  Download,
  Layers,
  Palette,
  Printer,
  QrCode,
  Sparkles,
  Utensils,
} from "lucide-react";

type FrameStyleKey = "classic" | "gold" | "dark" | "minimal";
type ExportScope = "general" | "table" | "all";
type CustomizeTarget = "general" | "tables";

interface QrCardStyle {
  fgColor: string;
  bgColor: string;
  frameStyle: FrameStyleKey;
  includeLogo: boolean;
  label: string;
}

const COLOR_PRESETS: Array<{ label: string; fg: string; bg: string }> = [
  { label: "كلاسيك (أعلى وضوح)", fg: "#09090B", bg: "#FFFFFF" },
  { label: "ذهبي فاخر", fg: "#78350F", bg: "#FFFBEB" },
  { label: "زمردي", fg: "#064E3B", bg: "#ECFDF5" },
  { label: "كحلي ليلي", fg: "#0F172A", bg: "#F8FAFC" },
  { label: "ليلي عاكس", fg: "#F59E0B", bg: "#09090B" },
];

const FRAME_STYLES: Array<{ id: FrameStyleKey; label: string }> = [
  { id: "classic", label: "كلاسيك أبيض" },
  { id: "gold", label: "إطار ذهبي" },
  { id: "dark", label: "داكن فخم" },
  { id: "minimal", label: "بسيط بدون إطار" },
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 0, 0];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

// Minimal zero-dependency STORE ZIP builder for multi-card high-res PNG batch export
const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBlob(files: Array<{ name: string; data: Uint8Array }>): Blob {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, file.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + size;
  }

  let centralSize = 0;
  for (const p of centralParts) centralSize += p.length;

  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, endRecord] as BlobPart[], {
    type: "application/zip",
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] || "";
  const bin = atob(base64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

export function QrStudioSection({
  restaurant,
  baseUrl,
  tableCount,
}: {
  restaurant: RestaurantConfig;
  baseUrl: string;
  tableCount: number;
}) {
  const hasValidLogo = Boolean(
    restaurant.logoUrl &&
      (restaurant.logoUrl.startsWith("data:") ||
        restaurant.logoUrl.startsWith("/") ||
        restaurant.logoUrl.startsWith("https://"))
  );

  const [customizeTarget, setCustomizeTarget] = useState<CustomizeTarget>("general");

  const [generalCfg, setGeneralCfg] = useState<QrCardStyle>({
    fgColor: "#09090B",
    bgColor: "#FFFFFF",
    frameStyle: "gold",
    includeLogo: hasValidLogo,
    label: "QR عام للدليفري والتيك أواي (للكاشير السريع)",
  });

  const [tablesCfg, setTablesCfg] = useState<QrCardStyle>({
    fgColor: "#09090B",
    bgColor: "#FFFFFF",
    frameStyle: "classic",
    includeLogo: hasValidLogo,
    label: "ترابيزة رقم",
  });

  const [exportScope, setExportScope] = useState<ExportScope>("all");
  const [selectedTable, setSelectedTable] = useState<number>(1);
  const [exporting, setExporting] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);

  const activeCfg = customizeTarget === "general" ? generalCfg : tablesCfg;
  const updateActiveCfg = (patch: Partial<QrCardStyle>) => {
    if (customizeTarget === "general") {
      setGeneralCfg((prev) => ({ ...prev, ...patch }));
    } else {
      setTablesCfg((prev) => ({ ...prev, ...patch }));
    }
  };

  const ratio = useMemo(
    () => contrastRatio(activeCfg.fgColor, activeCfg.bgColor),
    [activeCfg.fgColor, activeCfg.bgColor]
  );
  const isLowContrast = ratio < 4.5;

  const rootUrl = baseUrl || "https://sofra-os-mi.vercel.app";
  const safeTableTarget = Math.min(Math.max(1, selectedTable), Math.max(1, tableCount));

  // Render identical physical-ratio 1024x1240 printable PNG card for any target
  const renderCardPngDataUrl = async (opts: {
    canvasId: string;
    url: string;
    subtitle: string;
    footerHint: string;
    cfg: QrCardStyle;
  }): Promise<string> => {
    const out = document.createElement("canvas");
    out.width = 1024;
    out.height = 1240;
    const ctx = out.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable");

    const sourceCanvas = document.getElementById(opts.canvasId) as HTMLCanvasElement | null;
    if (!sourceCanvas) throw new Error("Source QR canvas unavailable");

    const { cfg } = opts;
    const cardBg = cfg.frameStyle === "dark" ? "#0B0F17" : "#FFFFFF";
    const cardText = cfg.frameStyle === "dark" ? "#FFFFFF" : "#09090B";
    const accent =
      cfg.frameStyle === "gold"
        ? "#F59E0B"
        : cfg.frameStyle === "dark"
        ? "#F59E0B"
        : "#18181B";

    ctx.fillStyle = cardBg;
    ctx.fillRect(0, 0, out.width, out.height);

    if (cfg.frameStyle !== "minimal") {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 18;
      ctx.strokeRect(24, 24, out.width - 48, out.height - 48);
    }

    ctx.fillStyle = cardText;
    ctx.textAlign = "center";
    ctx.font = '900 48px "Cairo", "Tajawal", Arial, sans-serif';
    ctx.fillText(restaurant.nameAr || "SofraOS", out.width / 2, 115);

    ctx.fillStyle = cfg.frameStyle === "dark" ? "#FBBF24" : accent;
    ctx.font = '800 28px "Cairo", "Tajawal", Arial, sans-serif';
    ctx.fillText(opts.subtitle, out.width / 2, 172);

    const qrSize = 680;
    const qrX = (out.width - qrSize) / 2;
    const qrY = 228;
    ctx.fillStyle = cfg.bgColor;
    ctx.fillRect(qrX - 24, qrY - 24, qrSize + 48, qrSize + 48);
    ctx.drawImage(sourceCanvas, qrX, qrY, qrSize, qrSize);

    if (cfg.includeLogo && hasValidLogo && restaurant.logoUrl) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          try {
            const logoSz = 128;
            const lx = (out.width - logoSz) / 2;
            const ly = qrY + (qrSize - logoSz) / 2;
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(lx - 10, ly - 10, logoSz + 20, logoSz + 20);
            ctx.drawImage(img, lx, ly, logoSz, logoSz);
          } catch {
            // ignore logo taint
          }
          resolve();
        };
        img.onerror = () => resolve();
        img.src = restaurant.logoUrl!;
      });
    }

    ctx.fillStyle = cardText;
    ctx.font = '800 32px "Cairo", "Tajawal", Arial, sans-serif';
    ctx.fillText(opts.footerHint, out.width / 2, 1020);

    ctx.fillStyle = cfg.frameStyle === "dark" ? "#A1A1AA" : "#71717A";
    ctx.font = '600 22px "Cairo", "Tajawal", Arial, sans-serif';
    ctx.fillText(opts.url.replace(/^https?:\/\//, ""), out.width / 2, 1080);

    return out.toDataURL("image/png");
  };

  const handleDownload = async () => {
    if (exporting) return;
    setExporting(true);
    setDownloadStatus(null);
    try {
      if (exportScope === "general") {
        const url = await renderCardPngDataUrl({
          canvasId: "sofra-qr-canvas-general",
          url: `${rootUrl}/m/${restaurant.slug}`,
          subtitle: generalCfg.label || "QR عام للدليفري والتيك أواي",
          footerHint: "امسح الكود للطلب السريع (دليفري / تيك أواي)",
          cfg: generalCfg,
        });
        const a = document.createElement("a");
        a.href = url;
        a.download = `qr-${restaurant.slug}-general.png`;
        a.click();
        setDownloadStatus("تم تحميل PNG عالي الدقة للـ QR العام ✓");
      } else if (exportScope === "table") {
        const url = await renderCardPngDataUrl({
          canvasId: `sofra-qr-canvas-table-${safeTableTarget}`,
          url: `${rootUrl}/m/${restaurant.slug}?table=${safeTableTarget}`,
          subtitle: `${tablesCfg.label || "ترابيزة رقم"} ${safeTableTarget}`,
          footerHint: "وجّه كاميرا الموبايل هنا لفتح منيو الترابيزة",
          cfg: tablesCfg,
        });
        const a = document.createElement("a");
        a.href = url;
        a.download = `qr-${restaurant.slug}-table-${safeTableTarget}.png`;
        a.click();
        setDownloadStatus(`تم تحميل PNG عالي الدقة لترابيزة ${safeTableTarget} ✓`);
      } else {
        const files: Array<{ name: string; data: Uint8Array }> = [];
        const genUrl = await renderCardPngDataUrl({
          canvasId: "sofra-qr-canvas-general",
          url: `${rootUrl}/m/${restaurant.slug}`,
          subtitle: generalCfg.label || "QR عام للدليفري والتيك أواي",
          footerHint: "امسح الكود للطلب السريع (دليفري / تيك أواي)",
          cfg: generalCfg,
        });
        files.push({
          name: `00-general-${restaurant.slug}.png`,
          data: dataUrlToUint8Array(genUrl),
        });

        for (let tbl = 1; tbl <= tableCount; tbl++) {
          const tblUrl = await renderCardPngDataUrl({
            canvasId: `sofra-qr-canvas-table-${tbl}`,
            url: `${rootUrl}/m/${restaurant.slug}?table=${tbl}`,
            subtitle: `${tablesCfg.label || "ترابيزة رقم"} ${tbl}`,
            footerHint: "وجّه كاميرا الموبايل هنا لفتح منيو الترابيزة",
            cfg: tablesCfg,
          });
          files.push({
            name: `${String(tbl).padStart(2, "0")}-table-${tbl}-${restaurant.slug}.png`,
            data: dataUrlToUint8Array(tblUrl),
          });
        }

        const zipBlob = buildZipBlob(files);
        const blobUrl = URL.createObjectURL(zipBlob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = `qr-${restaurant.slug}-all-${tableCount + 1}.zip`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
        setDownloadStatus(`تم تحميل ملف ZIP يحتوي على ${files.length} كود PNG عالي الدقة ✓`);
      }
      setTimeout(() => setDownloadStatus(null), 4000);
    } catch {
      setDownloadStatus("تعذر تصدير الصور — جرب بدون الشعار أو استخدم الطباعة.");
      setTimeout(() => setDownloadStatus(null), 4000);
    } finally {
      setExporting(false);
    }
  };

  const getFrameCardClass = (style: FrameStyleKey) =>
    style === "gold"
      ? "border-2 border-amber-400 bg-white text-zinc-950 shadow-[0_16px_40px_rgba(245,158,11,0.16)]"
      : style === "dark"
      ? "border-2 border-amber-500/50 bg-[#0B0F17] text-white shadow-2xl"
      : style === "minimal"
      ? "border border-zinc-300 bg-white text-zinc-950"
      : "border-2 border-zinc-900 bg-white text-zinc-950 shadow-xl";

  return (
    <div className="space-y-6">
      {/* Studio Controls + Unified Export/Print Action Bar */}
      <div className="rounded-3xl border border-amber-500/25 bg-gradient-to-br from-amber-500/[0.06] via-[#0E1117] to-[#08090C] p-5 sm:p-6 space-y-5 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <Palette className="h-5 w-5 text-amber-400" />
              <span>استوديو تخصيص وتصدير أكواد الـ QR</span>
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              خصّص كود الكاشير العام وأكواد الترابيزات بشكل مستقل، ثم صدّر PNG عالي الدقة أو اطبع بنفس المقاس.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>إجمالي الأكواد الجاهزة: {tableCount + 1} (1 عام + {tableCount} ترابيزة)</span>
          </span>
        </div>

        {/* Independent Target Switcher */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-zinc-950/70 p-1.5 w-fit">
          <button
            type="button"
            onClick={() => setCustomizeTarget("general")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
              customizeTarget === "general"
                ? "bg-amber-500 text-zinc-950 shadow"
                : "text-zinc-300 hover:bg-white/5"
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            <span>تخصيص QR العام (للكاشير)</span>
          </button>
          <button
            type="button"
            onClick={() => setCustomizeTarget("tables")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
              customizeTarget === "tables"
                ? "bg-amber-500 text-zinc-950 shadow"
                : "text-zinc-300 hover:bg-white/5"
            }`}
          >
            <Utensils className="h-3.5 w-3.5" />
            <span>تخصيص أكواد الترابيزات ({tableCount})</span>
          </button>
        </div>

        {/* Customization Controls for Active Target */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-zinc-300">قوالب ألوان سريعة</label>
            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map((p) => {
                const active =
                  activeCfg.fgColor.toLowerCase() === p.fg.toLowerCase() &&
                  activeCfg.bgColor.toLowerCase() === p.bg.toLowerCase();
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => updateActiveCfg({ fgColor: p.fg, bgColor: p.bg })}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? "border-amber-400 bg-amber-500/15 text-amber-200"
                        : "border-white/10 bg-zinc-950 text-zinc-300 hover:border-white/25"
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-white/25"
                      style={{ background: `linear-gradient(135deg, ${p.fg} 50%, ${p.bg} 50%)` }}
                    />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">لون الكود</label>
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1.5">
                <input
                  type="color"
                  value={activeCfg.fgColor}
                  onChange={(e) => updateActiveCfg({ fgColor: e.target.value })}
                  className="h-7 w-9 cursor-pointer rounded bg-transparent border-0"
                />
                <span className="font-mono text-[11px] text-zinc-300" dir="ltr">
                  {activeCfg.fgColor.toUpperCase()}
                </span>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">لون الخلفية</label>
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1.5">
                <input
                  type="color"
                  value={activeCfg.bgColor}
                  onChange={(e) => updateActiveCfg({ bgColor: e.target.value })}
                  className="h-7 w-9 cursor-pointer rounded bg-transparent border-0"
                />
                <span className="font-mono text-[11px] text-zinc-300" dir="ltr">
                  {activeCfg.bgColor.toUpperCase()}
                </span>
              </div>
            </div>
            <div className="col-span-2">
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                {customizeTarget === "general" ? "عنوان بطاقة QR العام" : "بادئة اسم الترابيزة"}
              </label>
              <input
                type="text"
                value={activeCfg.label}
                onChange={(e) => updateActiveCfg({ label: e.target.value })}
                placeholder={
                  customizeTarget === "general"
                    ? "QR عام للدليفري والتيك أواي (للكاشير السريع)"
                    : "ترابيزة رقم"
                }
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {isLowContrast && (
            <div className="rounded-xl border border-rose-500/45 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>
                <strong>تحذير تباين منخفض ({ratio.toFixed(1)}:1):</strong> قد تصعب قراءة الكود بكاميرا الموبايل. يُنصح بتباين 4.5:1 أو أعلى.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {FRAME_STYLES.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => updateActiveCfg({ frameStyle: f.id })}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  activeCfg.frameStyle === f.id
                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                    : "border-white/10 bg-zinc-950 text-zinc-400 hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}

            <button
              type="button"
              disabled={!hasValidLogo}
              onClick={() => updateActiveCfg({ includeLogo: !activeCfg.includeLogo })}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                activeCfg.includeLogo && hasValidLogo
                  ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-zinc-950 text-zinc-300"
              }`}
            >
              {activeCfg.includeLogo && hasValidLogo ? "✓ شعار المطعم بالمنتصف" : "إضافة شعار المطعم"}
            </button>
          </div>
        </div>

        {/* ONE Unified Export & Print Bar */}
        <div className="border-t border-white/10 pt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                <Layers className="h-4 w-4" />
                <span>نطاق التصدير والطباعة:</span>
              </span>
              <select
                value={exportScope}
                onChange={(e) => setExportScope(e.target.value as ExportScope)}
                className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-bold text-white"
              >
                <option value="general">QR العام فقط (الدليفري والتيك أواي)</option>
                <option value="table">ترابيزة محددة فقط</option>
                <option value="all">كل الأكواد معاً (العام + كل الترابيزات)</option>
              </select>

              {exportScope === "table" && (
                <select
                  value={String(safeTableTarget)}
                  onChange={(e) => setSelectedTable(Number(e.target.value))}
                  className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-bold text-amber-300"
                >
                  {Array.from({ length: Math.max(1, tableCount) }, (_, i) => i + 1).map((t) => (
                    <option key={t} value={String(t)}>
                      ترابيزة رقم {t}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={exporting}
                onClick={handleDownload}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-4 py-2.5 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 disabled:opacity-60 transition"
              >
                <Download className="h-4 w-4" />
                <span>
                  {exporting
                    ? "جاري التجهيز..."
                    : exportScope === "all"
                    ? `تحميل كل الأكواد PNG (${tableCount + 1} ملف ZIP)`
                    : "تحميل PNG عالي الدقة"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10 transition"
              >
                <Printer className="h-4 w-4" />
                <span>
                  {exportScope === "general"
                    ? "طباعة QR العام"
                    : exportScope === "table"
                    ? `طباعة ترابيزة ${safeTableTarget}`
                    : `طباعة كل الأكواد (${tableCount + 1})`}
                </span>
              </button>
            </div>
          </div>

          {downloadStatus && (
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
              <Check className="h-3.5 w-3.5" />
              <span>{downloadStatus}</span>
            </p>
          )}
        </div>
      </div>

      {/* Section 1: General Cashier / Delivery / Takeaway QR */}
      <div
        className={`space-y-3 ${
          exportScope === "table" ? "print:hidden" : ""
        }`}
      >
        <div className="flex items-center justify-between gap-2 no-print">
          <h4 className="text-sm font-black text-amber-300 flex items-center gap-2">
            <QrCode className="h-4 w-4" />
            <span>QR عام للدليفري والتيك أواي (للكاشير السريع)</span>
          </h4>
          <span className="text-[11px] text-zinc-400">يوضع بجانب الكاشير أو على بروشور الدليفري</span>
        </div>

        <div className="flex justify-center sm:justify-start">
          <div
            className={`w-[280px] print:w-[82mm] print:h-[100mm] rounded-3xl p-5 text-center space-y-3 flex flex-col justify-between break-inside-avoid ${getFrameCardClass(
              generalCfg.frameStyle
            )}`}
          >
            <div className="space-y-1">
              <span className="inline-block rounded-full bg-amber-500 px-3 py-0.5 text-[10px] font-black text-zinc-950">
                QR عام للدليفري والتيك أواي (للكاشير السريع)
              </span>
              <p className="font-black text-base leading-tight pt-1">{restaurant.nameAr}</p>
            </div>

            <div className="flex justify-center">
              <div
                className="rounded-2xl p-2.5 shadow-inner"
                style={{ backgroundColor: generalCfg.bgColor }}
              >
                <QRCodeSVG
                  value={`${rootUrl}/m/${restaurant.slug}`}
                  size={172}
                  className="w-[172px] h-[172px] print:w-[54mm] print:h-[54mm]"
                  fgColor={generalCfg.fgColor}
                  bgColor={generalCfg.bgColor}
                  level="H"
                  imageSettings={
                    generalCfg.includeLogo && hasValidLogo && restaurant.logoUrl
                      ? {
                          src: restaurant.logoUrl,
                          height: 36,
                          width: 36,
                          excavate: true,
                        }
                      : undefined
                  }
                />
              </div>
            </div>

            <div className="space-y-0.5">
              <p className="text-xs font-black">امسح الكود للطلب السريع (دليفري / تيك أواي)</p>
              <p
                className={`text-[10px] font-mono ${
                  generalCfg.frameStyle === "dark" ? "text-zinc-400" : "text-zinc-500"
                }`}
                dir="ltr"
              >
                /m/{restaurant.slug}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Dedicated Table QRs */}
      <div
        className={`space-y-3 pt-4 border-t border-white/10 print:border-0 print:pt-0 ${
          exportScope === "general" ? "print:hidden" : ""
        }`}
      >
        <div className="flex items-center justify-between gap-2 no-print">
          <h4 className="text-sm font-black text-white flex items-center gap-2">
            <Utensils className="h-4 w-4 text-emerald-400" />
            <span>أكواد الترابيزات ({tableCount} ترابيزة)</span>
          </h4>
          <span className="text-[11px] text-zinc-400">كل كود يفتح المنيو برقم الترابيزة تلقائياً مع حماية GPS</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-2 print:gap-4">
          {Array.from({ length: tableCount }, (_, i) => i + 1).map((tbl) => {
            const hideInPrint = exportScope === "table" && safeTableTarget !== tbl;
            return (
              <div
                key={tbl}
                className={`w-full max-w-[280px] mx-auto print:w-[82mm] print:h-[100mm] rounded-3xl p-5 text-center space-y-3 flex flex-col justify-between break-inside-avoid ${
                  hideInPrint ? "print:hidden" : ""
                } ${getFrameCardClass(tablesCfg.frameStyle)}`}
              >
                <div className="space-y-1">
                  <span
                    className={`inline-block rounded-full px-3 py-0.5 text-[11px] font-extrabold ${
                      tablesCfg.frameStyle === "dark"
                        ? "bg-amber-500 text-zinc-950"
                        : "bg-zinc-900 text-white"
                    }`}
                  >
                    {tablesCfg.label || "ترابيزة رقم"} {tbl}
                  </span>
                  <p className="font-black text-base leading-tight pt-1">{restaurant.nameAr}</p>
                </div>

                <div className="flex justify-center">
                  <div
                    className="rounded-2xl p-2.5 shadow-inner"
                    style={{ backgroundColor: tablesCfg.bgColor }}
                  >
                    <QRCodeSVG
                      value={`${rootUrl}/m/${restaurant.slug}?table=${tbl}`}
                      size={172}
                      className="w-[172px] h-[172px] print:w-[54mm] print:h-[54mm]"
                      fgColor={tablesCfg.fgColor}
                      bgColor={tablesCfg.bgColor}
                      level="H"
                      imageSettings={
                        tablesCfg.includeLogo && hasValidLogo && restaurant.logoUrl
                          ? {
                              src: restaurant.logoUrl,
                              height: 36,
                              width: 36,
                              excavate: true,
                            }
                          : undefined
                      }
                    />
                  </div>
                </div>

                <div className="space-y-0.5">
                  <p className="text-xs font-black">وجّه كاميرا الموبايل هنا لفتح منيو الترابيزة</p>
                  <p
                    className={`text-[10px] font-bold ${
                      tablesCfg.frameStyle === "dark" ? "text-emerald-400" : "text-emerald-600"
                    }`}
                  >
                    محمية بالـ GPS التلقائي
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Hidden high-res QRCodeCanvas elements for deterministic PNG export */}
      <div className="hidden" aria-hidden="true">
        <QRCodeCanvas
          id="sofra-qr-canvas-general"
          value={`${rootUrl}/m/${restaurant.slug}`}
          size={680}
          fgColor={generalCfg.fgColor}
          bgColor={generalCfg.bgColor}
          level="H"
        />
        {Array.from({ length: tableCount }, (_, i) => i + 1).map((tbl) => (
          <QRCodeCanvas
            key={`canvas-${tbl}`}
            id={`sofra-qr-canvas-table-${tbl}`}
            value={`${rootUrl}/m/${restaurant.slug}?table=${tbl}`}
            size={680}
            fgColor={tablesCfg.fgColor}
            bgColor={tablesCfg.bgColor}
            level="H"
          />
        ))}
      </div>
    </div>
  );
}
