export interface RequestTelemetry {
  ip: string;
  vercelId: string;
  utcIso: string;
  cairoTime: string;
  route: string;
  method: string;
  userAgent: string;
  deviceSummary: string;
  secChUa: string;
  secChUaPlatform: string;
  secChUaMobile: string;
  acceptLanguage: string;
  referer: string;
  geoCountry: string;
  geoRegion: string;
  geoCity: string;
  geoTimezone: string;
  geoLat: string;
  geoLon: string;
  geoMapsUrl: string | null;
  geoSummary: string;
}

export interface ClientGpsTelemetry {
  lat: number;
  lng: number;
  accuracyMeters: number;
  capturedAtIso?: string;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function bdiLtr(value: unknown): string {
  return `<bdi dir="ltr" style="unicode-bidi:isolate;direction:ltr;">${escapeHtml(value)}</bdi>`;
}

export function wrapInlineLtrTokens(text: string): string {
  const escaped = escapeHtml(text);
  return escaped.replace(
    /(https?:\/\/[^\s<]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|[A-Za-z0-9][A-Za-z0-9_.:\/-]*[A-Za-z0-9]|[A-Za-z]{2,})/g,
    (match) => `<bdi dir="ltr" style="unicode-bidi:isolate;direction:ltr;">${match}</bdi>`
  );
}

function isPrivateOrLocalIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (!clean || clean === "unknown") return true;
  if (clean === "::1" || clean === "127.0.0.1" || clean.startsWith("127.")) return true;
  if (clean.startsWith("10.") || clean.startsWith("192.168.")) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(clean)) return true;
  if (clean.startsWith("fc") || clean.startsWith("fd") || clean.startsWith("fe80:")) return true;
  return false;
}

function extractClientIp(headers: Headers): string {
  const xff = headers.get("x-forwarded-for") || "";
  if (xff) {
    const hops = xff
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean);
    const firstPublic = hops.find((h) => !isPrivateOrLocalIp(h));
    if (firstPublic) return firstPublic;
    if (hops[0]) return hops[0];
  }
  const realIp = (headers.get("x-real-ip") || "").trim();
  if (realIp) return realIp;
  return "unknown";
}

function safeDecodeHeader(raw: string | null): string {
  const val = (raw || "").trim();
  if (!val) return "";
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

function summarizeUserAgent(ua: string): string {
  if (!ua) return "غير معروف";
  let os = "OS غير معروف";
  if (/Windows NT/i.test(ua)) os = "Windows";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "متصفح غير معروف";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/curl|wget|python|postman|insomnia/i.test(ua)) browser = "CLI/API Client";

  const deviceType = /Mobile|Android|iPhone|iPod/i.test(ua)
    ? "Mobile"
    : /iPad|Tablet/i.test(ua)
      ? "Tablet"
      : "Desktop";

  return `${deviceType} • ${os} • ${browser}`;
}

