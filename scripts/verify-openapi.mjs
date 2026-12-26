#!/usr/bin/env node
/**
 * Verifies openapi.yaml against four dimensions:
 *   (default)      structural validity of the OpenAPI 3.1 document
 *   --contract     the spec records the code contract (paths, presence-only
 *                  params, error shape, cache semantics, HTML routes excluded)
 *   --live         live production responses satisfy the documented schemas
 *   --docs         README.md / llms.txt discovery guidance is in place
 *
 * Exits nonzero and reports on the first violated assertion of a mode.
 * Prints a success-only marker after all assertions of the mode pass.
 */
import fs from "node:fs/promises";
import { deepStrictEqual } from "node:assert/strict";
import { parse } from "yaml";

const SPEC_PATH = new URL("../openapi.yaml", import.meta.url);
const README_PATH = new URL("../README.md", import.meta.url);
const LLMS_PATH = new URL("../llms.txt", import.meta.url);
const BASE = "https://eventos.trasla.com.ar";

// The 23 keys evidenced on every production record (22 named + the "" artifact).
const EVENT_KEYS = [
  "id", "updatedAt", "startsAt", "endsAt", "activity", "province", "locality",
  "title", "description", "phone", "place", "images", "location", "instagram",
  "spotify", "youtube", "form", "tickets", "link", "slug", "linkToEvent",
  "shareRideDestination", "",
];

class Failure extends Error {}

function assert(cond, msg) {
  if (!cond) throw new Failure(msg);
}

async function loadSpec() {
  const raw = await fs.readFile(SPEC_PATH, "utf8");
  return parse(raw);
}

/* ---------- structural mode ---------- */

function verifyStructure(doc) {
  assert(doc, "document is empty");
  assert(typeof doc.openapi === "string" && doc.openapi.startsWith("3.1"), `openapi field must be 3.1.x, got ${JSON.stringify(doc.openapi)}`);
  assert(doc.info?.title === "Trasla Eventos JSON API", "info.title missing");
  assert(typeof doc.info?.version === "string", "info.version missing");
  assert(doc.servers?.[0]?.url === BASE, `servers[0].url must be ${BASE}`);
  assert(doc.paths, "paths missing");

  const expectedPaths = ["/api/v1/events", "/data/events.json", "/data/events-all.json"];
  deepStrictEqual(Object.keys(doc.paths).sort(), [...expectedPaths].sort(), "paths must be exactly the three JSON operations");

  for (const p of expectedPaths) {
    const op = doc.paths[p]?.get;
    assert(op, `${p} must document GET`);
    assert(op.responses?.["200"]?.content?.["application/json"]?.schema, `${p} 200 must declare application/json schema`);
    assert(op.tags?.length, `${p} GET must carry a tag`);
    assert(typeof op.summary === "string" && op.summary.length > 0, `${p} GET must have a summary`);
  }

  const event = doc.components?.schemas?.Event;
  assert(event, "components.schemas.Event missing");
  deepStrictEqual(
    Object.keys(event.properties ?? {}).sort(),
    [...EVENT_KEYS].map((k) => (k === "" ? "" : k)).sort(),
    "Event properties must match the evidenced key set exactly",
  );
  for (const k of EVENT_KEYS) {
    assert(event.properties[k], `Event must define property ${JSON.stringify(k)}`);
  }
  assert(event.additionalProperties === false, "Event must set additionalProperties: false");
  for (const k of EVENT_KEYS) {
    assert((event.required ?? []).includes(k), `Event.required must include ${JSON.stringify(k)}`);
  }
  assert(doc.components.schemas.ErrorResponse, "components.schemas.ErrorResponse missing");
  console.log("openapi verification passed");
}

/* ---------- contract mode ---------- */

