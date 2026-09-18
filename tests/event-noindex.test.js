import assert from "node:assert/strict";
import test from "node:test";

import { isPastEvent, renderEventPage } from "../api/shared/lib/render.js";

const now = new Date("2026-08-17T02:00:00Z"); // 23:00 on August 16 in Córdoba
const template = "<!-- START CONTENT_METADATA_BLOCK --><!-- END CONTENT_METADATA_BLOCK --><body></body>";

for (const [label, startsAt, expected] of [
  ["yesterday", "2026-08-15T23:00:00-03:00", true],
  ["earlier today", "2026-08-16T10:00:00-03:00", false],
  ["tomorrow", "2026-08-17T10:00:00-03:00", false],
]) {
  test(`past event classification and robots metadata: ${label}`, () => {
    const event = { startsAt, title: "Evento", description: "Descripción", slug: "evento", images: "" };
    assert.equal(isPastEvent(event, now), expected);
    const html = renderEventPage(event, template, "https://example.com", now);
    assert.equal(html.includes('<meta name="robots" content="noindex, follow" />'), expected);
  });
}

process.env.GOOGLE_SHEET_ID = "test-sheet";
process.env.ALL_EVENTS_GOOGLE_SHEET_GID = "1";
const { default: handler } = await import("../api/events/by-slug/[slug].js");

for (const [label, startsAt, expected] of [
  ["yesterday", "2026-08-15T23:00:00-03:00", true],
  ["earlier today", "2026-08-16T10:00:00-03:00", false],
]) {
  test(`event response keeps robots header, metadata and cache aligned: ${label}`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now });
    const event = { id: "abcdef12", slug: "evento-abcdef12", startsAt, title: "Evento", description: "Descripción", images: "" };
    const table = {
      cols: Object.keys(event).map((label) => ({ label })),
      rows: [{ c: Object.values(event).map((v) => ({ v })) }],
    };
    t.mock.method(globalThis, "fetch", async (url) => {
      if (String(url).includes("docs.google.com")) {
        return new Response(`google.visualization.Query.setResponse(${JSON.stringify({ table })});`);
      }
      return new Response(template);
    });
    const response = await handler(new Request("https://example.com/e/evento-abcdef12"));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-robots-tag"), expected ? "noindex, follow" : null);
    assert.equal((await response.text()).includes('<meta name="robots" content="noindex, follow" />'), expected);
    assert.match(response.headers.get("cache-control"), expected ? /max-age=604800/ : /max-age=86400/);
  });
}
