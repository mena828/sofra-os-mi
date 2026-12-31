import type { OrderType } from "./types";

export interface ScreenUrlOptions {
  slug?: string | null;
  demo?: boolean;
  access?: "pin" | string;
}

/**
 * Builds a canonical screen URL (/pos, /kds, /queue, /dashboard, etc.)
 * preserving tenant `slug`, `demo=1`, and `access=pin` query parameters.
 */
export function buildScreenUrl(path: string, options: ScreenUrlOptions = {}): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const [basePath, existingQuery] = cleanPath.split("?");
  const params = new URLSearchParams(existingQuery || "");

  const cleanSlug = options.slug?.trim();
  if (cleanSlug) {
    params.set("slug", cleanSlug);
  }
  if (options.demo) {
    params.set("demo", "1");
    if (!params.get("slug")) {
      params.set("slug", "nile-grill");
    }
  }
  if (options.access) {
    params.set("access", options.access);
  }

  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export interface OrderTypeMeta {
  type: OrderType;
  labelAr: string;
  labelEn: string;
  shortLabelAr: string;
  icon: string;
  badgeClass: string;
}

/**
 * Maps an OrderType ("dine-in" | "takeaway" | "delivery") to consistent labels,
 * icons, and badge styles across /pos, /kds, and /queue.
 */
export function getOrderTypeMeta(type?: OrderType | string | null): OrderTypeMeta {
  if (type === "dine-in") {
    return {
      type: "dine-in",
      labelAr: "صالة",
      labelEn: "Dine-In",
      shortLabelAr: "صالة",
      icon: "🪑",
      badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    };
  }
  if (type === "takeaway") {
    return {
      type: "takeaway",
      labelAr: "تيك أواي",
      labelEn: "Takeaway",
      shortLabelAr: "تيك أواي",
      icon: "🛍️",
      badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    };
  }
  return {
    type: "delivery",
    labelAr: "دليفري",
    labelEn: "Delivery",
    shortLabelAr: "دليفري",
    icon: "🛵",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  };
}
