import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Autorise l'aperçu en direct (preview) en plus de localhost.
  allowedDevOrigins: ["*.e2b.app"],
  // Le campus reste une PWA réseau : aucun shell, manifeste ou veilleur ne
  // doit retenir une ancienne version après un simple rechargement. Les
  // bundles applicatifs restent hashés et peuvent être servis durablement.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }],
      },
      {
        source: "/manifest.webmanifest",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }],
      },
    ];
  },
};

export default nextConfig;
