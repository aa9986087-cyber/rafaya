const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = "/home/user/rafaya", SCR = "/tmp/claude-0/s/414168006950/scratchpad";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".exr": "application/octet-stream", ".mp4": "video/mp4", ".ttf": "font/ttf", ".webmanifest": "application/manifest+json" };
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  let base = ROOT;
  if (p.startsWith("/scratch/")) { base = SCR; p = p.slice(8); }
  const file = path.join(base, path.normalize(p));
  if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store", "access-control-allow-origin": "*" });
  fs.createReadStream(file).pipe(res);
}).listen(8765, () => console.log("serving on 8765"));
