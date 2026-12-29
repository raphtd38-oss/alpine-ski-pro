const { readFile } = require("node:fs/promises");
const { extname, join } = require("node:path");
const { resource } = require("./security.cjs");

// The menu uses module scripts. Use the same MIME types on every machine,
// independent of Windows file associations and Chromium's file: loader.
const types = new Map(
  Object.entries({
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json",
    ".txt": "text/plain; charset=utf-8",
    ".svg": "image/svg+xml",
    ".jpg": "image/jpeg",
    ".webp": "image/webp",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".glb": "model/gltf-binary",
    ".bin": "application/octet-stream",
    ".f32": "application/octet-stream",
    ".u8": "application/octet-stream",
  }),
);
const policy =
  "default-src 'self'; connect-src 'self' blob: data:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'";

function reply(content, status, type = types.get(".txt")) {
  return new Response(content, {
    status,
    headers: {
      "Content-Type": type,
      "Content-Security-Policy": policy,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

function gameProtocol(root, report) {
  return async ({ url, method }) => {
    const file = resource(url);
    const type = file && types.get(extname(file));
    if (method !== "GET" || !type) return reply("Accès refusé.", 403);
    try {
      const bytes = await readFile(join(root, file));
      if (!bytes.length) {
        report("EMPTY", file);
        return reply("Fichier du jeu vide.", 500);
      }
      return reply(bytes, 200, type);
    } catch (e) {
      // Do not leak the absolute path or a Windows account name to the page.
      report(e.code || "READ", file);
      return reply(
        "Fichier du jeu inaccessible.",
        e.code === "ENOENT" ? 404 : 500,
      );
    }
  };
}

module.exports = { gameProtocol };
