import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  // Bind the preview server to IPv4 explicitly: verify.mjs probes 127.0.0.1,
  // but on macOS Node resolves "localhost" to ::1 first, so the default host
  // made `npm run verify` wait for a server it could never reach.
  preview: { port: 4173, strictPort: true, host: "127.0.0.1" },
  build: {
    // server.py emits fresh data for the site. Other builds use the dev snapshot.
    copyPublicDir: mode !== "export",
    // Stable entry URLs tolerate cached HTML. Imported modules carry their own
    // content hashes so browsers can reuse unchanged chunks across deploys.
    rollupOptions: {
      output: {
        entryFileNames: "assets/[name].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: ({ names }) => names.includes("index.css")
          ? "assets/[name][extname]"
          : "assets/[name]-[hash][extname]",
        manualChunks(id) {
          // Route chunks import shared code from this hashed module. Importing
          // the stable entry would evaluate it twice on the versioned export.
          if (id.endsWith("/src/App.jsx")) return "dashboard";
        },
      },
    },
  },
}));
