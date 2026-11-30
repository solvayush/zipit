import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Zip My Mouth — Challenge Jar",
    short_name: "ZipMyMouth",
    description: "A weekly strike scoreboard where every slip costs ₹20.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f0e4",
    theme_color: "#ffe342",
    orientation: "portrait",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
