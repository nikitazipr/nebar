import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    strictPort: true,
    fs: {
      deny: [
        "**/.env*",
        "**/.git/**",
        "**/.local/**",
        "**/.venv/**",
        "**/*.sqlite*",
        "**/*.{pem,key,py}",
      ],
    },
    proxy: { "/api": "http://127.0.0.1:8788" },
  },
});
