import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Flask serves frontend/dist, so production calls use /api. In dev, Vite sends
// /api to the Flask server.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://127.0.0.1:5000", changeOrigin: true } },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
