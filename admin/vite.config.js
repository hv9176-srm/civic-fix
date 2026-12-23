import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // 5173 is left free for the citizen app.
  server: { port: 5174, strictPort: true, proxy: { "/api": "http://127.0.0.1:8000" } },
});