function verifyContract(doc) {
  const desc = doc.info.description ?? "";
  assert(/no single-event\s+JSON endpoint/i.test(desc), "info.description must state there is no single-event JSON endpoint");
  assert(/HTML/.test(desc) && /\/e\/\{slug\}/.test(desc), "info.description must mention the HTML page routes as out of scope");
  assert(/CORS/i.test(desc), "info.description must note the CORS situation");

  const list = doc.paths["/api/v1/events"].get;
  const params = list.parameters ?? [];
  for (const name of ["includePast", "forceFresh"]) {
    const param = params.find((p) => p.in === "query" && p.name === name);
    assert(param, `GET /api/v1/events must document query param ${name}`);
    assert(param.allowEmptyValue === true, `${name} must declare allowEmptyValue (presence-only param)`);
    assert(param.required === false, `${name} must be optional`);
    assert(/presence/i.test(param.description), `${name} description must state the presence-only semantics`);
  }
  const extraParams = params.filter((p) => !["includePast", "forceFresh"].includes(p.name));
  assert(extraParams.length === 0, "no other query params are implemented; spec must not invent any");

  const r200 = list.responses["200"];
  assert(r200.headers?.["Cache-Control"], "200 response must document Cache-Control semantics");
  const items = r200.content["application/json"].schema;
  assert(items.type === "array" && items.items?.$ref === "#/components/schemas/Event", "200 schema must be an array of Event");
  assert(Object.keys(r200.content["application/json"].examples ?? {}).length >= 2, "200 must carry realistic examples");
  const r500 = list.responses["500"];
  assert(r500, "GET /api/v1/events must document the 500 response");
  assert(r500.content["application/json"].schema.$ref === "#/components/schemas/ErrorResponse", "500 must reference ErrorResponse");

  const err = doc.components.schemas.ErrorResponse;
  assert(err.properties?.error?.type === "string", "ErrorResponse.error must be a string");

  for (const p of ["/data/events.json", "/data/events-all.json"]) {
    const op = doc.paths[p].get;
    const r = op.responses["200"];
    assert(r.headers?.["Access-Control-Allow-Origin"], `${p} must document Access-Control-Allow-Origin`);
    assert(r.content["application/json"].schema.items?.$ref === "#/components/schemas/Event", `${p} must return Events`);
    assert(/build/i.test(op.description), `${p} must state it is a build-time snapshot`);
  }

  for (const p of Object.keys(doc.paths)) {
    assert(!p.includes("/e/") && !p.startsWith("/eventos-") && !p.startsWith("/lugar/"), `HTML route leaked into operations: ${p}`);
    assert(Object.keys(doc.paths[p]).every((m) => m === "get" || m === "parameters"), `only GET is documented on ${p}`);
  }

  // schema facets used by the live validator must exist
  const ev = doc.components.schemas.Event.properties;
  assert(typeof ev.id.pattern === "string", "id must carry a UUID pattern");
  assert(typeof ev.startsAt.pattern === "string" && typeof ev.updatedAt.pattern === "string", "dates must carry ISO-8601 patterns");
  assert(Array.isArray(ev.endsAt.anyOf), "endsAt must allow ISO date or empty string");
  assert(Array.isArray(ev.phone.oneOf) && ev.phone.oneOf.length === 2, "phone must be string|number");
  assert(ev[""].const === "", `the "" artifact property must be const ""`);
  console.log("contract verification passed");
}

/* ---------- schema-facet validator for live data ---------- */

function matchesFacets(value, schema, path, errors) {
  if (schema.$ref) return; // resolved by caller
  if (schema.oneOf) {
    const ok = schema.oneOf.some((s) => {
      const errs = [];
      matchesFacets(value, s, path, errs);
      return errs.length === 0;
    });
    if (!ok) errors.push(`${path}: value ${JSON.stringify(value)} matches none of oneOf`);
    return;
  }
  if (schema.anyOf) {
    const ok = schema.anyOf.some((s) => {
      const errs = [];
      matchesFacets(value, s, path, errs);
      return errs.length === 0;
    });
    if (!ok) errors.push(`${path}: value ${JSON.stringify(value)} matches none of anyOf`);
    return;
  }
  if (schema.const !== undefined) {
    if (value !== schema.const) errors.push(`${path}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
    return;
  }
  switch (schema.type) {
    case "string":
      if (typeof value !== "string") { errors.push(`${path}: expected string, got ${typeof value}`); return; }
      if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
        errors.push(`${path}: ${JSON.stringify(value)} fails pattern ${schema.pattern}`);
      }
      return;
    case "number":
      if (typeof value !== "number") errors.push(`${path}: expected number, got ${typeof value}`);
      return;
    case "boolean":
      if (typeof value !== "boolean") errors.push(`${path}: expected boolean, got ${typeof value}`);
      return;
    case "array":
      if (!Array.isArray(value)) errors.push(`${path}: expected array`);
      return;
    default:
      return;
  }
}

function validateEvents(events, eventSchema, label) {
  assert(Array.isArray(events), `${label}: response is not an array`);
  assert(events.length > 0, `${label}: empty array`);
  const required = eventSchema.required ?? [];
  const props = eventSchema.properties ?? {};
  let checked = 0;
  events.forEach((record, i) => {
    if (typeof record !== "object" || record === null || Array.isArray(record)) {
      throw new Failure(`${label}[${i}]: record is not an object`);
    }
    for (const k of required) {
      if (!(k in record)) throw new Failure(`${label}[${i}]: missing required key ${JSON.stringify(k)}`);
    }
    if (eventSchema.additionalProperties === false) {
      for (const k of Object.keys(record)) {
        if (!(k in props)) throw new Failure(`${label}[${i}]: unexpected key ${JSON.stringify(k)}`);
      }
    }
    const errors = [];
    for (const [k, schema] of Object.entries(props)) {
      if (k in record) matchesFacets(record[k], schema, `${label}[${i}].${k}`, errors);
    }
    if (errors.length) throw new Failure(errors.slice(0, 5).join("; "));
    if (record.linkToEvent !== `${BASE}/e/${record.slug}`) {
      throw new Failure(`${label}[${i}]: linkToEvent does not match https://eventos.trasla.com.ar/e/{slug}`);
    }
    checked++;
  });
  return checked;
}

