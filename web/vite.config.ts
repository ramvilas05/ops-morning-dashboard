import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The API runs on 3001 (see server/src/index.ts). Proxying means the page
// can call /api/... with no CORS setup and no hardcoded host.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:3001" },
  },
});
