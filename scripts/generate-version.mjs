import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const pkgPath = resolve(root, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const version = pkg.version || "1.0.0";

let sha = (process.env.VERCEL_GIT_COMMIT_SHA || "").trim().slice(0, 7);
if (!sha) {
  try {
    sha = execSync("git rev-parse --short HEAD", {
      cwd: root,
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString("utf8")
      .trim();
  } catch {
    sha = "local";
  }
}

const payload = {
  version,
  sha: sha || "local",
  builtAt: new Date().toISOString(),
};

mkdirSync(resolve(root, "public"), { recursive: true });
writeFileSync(
  resolve(root, "public", "version.json"),
  JSON.stringify(payload, null, 2) + "\n",
  "utf8"
);

console.log(`[version] generated public/version.json -> v${payload.version} (${payload.sha})`);
