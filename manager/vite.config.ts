import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// /api is proxied to the Python quick-mode engine (engine/antistrat/quick/service.py).
// If it is not running, the UI falls back to its built-in TypeScript simulator.
export default defineConfig({
  plugins: [react()],
  base: "./", // relative asset paths so the build also runs from file:// (desktop app)
  server: {
    proxy: { "/api": process.env.VM26_ENGINE_URL ?? "http://localhost:8000" },
  },
});
