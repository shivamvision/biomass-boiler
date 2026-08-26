import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  server: {
    // 5173 is Vite's default and is commonly already taken (this machine has a
    // Laravel dev server on it). strictPort makes a clash fail loudly instead
    // of silently binding a different interface.
    host: "127.0.0.1",
    port: 5174,
    strictPort: true,
    proxy: {
      // Dev-only: keeps the browser same-origin so CORS never bites during
      // local work. Production builds talk to VITE_API_URL directly.
      "/api": { target: "http://127.0.0.1:8000", changeOrigin: true },
    },
  },
});