/* ---------- live mode ---------- */

async function verifyLive(doc) {
  const eventSchema = doc.components.schemas.Event;

  const res = await fetch(`${BASE}/api/v1/events`);
  assert(res.status === 200, `live /api/v1/events returned HTTP ${res.status}`);
  assert((res.headers.get("content-type") ?? "").includes("application/json"), "live content-type must be application/json");
  const cc = res.headers.get("cache-control") ?? "";
  assert(/public|no-store/i.test(cc), `live Cache-Control "${cc}" matches neither documented branch`);
  const upcoming = await res.json();
  const nUpcoming = validateEvents(upcoming, eventSchema, "live /api/v1/events");

  const resAll = await fetch(`${BASE}/api/v1/events?includePast=true`);
  assert(resAll.status === 200, `live includePast returned HTTP ${resAll.status}`);
  const all = await resAll.json();
  const nAll = validateEvents(all, eventSchema, "live includePast");
  assert(nAll > nUpcoming, `includePast must yield more events than the default (all=${nAll}, upcoming=${nUpcoming})`);

  for (const [path, minAll] of [["/data/events.json", 1], ["/data/events-all.json", 1]]) {
    const r = await fetch(`${BASE}${path}`);
    assert(r.status === 200, `live ${path} returned HTTP ${r.status}`);
    assert(r.headers.get("access-control-allow-origin") === "*", `${path} must send Access-Control-Allow-Origin: *`);
    assert((r.headers.get("content-type") ?? "").includes("application/json"), `${path} content-type must be application/json`);
    const events = await r.json();
    validateEvents(events, eventSchema, `live ${path}`);
    assert(events.length >= minAll, `${path} unexpectedly empty`);
  }

  console.log(`live verification passed (${nUpcoming} upcoming, ${nAll} all, snapshots validated)`);
}

/* ---------- docs mode ---------- */

async function verifyDocs() {
  const readme = await fs.readFile(README_PATH, "utf8");
  const llms = await fs.readFile(LLMS_PATH, "utf8");
  for (const needle of [
    "https://eventos.trasla.com.ar/api/v1/events",
    "openapi.yaml",
    "includePast",
    "forceFresh",
    "/data/events.json",
    "Contract notes",
    "https://eventos.trasla.com.ar/openapi.yaml",
  ]) {
    assert(readme.includes(needle), `README.md must mention ${JSON.stringify(needle)}`);
  }
  for (const needle of ["/api/v1/events", "openapi.yaml"]) {
    assert(llms.includes(needle), `llms.txt must mention ${JSON.stringify(needle)}`);
  }
  console.log("docs verification passed");
}

/* ---------- entry ---------- */

const mode = process.argv[2] ?? "";
try {
  const doc = await loadSpec();
  if (mode === "") await verifyStructure(doc);
  else if (mode === "--contract") verifyContract(doc);
  else if (mode === "--live") await verifyLive(doc);
  else if (mode === "--docs") await verifyDocs();
  else {
    console.error(`unknown mode ${mode}; use (none), --contract, --live, --docs`);
    process.exit(2);
  }
} catch (err) {
  if (err instanceof Failure) {
    console.error(`verification failed: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
