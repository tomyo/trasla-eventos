# trasla-eventos

Public agenda of events for the Valle de Traslasierra (Córdoba, Argentina): [eventos.trasla.com.ar](https://eventos.trasla.com.ar/). Event data is edited in a [public Google Sheet](https://docs.google.com/spreadsheets/d/18lo82wtHkR4qUEvEl5XeWIKbCSNxN_bgJwmDHRUXSog/) and served as JSON.

## Public JSON API

The machine-readable data is documented in [`openapi.yaml`](openapi.yaml) (OpenAPI 3.1, also served at [https://eventos.trasla.com.ar/openapi.yaml](https://eventos.trasla.com.ar/openapi.yaml)). Browse it with Swagger UI at [https://eventos.trasla.com.ar/api/docs](https://eventos.trasla.com.ar/api/docs) (also at `/docs`).

### Endpoints

- `GET https://eventos.trasla.com.ar/api/v1/events` — JSON array of upcoming events, computed live from the sheet on each request (edge-cached, ~5 min).
  - `?includePast` — also include past events (switches to the all-events source; live: ~5,100 records vs ~60 upcoming).
  - `?forceFresh` — respond with `Cache-Control: no-store` instead of the default edge cache semantics.
- `GET https://eventos.trasla.com.ar/data/events.json` — build-time snapshot of upcoming events, served as a static file with `Access-Control-Allow-Origin: *` (the CORS-friendly read).
- `GET https://eventos.trasla.com.ar/data/events-all.json` — build-time snapshot of all events, including past.

Snapshot files are refreshed only when the site is redeployed; use `/api/v1/events` for live data.

### Contract notes

Read [`openapi.yaml`](openapi.yaml) for the full schema; in short:

- `includePast` and `forceFresh` are **presence-only**: the value is ignored, their mere presence activates the behavior (`?includePast=false` still includes past events).
- There is **no single-event JSON endpoint**. `/e/{slug}`, `/eventos-hoy/`, `/eventos-esta-semana/`, `/eventos-este-mes/` and `/lugar/{locality}/` are HTML pages.
- `phone` is a string or a number depending on how the cell was entered.
- Every event object carries a stray `""` key (always `""`) from an empty trailing sheet column — tolerate and ignore it.
- Dates are ISO 8601 UTC instants (`endsAt` may be `""`); `images` is one comma-separated string of Drive URLs.
- `GET /api/v1/events` intentionally sends no CORS headers (it's the expensive, sheet-backed path): public/cross-origin consumers should fetch the static, CORS-open `/data/*.json` snapshots instead. If a third-party app later needs live cross-origin reads, the plan is a per-domain CORS allowlist on this endpoint — not `*`.
- Server errors return HTTP 500 with `{"error": "<message>"}`.

## Development

```sh
npm install
npm run build   # build:css + build:static (exports snapshots, copies site to dist/)
npm test        # node --test tests/*.test.js
node scripts/verify-openapi.mjs [--contract|--live|--docs]   # openapi.yaml checks
```
