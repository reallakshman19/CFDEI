import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { offlinePages } from "./vite.offline.mjs";

export default defineConfig({
  plugins: [react(), offlinePages()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8000",
      "/ws": {
        target: "ws://localhost:8000",
        ws: true
      }
    }
  }
});