export function extractRequestTelemetry(req: Request, routeOverride?: string): RequestTelemetry {
  const headers = req.headers;
  const now = new Date();
  const utcIso = now.toISOString();
  const cairoTime = now.toLocaleString("ar-EG", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  let route = routeOverride || "/";
  if (!routeOverride) {
    try {
      route = new URL(req.url).pathname;
    } catch {
      route = "/";
    }
  }

  const ip = extractClientIp(headers);
  const vercelId = (headers.get("x-vercel-id") || "").trim() || "N/A";
  const userAgent = (headers.get("user-agent") || "").trim() || "N/A";
  const secChUa = (headers.get("sec-ch-ua") || "").trim() || "N/A";
  const secChUaPlatform = (headers.get("sec-ch-ua-platform") || "").trim() || "N/A";
  const secChUaMobile = (headers.get("sec-ch-ua-mobile") || "").trim() || "N/A";
  const acceptLanguage = (headers.get("accept-language") || "").trim() || "N/A";
  const referer = (headers.get("referer") || "").trim() || "N/A";

  const geoCountry = safeDecodeHeader(headers.get("x-vercel-ip-country"));
  const geoRegion = safeDecodeHeader(headers.get("x-vercel-ip-country-region"));
  const geoCity = safeDecodeHeader(headers.get("x-vercel-ip-city"));
  const geoTimezone = safeDecodeHeader(headers.get("x-vercel-ip-timezone"));
  const geoLat = (headers.get("x-vercel-ip-latitude") || "").trim();
  const geoLon = (headers.get("x-vercel-ip-longitude") || "").trim();

  const latNum = Number(geoLat);
  const lonNum = Number(geoLon);
  const hasCoords =
    Boolean(geoLat && geoLon) && Number.isFinite(latNum) && Number.isFinite(lonNum);
  const geoMapsUrl = hasCoords
    ? `https://www.google.com/maps?q=${encodeURIComponent(`${latNum},${lonNum}`)}`
    : null;

  const geoParts = [geoCity, geoRegion, geoCountry].filter(Boolean);
  const geoSummary = geoParts.length > 0
    ? `${geoParts.join("، ")}${geoTimezone ? ` (${geoTimezone})` : ""}`
    : "غير متاح (Local / No Vercel Geo Headers)";

  return {
    ip,
    vercelId,
    utcIso,
    cairoTime,
    route,
    method: req.method || "UNKNOWN",
    userAgent,
    deviceSummary: summarizeUserAgent(userAgent === "N/A" ? "" : userAgent),
    secChUa,
    secChUaPlatform,
    secChUaMobile,
    acceptLanguage,
    referer,
    geoCountry: geoCountry || "N/A",
    geoRegion: geoRegion || "N/A",
    geoCity: geoCity || "N/A",
    geoTimezone: geoTimezone || "N/A",
    geoLat: geoLat || "N/A",
    geoLon: geoLon || "N/A",
    geoMapsUrl,
    geoSummary,
  };
}

export function formatTelemetrySummaryText(t: RequestTelemetry): string {
  return [
    `ip=${t.ip}`,
    `route=${t.method} ${t.route}`,
    `utc=${t.utcIso}`,
    `vercelId=${t.vercelId}`,
    `device=${t.deviceSummary}`,
    `geo=${t.geoSummary}`,
  ].join(" | ");
}

export function renderTelemetryEmailBlockHtml(
  t: RequestTelemetry,
  clientGps?: ClientGpsTelemetry | null
): string {
  const gpsMapsUrl = clientGps
    ? `https://www.google.com/maps?q=${encodeURIComponent(`${clientGps.lat},${clientGps.lng}`)}`
    : null;
  const gpsAccuracyRounded = clientGps ? Math.round(clientGps.accuracyMeters) : 0;

  const bdiNowrap = (val: string) =>
    `<bdi dir="ltr" style="direction:ltr;unicode-bidi:isolate;white-space:nowrap;">${escapeHtml(val)}</bdi>`;

  const clientGpsBlock = clientGps
    ? `
    <div style="margin-top:14px;border-radius:12px;border:1px solid #065f46;background:#052e22;overflow:hidden;">
      <div style="padding:9px 12px;background:#064e3b;border-bottom:1px solid #065f46;font-size:11px;font-weight:800;color:#6ee7b7;">
        📍 موقع ${bdiLtr("GPS")} (من المتصفح)
      </div>
      <div style="padding:10px 12px;font-size:12px;line-height:1.7;color:#ecfdf5;">
        <div style="font-weight:700;color:#a7f3d0;margin-bottom:4px;">
          موقع متصفح (${bdiLtr("GPS")}) بموافقة المستخدم — دقة ${bdiNowrap(`±${gpsAccuracyRounded} م`)}
        </div>
        <div style="font-size:11px;color:#d1fae5;font-family:monospace,sans-serif;margin-bottom:8px;">
          الإحداثيات: ${bdiNowrap(`${clientGps.lat.toFixed(6)}, ${clientGps.lng.toFixed(6)}`)}
          ${clientGps.capturedAtIso ? ` • ${bdiNowrap(clientGps.capturedAtIso)}` : ""}
        </div>
        ${
          gpsMapsUrl
            ? `<a href="${escapeHtml(gpsMapsUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:7px 14px;border-radius:8px;background:#10b981;color:#052e22;font-size:12px;font-weight:900;text-decoration:none;">
                فتح موقع ${bdiLtr("GPS")} على ${bdiLtr("Google Maps")} ↗
              </a>`
            : ""
        }
      </div>
    </div>`
    : "";

  const ipGeoBlock = `
  <div style="margin-top:14px;border-radius:12px;border:1px solid #1f2430;background:#090d16;overflow:hidden;">
    <div style="padding:9px 12px;background:#111827;border-bottom:1px solid #1f2430;font-size:11px;font-weight:800;color:#93c5fd;">
      🌐 بيانات الشبكة و${bdiLtr("IP")} (من السيرفر)
    </div>
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
      <tr>
        <td style="padding:7px 10px;border-bottom:1px solid #1f2430;color:#9ca3af;font-size:11px;font-weight:700;width:36%;vertical-align:top;">عنوان ${bdiLtr("IP")}</td>
        <td style="padding:7px 10px;border-bottom:1px solid #1f2430;color:#e4e4e7;font-size:11px;font-family:monospace,sans-serif;word-break:break-all;">${bdiLtr(t.ip)}</td>
      </tr>
      <tr>
        <td style="padding:7px 10px;${!clientGps && t.geoMapsUrl ? "border-bottom:1px solid #1f2430;" : ""}color:#9ca3af;font-size:11px;font-weight:700;width:36%;vertical-align:top;">النطاق الجغرافي</td>
        <td style="padding:7px 10px;${!clientGps && t.geoMapsUrl ? "border-bottom:1px solid #1f2430;" : ""}color:#e4e4e7;font-size:11px;word-break:break-word;">${wrapInlineLtrTokens(t.geoSummary)}</td>
      </tr>
      ${
        !clientGps && t.geoMapsUrl
          ? `<tr>
              <td style="padding:7px 10px;color:#9ca3af;font-size:11px;font-weight:700;width:36%;vertical-align:top;">خريطة ${bdiLtr("IP")}</td>
              <td style="padding:7px 10px;color:#e4e4e7;font-size:11px;word-break:break-word;">
                <a href="${escapeHtml(t.geoMapsUrl)}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;text-decoration:underline;">فتح على ${bdiLtr("Google Maps")}</a>
                <div style="color:#fbbf24;font-size:10px;margin-top:3px;">(تقريبي حسب ${bdiLtr("IP")} — ليس موقعاً دقيقاً بالشارع)</div>
              </td>
            </tr>`
          : ""
      }
    </table>
  </div>`;

  const techRows: Array<{ labelHtml: string; valueHtml: string }> = [
    { labelHtml: "الوقت (القاهرة)", valueHtml: wrapInlineLtrTokens(t.cairoTime) },
    { labelHtml: `الوقت (${bdiLtr("UTC")})`, valueHtml: bdiNowrap(t.utcIso) },
    { labelHtml: "المسار والطريقة", valueHtml: bdiLtr(`${t.method} ${t.route}`) },
    { labelHtml: "الجهاز والمتصفح", valueHtml: wrapInlineLtrTokens(t.deviceSummary) },
    ...(clientGps && t.geoMapsUrl
      ? [
          {
            labelHtml: "مقر مزود الإنترنت التقريبي (ليس موقع الجهاز)",
            valueHtml: `<a href="${escapeHtml(t.geoMapsUrl)}" target="_blank" rel="noopener noreferrer" style="color:#94a3b8;text-decoration:underline;">${escapeHtml(t.geoSummary)} ↗</a>`,
          },
        ]
      : []),
    { labelHtml: bdiLtr("User-Agent"), valueHtml: bdiLtr(t.userAgent.slice(0, 220)) },
    {
      labelHtml: bdiLtr("Client Hints"),
      valueHtml: bdiLtr(`Platform: ${t.secChUaPlatform} | Mobile: ${t.secChUaMobile} | UA: ${t.secChUa}`),
    },
    { labelHtml: `اللغة (${bdiLtr("Accept-Language")})`, valueHtml: bdiLtr(t.acceptLanguage) },
    { labelHtml: `المرجع (${bdiLtr("Referer")})`, valueHtml: bdiLtr(t.referer) },
    { labelHtml: bdiLtr("Vercel Request ID"), valueHtml: bdiLtr(t.vercelId) },
  ];

  const techRowsHtml = techRows
    .map(
      (r) => `
      <tr>
        <td style="padding:6px 10px;border-bottom:1px solid #1a1f2b;color:#9ca3af;font-size:10px;font-weight:700;width:36%;vertical-align:top;">${r.labelHtml}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #1a1f2b;color:#cbd5e1;font-size:10px;font-family:monospace,sans-serif;word-break:break-all;">${r.valueHtml}</td>
      </tr>`
    )
    .join("");

  return `
  ${clientGpsBlock}
  ${ipGeoBlock}
  <div style="margin-top:14px;border-radius:12px;border:1px solid #1f2430;background:#07090e;overflow:hidden;">
    <div style="padding:8px 12px;background:#0f1420;border-bottom:1px solid #1f2430;font-size:10px;font-weight:800;color:#94a3b8;">
      🛡️ التفاصيل التقنية للطلب (${bdiLtr("Server Request Telemetry")})
    </div>
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
      ${techRowsHtml}
    </table>
  </div>`;
}
