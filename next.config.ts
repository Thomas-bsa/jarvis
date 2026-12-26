import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

// The companion that the owner may start on their own computer (src/core/computer.ts).
const companion = "http://127.0.0.1:48231";

// The only outside address the browser talks to. DELTA_GEMINI_URL is for tests.
const voice = [process.env.DELTA_GEMINI_URL || "https://generativelanguage.googleapis.com"]
  .map((u) => new URL(u).origin)
  .flatMap((origin) => [origin, origin.replace(/^http/, "ws")])
  .join(" ");

const policy = [
  "default-src 'self'",
  // Next.js writes small scripts in the page itself. WebAssembly: hands, objects and the
  // owner's voice are recognised on the device.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://upload.wikimedia.org",
  "font-src 'self' data:",
  "media-src 'self' blob: data:",
  `connect-src 'self' ${voice} ${companion}${dev ? " ws:" : ""}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// Everything here is personal and live: pages are made on request, never ahead of time.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: policy },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), display-capture=(self), screen-wake-lock=(self), geolocation=()" },
          // "no-referrer" would hide the origin of forms from the server, which then refuses them.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
