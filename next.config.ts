import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // حلقات القرآن moved to its own site; old links and installed apps land there.
  async redirects() {
    return [
      { source: "/apps/halaqat", destination: "https://halaqat-rust.vercel.app/", permanent: false },
      { source: "/apps/halaqat/:path*", destination: "https://halaqat-rust.vercel.app/:path*", permanent: false },
      { source: "/pwa/halaqat/:path*", destination: "https://halaqat-rust.vercel.app/pwa/:path*", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
