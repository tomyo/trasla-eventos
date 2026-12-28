# PLAN — OpenAPI documentation (solo)

Goal: document the existing public JSON events API accurately (implementation-derived, no contract changes), serve the spec from the production static deployment, and leave discovery guidance.

## Deliverables

| item | artifact | gate |
|------|----------|------|
| OpenAPI 3.1 spec (root, copied to dist by build) | `openapi.yaml` | G1, G2, G3 |
| Verifier (YAML parse via `yaml` devDep, no lockfile added) | `scripts/verify-openapi.mjs` | G1–G4 |
| Usage/discovery docs | `README.md`, `llms.txt` | G4 |
| Ledger | `GATES.md` | G0 |

## Contract facts (verified from code + 5,237 live records, 2026-12-26)

- `GET /api/v1/events` — `api/v1/events.js`, Vercel edge runtime; returns `JSON.stringify(getSheetData(...))`.
- `includePast` / `forceFresh` are **presence-only** (`url.searchParams.has(...)`); the value is ignored — `includePast=false` still includes past events.
- `includePast` switches source gid: all-events sheet (live: 5,173 records) vs upcoming sheet (live: 64).
- `forceFresh` → `Cache-Control: no-store`; default → `public, s-maxage=300, stale-while-revalidate=2700`. Live: Vercel exposes only `cache-control: public` (it consumes s-maxage/SWR internally; `age`/`x-vercel-cache: STALE` observed). `no-store` passes through live.
- Status codes: 200 `application/json` array; 500 `{"error": <message>}` (code-defined, `api/v1/events.js` catch).
- No CORS headers on `/api/v1/events` — INTENTIONAL (owner-confirmed: live endpoint is expensive; public consumers fetch the static `/data/*.json` snapshots; future per-domain allowlist if ever needed). No method restriction in the handler (GET documented only).
- Event object: 23 keys on every live record (22 named + the `""` artifact) — `id` (UUID), `updatedAt`/`startsAt`/`endsAt` (ISO 8601 UTC, `endsAt` may be `""`), `title`, `description`, `activity` (Evento/Taller/Charla/Convocatoria observed), `province` (may be `""`), `locality`, `phone` (string **or** number), `place`, `images` (comma-separated Drive URLs in one string), `location`, `instagram`, `spotify`, `youtube`, `form`, `tickets`, `link`, `slug` (lowercase, ends with 8 hex chars; 1 outlier lacks separator hyphen), `linkToEvent` (`https://eventos.trasla.com.ar/e/{slug}`), `shareRideDestination`, and `""` (always `""` — empty trailing sheet column).
- `getSheetData` conversion rules (`api/shared/lib/get-events.js`): `true`/`false` strings → booleans, numeric cells pass through as numbers, `Date(y,m,d[,h[,m[,s]]])` cells → ISO string at UTC−3, values trimmed, all-empty rows dropped, rows keyed by sheet headers.
- No single-event JSON endpoint: `/e/{slug}` and `/eventos-{when}/` (and `/lugar/{locality}/`) are HTML routes — excluded from operations.
- Static snapshots `GET /data/events.json` (upcoming) and `GET /data/events-all.json` (all) — build-time exports (`scripts/build-static.js exportApiData`), live-verified: `application/json; charset=utf-8`, `Access-Control-Allow-Origin: *`, `Cache-Control: public, s-maxage=3600, stale-while-revalidate=7200`; same event array shape.
- Deployment: `scripts/build-static.js` copies all root files (except `node_modules tests scripts dist api gas worktrees` and dot-files) into `dist/`, so a root `openapi.yaml` is served at `/openapi.yaml` with no `vercel.json` changes (catch-all gives it `Cache-Control: no-cache` — fine for a spec file).

## Contract notes to record, not fix

Presence-only params; `phone` string|number; `""` key artifact; no CORS on `/api/v1/events` (intentional — public consumers use the static snapshots); 500 leaks internal error message; handler doesn't restrict HTTP methods; Vercel rewrites the default cache header; one slug without separator hyphen; nothing in code guarantees all keys (rows shorter than headers yield dropped keys), though every live record has all 23.

## Status — COMPLETE (2026-12-26)

Shipped in commit `948dec1` ("docs: OpenAPI 3.1 spec for the public JSON events API", 7 files, +805/−2, tree clean). Gate ledger: `GATES.md: 8 gates — ALL MET`.

Evidence:
- G1/G2: `openapi verification passed` + `contract verification passed` (`scripts/verify-openapi.mjs`).
- G3: `live verification passed (64 upcoming, 5173 all, snapshots validated)` — every production record validated against the spec's own schema facets.
- G4 docs, G5 tests (`pass 18 / fail 0`), G6 build (`dist/openapi.yaml` present), G7 clean tree: all passed; stamps recorded in GATES.md.
- Build-time `legacy.css`/`publicar-evento/legacy.css` formatter drift was reverted to keep the commit scoped; expect those diffs to reappear on any local `npm run build`.

Open item — DONE (2026-12-26, post-deploy verified): pushed via SSH (`ad7e02d..3ab474c main -> main`; HTTPS push fails — gh token expired, use SSH). Production serves `GET /openapi.yaml` → 200, `text/yaml; charset=utf-8`, `access-control-allow-origin: *`. `verify-openapi.mjs --live` passed (64 upcoming, 5173 all, snapshots validated); `/llms.txt` links the spec. Task fully closed.

Unresolved contract gaps (documented as-is in openapi.yaml, deliberately not "fixed"): no CORS headers on `/api/v1/events` — intentional per owner (use `/data/*.json` snapshots; future per-domain allowlist for advanced consumers); 500 bodies leak the internal error message; handler doesn't restrict HTTP methods (GET documented only); Vercel exposes only `cache-control: public` to clients for the default branch; code does not guarantee all 23 keys on short sheet rows (all live records have them — consumers should still read defensively).
