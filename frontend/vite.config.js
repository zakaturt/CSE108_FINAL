import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, Vite forwards /api to Flask. Flask serves frontend/dist in production.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://127.0.0.1:5000", changeOrigin: true } },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
