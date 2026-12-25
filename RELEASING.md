# Releasing SofraOS

## Versioning Rule
- `"version"` in `package.json` is the **only** source of truth for the displayed app version (`vX.Y.Z`).
- `prebuild` runs `scripts/generate-version.mjs` to emit `public/version.json` (`{ version, sha, builtAt }`), and `next.config.ts` injects `NEXT_PUBLIC_APP_VERSION` and `NEXT_PUBLIC_BUILD_SHA`.
- Only bump `"version"` in `package.json` when you want internal screens (`/dashboard`, `/pos`, `/kds`, `/queue`, `/admin`) to show the update badge.

## Pre-Launch Workflow
- Push directly to `main` (Vercel Production deploys automatically).

## Post-Launch Workflow
1. Develop and merge features into `staging` and push `origin staging`.
2. Verify the **Vercel Preview** deployment for `staging`.
3. Bump `"version"` in `package.json`, commit, merge `staging` -> `main`, and tag:
   ```bash
   git tag -a vX.Y.Z -m "release: vX.Y.Z"
   git push origin main --tags
   ```

## Additive-Only SQL Rule
- Never `DROP` or rename existing tables/columns in `supabase/schema.sql` once live.
- Use only additive migrations (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`).
