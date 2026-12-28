// Serves the Swagger UI page at /api/docs. Static mirror of docs.html (which serves /docs).
// Vercel does not evaluate rewrites for unmatched /api/* paths — the functions layer
// 404s them first — so a serverless function is the only way to serve HTML under /api/.
const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>API de eventos — Documentación OpenAPI</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0/swagger-ui.css" />
  <style>
    body { margin: 0; background: #fafafa; }
    .topbar { padding: 12px 24px; background: #1b5e45; color: #fff; font-family: sans-serif; }
    .topbar a { color: #c8f7e5; }
  </style>
</head>
<body>
  <div class="topbar">
    <strong>API de eventos · trasla.com.ar</strong> —
    <a href="/api/v1/events">endpoint</a> ·
    <a href="/openapi.yaml">openapi.yaml</a> ·
    <a href="/">sitio</a>
  </div>
  <div id="swagger"></div>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0/swagger-ui-bundle.js" crossorigin></script>
  <script>
    window.onload = () => {
      window.ui = SwaggerUIBundle({
        url: "/openapi.yaml",
        dom_id: "#swagger",
        deepLinking: true,
        docExpansion: "list",
      });
    };
  </script>
</body>
</html>`;

export async function GET() {
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
