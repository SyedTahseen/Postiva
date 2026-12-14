import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const t = "http://localhost:5000"; // Flask in dev

export default defineConfig({
  plugins: [react()],
  build: {
    sourcemap: false,
    target: "es2020",
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // React + router rarely change, so keep them in their own long-cached file.
        manualChunks: {
          vendor: ["react", "react-dom", "react-router-dom"],
          icons: ["lucide-react"],
        },
      },
    },
  },
  server: {
    proxy: {
      "/api": t,
      "/media": t,
      "/healthz": t,
      "/connect": t,
      "/google/callback": t,
      "/facebook/callback": t,
      "/instagram/callback": t,
      "/tiktok/callback": t,
    },
  },
});
