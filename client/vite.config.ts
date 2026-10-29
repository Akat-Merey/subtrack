import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // One bundle of ~500 kB (~150 kB gzipped) is fine for an internal tool used on a studio PC.
  build: { chunkSizeWarningLimit: 700 },
  server: {
    port: 5173,
    // Requests to /api go to the Express server, so the browser sees one address
    // and the login cookie works without extra CORS setup.
    proxy: {
      "/api": "http://localhost:4000",
    },
  },
});
