import type { NextConfig } from "next";

/**
 * VentureOS Next.js configuration.
 *
 * cacheComponents is intentionally disabled for Phase 1: almost every screen
 * renders per-user, per-organization data behind authentication, so the
 * request-time (dynamic) rendering model is simpler and safer. See
 * docs/decisions/ADR-003-dynamic-rendering.md.
 */
const nextConfig: NextConfig = {
  cacheComponents: false,
  // PGlite ships WASM + data files and must be loaded from node_modules at runtime.
  serverExternalPackages: ["@electric-sql/pglite"],
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
