import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderLocalityPage, renderTimePage, renderEventPage, renderIndexPage } from "../lib/render.js";
import { getUpcomingEventsPublicSheetData, getAllEventsPublicSheetData } from "../lib/get-events.js";
import { localitiesData, slugify, getEventPath, makeCssToHideAbsentLocalitiesInFooter } from "../lib/utils.js";
import { generateSitemaps } from "../lib/sitemap.js";
import { BASE_URL } from "../lib/config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const eventsDir = path.join(distDir, getEventPath(""));

// Default origin for the canonical URLs and OG tags during build
const ORIGIN = process.env.URL || BASE_URL;

async function copyDir(src, dest) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });

  for (let entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else if (entry.isSymbolicLink()) {
      const targetPath = await fs.realpath(srcPath);
      const stats = await fs.stat(targetPath);
      if (stats.isDirectory()) {
        await copyDir(targetPath, destPath);
      } else {
        await fs.copyFile(targetPath, destPath);
      }
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

const DIRS_TO_OMIT_IN_COPY = ["node_modules", "tests", "scripts", "dist", "api", "gas", "worktrees"];
const OMIT_NAMES_STARTING_WITH = ["."];

const isFastMode = process.argv.includes("--fast");
const EVENT_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

async function exportApiData() {
  const DATA_DIR = path.join(distDir, "data");
  const CACHE_UPCOMING_PATH = path.join(DATA_DIR, "events.json");
  const CACHE_ALL_PATH = path.join(DATA_DIR, "events-all.json");

  await fs.mkdir(DATA_DIR, { recursive: true });

  const cacheCutoff = Date.now() - EVENT_CACHE_MAX_AGE_MS;
  const hasFreshCache = isFastMode && (await Promise.all(
    [CACHE_UPCOMING_PATH, CACHE_ALL_PATH].map(async (file) => {
      const stats = await fs.stat(file).catch((err) => {
        if (err.code !== "ENOENT") throw err;
      });
      return stats?.mtimeMs > cacheCutoff;
    }),
  )).every(Boolean);

  let upcomingEvents, events;

  if (hasFreshCache) {
    console.log("⚡ Fast mode: Loading events from cache...");
    upcomingEvents = JSON.parse(await fs.readFile(CACHE_UPCOMING_PATH, "utf-8"));
    events = JSON.parse(await fs.readFile(CACHE_ALL_PATH, "utf-8"));
  } else {
    console.log("Fetching events data for static API export...");
    upcomingEvents = await getUpcomingEventsPublicSheetData();
    events = await getAllEventsPublicSheetData();
  }

  if (!upcomingEvents?.length || !events?.length) {
    throw new Error(`Failed to load events. Upcoming: ${upcomingEvents?.length}, All: ${events?.length}`);
  }

  if (!hasFreshCache) {
    await fs.writeFile(CACHE_UPCOMING_PATH, JSON.stringify(upcomingEvents), "utf-8");
    await fs.writeFile(CACHE_ALL_PATH, JSON.stringify(events), "utf-8");
    console.log("✅ Static API endpoints generated in /data.");
  }

  console.log(`✅ ${upcomingEvents.length} upcoming events ready.`);
  console.log(`✅ ${events.length} total events ready.\n`);

  return { upcomingEvents, events };
}

async function cleanDist() {
  await fs.mkdir(distDir, { recursive: true });
  if (!isFastMode) {
    const distEntries = await fs.readdir(distDir);
    await Promise.all(distEntries.map((entry) => fs.rm(path.join(distDir, entry), { recursive: true, force: true })));
  }
}

async function build({ upcomingEvents, events }) {
  console.log(isFastMode ? "Starting fast static build..." : "Starting static build...");
  // Ensure distDir exists
  await fs.mkdir(distDir, { recursive: true });

  // 1. Copy static assets
  console.log("Copying static files and directories...");
  const entries = await fs.readdir(rootDir, { withFileTypes: true });

  for (const entry of entries) {
    if (DIRS_TO_OMIT_IN_COPY.includes(entry.name)) continue;
    if (OMIT_NAMES_STARTING_WITH.some((prefix) => entry.name.startsWith(prefix))) continue;

    const srcPath = path.join(rootDir, entry.name);
    const destPath = path.join(distDir, entry.name);

    try {
      const stats = await fs.stat(srcPath);
      if (stats.isDirectory()) {
        await copyDir(srcPath, destPath);
      } else {
        await fs.copyFile(srcPath, destPath);
      }
    } catch (e) {
      console.warn(`Could not copy ${entry.name}: ${e.message}`);
    }
  }

  let templateHtml = await fs.readFile(path.join(rootDir, "index.html"), "utf-8");

  const siteHeaderHtml = await fs.readFile(path.join(rootDir, "components/site-header/site-header.html"), "utf-8");
  const siteFooterHtml = await fs.readFile(path.join(rootDir, "components/site-footer/site-footer.html"), "utf-8");

  const siteHeaderCss = await fs.readFile(path.join(rootDir, "components/site-header/site-header.css"), "utf-8");
  const siteFooterCss = await fs.readFile(path.join(rootDir, "components/site-footer/site-footer.css"), "utf-8");
  const eventEntryCss = await fs.readFile(path.join(rootDir, "components/event-entry/event-entry.css"), "utf-8");
  const horizontalCarouselCss = await fs.readFile(
    path.join(rootDir, "components/horizontal-carousel/horizontal-carousel.css"),
    "utf-8",
  );

  const activeLocalities = [...new Set(upcomingEvents.map((event) => event.locality))];
  const hideLocalitiesCss = makeCssToHideAbsentLocalitiesInFooter(activeLocalities);

  let baseCss = await fs.readFile(path.join(rootDir, "base.css"), "utf-8");
  baseCss += "\n\n/* Hiding absent localities from footer */\n" + hideLocalitiesCss + "\n";

  // Inject their CSS inline into the head
  templateHtml = templateHtml.replace(
    /<link[^>]+rel="stylesheet"[^>]+href="\/base.css"[^>]*\/>/i,
    `<style id="base-style">\n${baseCss}\n</style>`,
  );

  templateHtml = templateHtml.replace(
    /<\/head>/i,
    /*html*/ `
    <style id="site-header-style">${siteHeaderCss}</style>
    <style id="site-footer-style">${siteFooterCss}</style>
    <style id="event-entry-style">${eventEntryCss}</style>
    <style id="horizontal-carousel-style">${horizontalCarouselCss}</style>
    </head>`,
  );

  // Inject Header and Footer into the template HTML directly
  templateHtml = templateHtml.replace(/<site-header>.*?<\/site-header>/is, `<site-header>\n${siteHeaderHtml}\n</site-header>`);
  templateHtml = templateHtml.replace(/<site-footer>.*?<\/site-footer>/is, `<site-footer>\n${siteFooterHtml}\n</site-footer>`);

  // 2. Render main index page
  console.log("Rendering index.html...");
  try {
    const indexHtml = renderIndexPage(upcomingEvents, templateHtml, ORIGIN);
    await fs.writeFile(path.join(distDir, "index.html"), indexHtml, "utf-8");
    console.log("✅ index.html rendered.");
  } catch (e) {
    console.error("Error rendering index.html:", e);
  }

  // 4. Render locality pages
  console.log("Rendering locality pages...");
  for (const localityData of localitiesData) {
    const locality = localityData.locality;
    const province = localityData.province;

    try {
      const html = renderLocalityPage(locality, province, upcomingEvents, templateHtml, ORIGIN);
      const outDir = path.join(distDir, "lugar", slugify(locality));
      await fs.mkdir(outDir, { recursive: true });
      await fs.writeFile(path.join(outDir, "index.html"), html, "utf-8");
    } catch (e) {
      console.error(`Error rendering locality ${locality}:`, e);
    }
  }
  console.log("✅ Locality pages rendered.");

  // 5. Render time pages
  console.log("Rendering time pages...");
  for (const when of ["hoy", "esta-semana", "este-mes"]) {
    try {
      const html = renderTimePage(when, upcomingEvents, templateHtml, ORIGIN);
      const outDir = path.join(distDir, `eventos-${when}`);
      await fs.mkdir(outDir, { recursive: true });
      await fs.writeFile(path.join(outDir, "index.html"), html, "utf-8");
    } catch (e) {
      console.error(`Error rendering time page ${when}:`, e);
    }
  }
  console.log("✅ Time pages rendered.");

  // 6. Render event pages
  console.log("Rendering event pages...");
  for (const event of events) {
    try {
      const html = renderEventPage(event, templateHtml, ORIGIN);
      await fs.mkdir(eventsDir, { recursive: true });
      await fs.writeFile(path.join(eventsDir, `${event.slug}.html`), html, "utf-8");
    } catch (e) {
      console.error(`Error rendering event page ${event.slug}:`, e);
    }
  }
  console.log("✅ Event pages rendered.");

  // 7. Generate sitemaps
  console.log("Generating sitemaps...");
  try {
    const { sitemapIndex, mainXml, upcomingEventsXml } = generateSitemaps(upcomingEvents, events, ORIGIN);
    const sitemapsDir = path.join(distDir, "sitemaps");
    await fs.mkdir(sitemapsDir, { recursive: true });

    await fs.writeFile(path.join(distDir, "sitemap.xml"), sitemapIndex, "utf-8");
    await fs.writeFile(path.join(sitemapsDir, "main.xml"), mainXml, "utf-8");
    await fs.writeFile(path.join(sitemapsDir, "upcoming-events.xml"), upcomingEventsXml, "utf-8");
    // TODO: make past events available to crawlers when this part is fully static-generated.
    console.log("✅ Sitemaps generated (index, main, upcoming).");
  } catch (e) {
    console.error("Error generating sitemaps:", e);
  }

  console.log("✅ Static build completed successfully.");
}

async function main() {
  try {
    await cleanDist();
    const data = await exportApiData();
    await build(data);
  } catch (err) {
    console.error("Build failed:", err);
    process.exit(1);
  }
}

main();
