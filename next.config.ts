import type { NextConfig } from "next";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function resolveAppVersion(): { version: string; sha: string } {
  let version = "1.0.0";
  try {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as {
      version?: string;
    };
    if (pkg.version) version = pkg.version;
  } catch {
    // fallback
  }

  let sha = (process.env.VERCEL_GIT_COMMIT_SHA || "").trim().slice(0, 7);
  if (!sha) {
    try {
      sha = execSync("git rev-parse --short HEAD", {
        stdio: ["ignore", "pipe", "ignore"],
      })
        .toString("utf8")
        .trim();
    } catch {
      sha = "local";
    }
  }

  return { version, sha: sha || "local" };
}

const { version: APP_VERSION, sha: BUILD_SHA } = resolveAppVersion();

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  env: {
    NEXT_PUBLIC_APP_VERSION: APP_VERSION,
    NEXT_PUBLIC_BUILD_SHA: BUILD_SHA,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
