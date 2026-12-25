import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const pkgPath = resolve(root, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const version = pkg.version || "1.7.0";

const runGit = (cmd, fallback) => {
  try {
    return (
      execSync(cmd, {
        cwd: root,
        stdio: ["ignore", "pipe", "ignore"],
      })
        .toString("utf8")
        .trim() || fallback
    );
  } catch {
    return fallback;
  }
};

let sha = (process.env.VERCEL_GIT_COMMIT_SHA || "").trim().slice(0, 7);
if (!sha) {
  sha = runGit("git rev-parse --short HEAD", "local");
}

const isShallow = runGit("git rev-parse --is-shallow-repository", "false") === "true";
const rawCount = Number(runGit("git rev-list --count HEAD", "179"));
const commitCount = !isShallow && Number.isFinite(rawCount) && rawCount > 0 ? rawCount : 179;
const firstCommitDate = !isShallow
  ? runGit("git log --reverse --format=%cs", "2026-12-23").split(/\r?\n/)[0]?.trim() || "2026-12-23"
  : "2026-12-23";
const lastCommitDate = runGit("git log -n 1 --format=%cs", "2026-12-25");

const payload = {
  version,
  sha: sha || "local",
  commitCount,
  firstCommitDate,
  lastCommitDate,
  builtAt: new Date().toISOString(),
};

mkdirSync(resolve(root, "public"), { recursive: true });
writeFileSync(
  resolve(root, "public", "version.json"),
  JSON.stringify(payload, null, 2) + "\n",
  "utf8"
);

console.log(`[version] generated public/version.json -> v${payload.version} (${payload.sha})`);
