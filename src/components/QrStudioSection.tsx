"use client";

import React, { useMemo, useRef, useState } from "react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { RestaurantConfig } from "@/lib/types";
import {
  AlertTriangle,
  Check,
  Download,
  Palette,
  Printer,
  QrCode,
  Sparkles,
} from "lucide-react";

type FrameStyleKey = "classic" | "gold" | "dark" | "minimal";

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

export function QrStudioSection({
  restaurant,
  baseUrl,
}: {
  restaurant: RestaurantConfig;
  baseUrl: string;
}) {
  const [fgColor, setFgColor] = useState("#09090B");
  const [bgColor, setBgColor] = useState("#FFFFFF");
  const [frameStyle, setFrameStyle] = useState<FrameStyleKey>("gold");
  const [includeLogo, setIncludeLogo] = useState(Boolean(restaurant.logoUrl));
  const [selectedTarget, setSelectedTarget] = useState<"menu" | number>("menu");
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const exportCanvasWrapRef = useRef<HTMLDivElement | null>(null);

  const qrValue = useMemo(() => {
    const root = baseUrl || "https://sofraos.com";
    if (selectedTarget === "menu") return `${root}/m/${restaurant.slug}`;
    return `${root}/m/${restaurant.slug}?table=${selectedTarget}`;
  }, [baseUrl, restaurant.slug, selectedTarget]);

  const ratio = useMemo(() => contrastRatio(fgColor, bgColor), [fgColor, bgColor]);
  const isLowContrast = ratio < 4.5;

  const hasValidLogo = Boolean(
    restaurant.logoUrl &&
      (restaurant.logoUrl.startsWith("data:") ||
        restaurant.logoUrl.startsWith("/") ||
        restaurant.logoUrl.startsWith("https://"))
  );

  const handleDownloadPng = async () => {
    try {
      const sourceCanvas = exportCanvasWrapRef.current?.querySelector("canvas");
      if (!sourceCanvas) return;

      // Render crisp 1024x1240 printable PNG card safely (without tainting if logo CORS fails)
      const out = document.createElement("canvas");
      out.width = 1024;
      out.height = 1240;
      const ctx = out.getContext("2d");
      if (!ctx) return;

      const cardBg = frameStyle === "dark" ? "#0B0F17" : "#FFFFFF";
      const cardText = frameStyle === "dark" ? "#FFFFFF" : "#09090B";
      const accent = frameStyle === "gold" ? "#F59E0B" : frameStyle === "dark" ? "#F59E0B" : "#18181B";

      ctx.fillStyle = cardBg;
      ctx.fillRect(0, 0, out.width, out.height);

      if (frameStyle !== "minimal") {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 18;
        ctx.strokeRect(24, 24, out.width - 48, out.height - 48);
      }

      ctx.fillStyle = cardText;
      ctx.textAlign = "center";
      ctx.font = '900 48px "Cairo", "Tajawal", Arial, sans-serif';
      ctx.fillText(restaurant.nameAr || "SofraOS", out.width / 2, 115);

      ctx.fillStyle = accent;
      ctx.font = '800 30px "Cairo", "Tajawal", Arial, sans-serif';
      ctx.fillText(
        selectedTarget === "menu" ? "QR المنيو الرقمي" : `ترابيزة رقم ${selectedTarget}`,
        out.width / 2,
        175
      );

      // Draw QR code centered
      const qrSize = 680;
      const qrX = (out.width - qrSize) / 2;
      const qrY = 230;
      ctx.fillStyle = bgColor;
      ctx.fillRect(qrX - 24, qrY - 24, qrSize + 48, qrSize + 48);
      ctx.drawImage(sourceCanvas, qrX, qrY, qrSize, qrSize);

      // Safe optional centered logo draw (with CORS fallback)
      if (includeLogo && hasValidLogo && restaurant.logoUrl) {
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
              // ignore logo draw error
            }
            resolve();
          };
          img.onerror = () => resolve();
          img.src = restaurant.logoUrl!;
        });
      }

      ctx.fillStyle = cardText;
      ctx.font = '800 34px "Cairo", "Tajawal", Arial, sans-serif';
      ctx.fillText("امسح الكود بالكاميرا وتصفح المنيو فوراً", out.width / 2, 1020);

      ctx.fillStyle = "#71717A";
      ctx.font = '600 24px "Cairo", "Tajawal", Arial, sans-serif';
      ctx.fillText(`/m/${restaurant.slug}`, out.width / 2, 1080);

      const dataUrl = out.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `qr-${restaurant.slug}-${selectedTarget}.png`;
      a.click();
      setDownloadStatus("تم تحميل صورة PNG عالية الدقة ✓");
      setTimeout(() => setDownloadStatus(null), 3000);
    } catch {
      setDownloadStatus("تعذر تصدير الشعار — جرب بدون الشعار أو استخدم الطباعة.");
      setTimeout(() => setDownloadStatus(null), 3500);
    }
  };

  const frameCardClass =
    frameStyle === "gold"
      ? "border-2 border-amber-400 bg-white text-zinc-950 shadow-[0_20px_50px_rgba(245,158,11,0.18)]"
      : frameStyle === "dark"
      ? "border-2 border-amber-500/50 bg-[#0B0F17] text-white shadow-2xl"
      : frameStyle === "minimal"
      ? "border border-zinc-200 bg-white text-zinc-950"
      : "border-2 border-zinc-900 bg-white text-zinc-950 shadow-xl";

  return (
    <div className="rounded-3xl border border-amber-500/25 bg-gradient-to-br from-amber-500/[0.06] via-[#0E1117] to-[#08090C] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
            <Palette className="h-5 w-5 text-amber-400" />
            استوديو QR الملوّن وبطاقة «QR المنيو»
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            خصّص ألوان وإطار كود المنيو وحمّله بدقة عالية PNG أو اطبعه مباشرة على الترابيزات.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300">
          <Sparkles className="h-3.5 w-3.5" />
          ستاند / ملصق جاهز للطباعة • عرض 20 ج.م
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Controls */}
        <div className="lg:col-span-7 space-y-4 no-print">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-zinc-300">قوالب ألوان سريعة</label>
            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map((p) => {
                const active = fgColor.toLowerCase() === p.fg.toLowerCase() && bgColor.toLowerCase() === p.bg.toLowerCase();
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setFgColor(p.fg);
                      setBgColor(p.bg);
                    }}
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

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">لون الكود</label>
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1.5">
                <input
                  type="color"
                  value={fgColor}
                  onChange={(e) => setFgColor(e.target.value)}
                  className="h-7 w-9 cursor-pointer rounded bg-transparent border-0"
                />
                <span className="font-mono text-[11px] text-zinc-300" dir="ltr">
                  {fgColor.toUpperCase()}
                </span>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">لون الخلفية</label>
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1.5">
                <input
                  type="color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="h-7 w-9 cursor-pointer rounded bg-transparent border-0"
                />
                <span className="font-mono text-[11px] text-zinc-300" dir="ltr">
                  {bgColor.toUpperCase()}
                </span>
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">الهدف</label>
              <select
                value={String(selectedTarget)}
                onChange={(e) =>
                  setSelectedTarget(e.target.value === "menu" ? "menu" : Number(e.target.value))
                }
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
              >
                <option value="menu">المنيو العام (/m/{restaurant.slug})</option>
                {Array.from({ length: Math.max(1, restaurant.tableCount || 1) }, (_, i) => i + 1).map(
                  (t) => (
                    <option key={t} value={String(t)}>
                      ترابيزة رقم {t}
                    </option>
                  )
                )}
              </select>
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
                onClick={() => setFrameStyle(f.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  frameStyle === f.id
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
              onClick={() => setIncludeLogo((v) => !v)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                includeLogo && hasValidLogo
                  ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-zinc-950 text-zinc-300"
              }`}
            >
              {includeLogo && hasValidLogo ? "✓ شعار المطعم بالمنتصف" : "إضافة شعار المطعم"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-4 py-2.5 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
            >
              <Download className="h-4 w-4" />
              تحميل PNG عالي الدقة
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10 transition"
            >
              <Printer className="h-4 w-4" />
              طباعة ستاند «QR المنيو»
            </button>
            {downloadStatus && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                {downloadStatus}
              </span>
            )}
          </div>
        </div>

        {/* Printable Table-Tent / Stand Preview Card ("QR المنيو" + 20 EGP offer badge) */}
        <div className="lg:col-span-5 flex justify-center">
          <div className={`w-full max-w-[300px] rounded-3xl p-5 text-center space-y-3 ${frameCardClass}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-black text-zinc-950">
                <QrCode className="h-3 w-3" />
                QR المنيو
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                  frameStyle === "dark"
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                    : "border-emerald-600/30 bg-emerald-50 text-emerald-800"
                }`}
              >
                ستاند مطبوع: 20 ج.م
              </span>
            </div>

            <div>
              <p className="font-black text-base leading-tight">{restaurant.nameAr}</p>
              <p className={`text-[11px] font-bold mt-0.5 ${frameStyle === "dark" ? "text-amber-300" : "text-amber-700"}`}>
                {selectedTarget === "menu" ? "المنيو الرقمي السريع" : `ترابيزة رقم ${selectedTarget}`}
              </p>
            </div>

            <div className="flex justify-center">
              <div className="rounded-2xl p-3 shadow-inner" style={{ backgroundColor: bgColor }}>
                <QRCodeSVG
                  value={qrValue}
                  size={172}
                  fgColor={fgColor}
                  bgColor={bgColor}
                  level="H"
                  imageSettings={
                    includeLogo && hasValidLogo && restaurant.logoUrl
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
              <p className="text-xs font-black">وجّه كاميرا الموبايل هنا للطلب فوراً</p>
              <p className={`text-[10px] font-mono ${frameStyle === "dark" ? "text-zinc-400" : "text-zinc-500"}`} dir="ltr">
                /m/{restaurant.slug}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Offscreen high-res QRCodeCanvas for reliable PNG export */}
      <div ref={exportCanvasWrapRef} className="hidden" aria-hidden="true">
        <QRCodeCanvas
          value={qrValue}
          size={680}
          fgColor={fgColor}
          bgColor={bgColor}
          level="H"
        />
      </div>
    </div>
  );
}
