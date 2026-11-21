// Instagram's Graph API rejects non-JPEG images with error 9004 ("Only photo
// or video can be accepted as media type"): JPEG is the only image format it
// accepts for published posts. Google serves Drive files in their original
// format (e.g. PNG screenshots) unless asked to re-encode: on
// googleusercontent URLs the `-rj` image param makes Google transcode the
// image to JPEG server-side (verified: `=w1080` → image/png 1.19MB;
// `=w1080-rj` → image/jpeg 310KB). For drive.google.com/uc?id=... targets we
// rewrite to the equivalent lh3.googleusercontent.com/d/<id>=rj form.
//
// Beyond JPEG enforcement this handler buffers responses so Instagram's media
// fetcher always gets an explicit Content-Length (streamed responses are
// chunked), answers HEAD without a body, and always clears its fetch timeout.

export default async function handler(req) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const url = new URL(req.url);
    const target = url.searchParams.get("url");
    console.log({ url });

    if (!target) {
      return new Response("Missing url param", { status: 400 });
    }

    if (!target.startsWith("https://")) {
      return new Response("Invalid URL", { status: 400 });
    }

    // 🔒 Restrict allowed hosts (important)
    const allowedHosts = ["lh3.googleusercontent.com", "drive.google.com"];

    const targetUrl = new URL(target);

    if (!allowedHosts.includes(targetUrl.hostname)) {
      return new Response("Forbidden host", { status: 403 });
    }

    // Fetch original image
    let upstream = await fetch(target, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
    });

    if (!upstream.ok) {
      return new Response(`Upstream error: ${upstream.status}`, {
        status: 502,
      });
    }

    let contentType = upstream.headers.get("content-type") || "image/jpeg";

    // Only allow image/video
    if (!contentType.startsWith("image/") && !contentType.startsWith("video/")) {
      return new Response("Unsupported media type", { status: 415 });
    }

    // Non-JPEG images: ask Google to re-encode to JPEG instead of serving the
    // original bytes (Instagram rejects PNG/WebP with error 9004). Fall back
    // to the original response if the re-encode request fails.
    if (contentType.startsWith("image/") && contentType !== "image/jpeg") {
      const jpegUrl = jpegReencodedUrl(upstream.url || target);
      if (jpegUrl) {
        try {
          const reencoded = await fetch(jpegUrl, {
            method: "GET",
            redirect: "follow",
            signal: controller.signal,
          });
          const reencodedType = reencoded.headers.get("content-type") || "";
          if (reencoded.ok && reencodedType.startsWith("image/")) {
            upstream = reencoded;
            contentType = reencodedType;
          }
        } catch {
          // keep original response
        }
      }
    }

    // Buffer so we can send an explicit Content-Length (chunked responses get
    // rejected by Instagram's media fetcher) and answer HEAD with headers only.
    const body = await upstream.arrayBuffer();

    const headers = {
      "Content-Type": contentType,

      // Cachebusting must stay possible: a poisoned edge entry (e.g. a PNG
      // served before the JPEG fix) must be evictable, and Meta's fetcher
      // caches by URL — immutable URLs can never heal. One hour is plenty
      // for CDN offload; Google is the origin and re-encodes per fetch.
      "Cache-Control": "public, max-age=3600",

      // optional
      "Access-Control-Allow-Origin": "*",
      "Content-Length": String(body.byteLength),
    };

    if (req.method === "HEAD") {
      return new Response(null, { status: 200, headers });
    }

    // 🚀 Return normalized response
    return new Response(body, {
      status: 200,
      headers,
    });
  } catch (err) {
    console.error("google-drive-proxy error:", err);
    return new Response("Proxy error", { status: 500 });
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * URL that asks Google to re-encode an image to JPEG.
 * - googleusercontent URLs: append `-rj` to the existing `=` image params
 *   (`=w1080` → `=w1080-rj`), or `=rj` when the URL has none.
 * - drive.google.com and drive.usercontent.google.com URLs: take the Drive
 *   file id and rewrite to `lh3.googleusercontent.com/d/<id>=rj`.
 * Returns null when no re-encode form exists (already JPEG-ordered, no id).
 */
function jpegReencodedUrl(finalUrl) {
  try {
    const u = new URL(finalUrl);

    if (u.hostname === "drive.google.com" || u.hostname === "drive.usercontent.google.com" || u.hostname.endsWith(".drive.usercontent.google.com")) {
      const id = u.searchParams.get("id");
      return id ? `https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=rj` : null;
    }

    if (!u.hostname.endsWith(".googleusercontent.com")) return null;

    const last = u.pathname.split("/").pop() || "";
    const eq = last.indexOf("=");
    if (eq === -1) return `${u.origin}${u.pathname}=rj`;
    if (last.slice(eq).includes("-rj")) return null; // already JPEG-ordered
    return `${u.origin}${u.pathname}-rj`;
  } catch {
    return null;
  }
}

export const config = {
  runtime: "edge",
};
