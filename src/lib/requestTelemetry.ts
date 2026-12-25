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

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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

export function renderTelemetryEmailBlockHtml(t: RequestTelemetry): string {
  const rows: Array<{ label: string; valueHtml: string }> = [
    { label: "عنوان IP", valueHtml: escapeHtml(t.ip) },
    { label: "الموقع التقريبي (IP)", valueHtml: escapeHtml(t.geoSummary) },
    ...(t.geoMapsUrl
      ? [
          {
            label: "خريطة الموقع التقريبي",
            valueHtml: `<a href="${escapeHtml(t.geoMapsUrl)}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;text-decoration:underline;">فتح على Google Maps</a> <span style="color:#fbbf24;font-size:11px;">(تقريبي حسب IP — ليس موقعاً دقيقاً بالشارع)</span>`,
          },
        ]
      : []),
    { label: "الوقت (القاهرة)", valueHtml: escapeHtml(t.cairoTime) },
    { label: "الوقت (UTC ISO)", valueHtml: escapeHtml(t.utcIso) },
    { label: "المسار والطريقة", valueHtml: escapeHtml(`${t.method} ${t.route}`) },
    { label: "الجهاز والمتصفح", valueHtml: escapeHtml(t.deviceSummary) },
    { label: "User-Agent", valueHtml: escapeHtml(t.userAgent.slice(0, 220)) },
    {
      label: "Client Hints",
      valueHtml: escapeHtml(
        `Platform: ${t.secChUaPlatform} | Mobile: ${t.secChUaMobile} | UA: ${t.secChUa}`
      ),
    },
    { label: "اللغة (Accept-Language)", valueHtml: escapeHtml(t.acceptLanguage) },
    { label: "المرجع (Referer)", valueHtml: escapeHtml(t.referer) },
    { label: "Vercel Request ID", valueHtml: escapeHtml(t.vercelId) },
  ];

  const rowsHtml = rows
    .map(
      (r) => `
      <tr>
        <td style="padding:7px 10px;border-bottom:1px solid #1f2430;color:#9ca3af;font-size:11px;font-weight:700;width:34%;vertical-align:top;">${escapeHtml(r.label)}</td>
        <td style="padding:7px 10px;border-bottom:1px solid #1f2430;color:#e4e4e7;font-size:11px;font-family:monospace,sans-serif;word-break:break-word;">${r.valueHtml}</td>
      </tr>`
    )
    .join("");

  return `
  <div style="margin-top:16px;border-radius:12px;border:1px solid #1f2430;background:#07090e;overflow:hidden;">
    <div style="padding:9px 12px;background:#111622;border-bottom:1px solid #1f2430;font-size:11px;font-weight:800;color:#93c5fd;">
      🛡️ بيانات الطلب التقنية (Server Request Telemetry)
    </div>
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
      ${rowsHtml}
    </table>
  </div>`;
}
