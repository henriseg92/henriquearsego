import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

/** Em desenvolvimento, a API do painel roda dentro do próprio Vite (npm run dev). */
const adminApi = (): Plugin => ({
  name: "admin-api",
  apply: "serve",
  async configureServer(server) {
    const { createApi } = await import("./server/api.mjs");
    const { openDb } = await import("./server/db.mjs");
    const env = loadEnv("development", __dirname, "ADMIN_");
    const api = createApi({ db: openDb(path.resolve(__dirname, "data/dev.db")), password: env.ADMIN_PASSWORD });
    server.middlewares.use((req, res, next) => {
      if (!req.url?.startsWith("/api/")) return next();
      api(req, res).catch(next);
    });
  },
});

export default defineConfig({
  plugins: [react(), adminApi()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // Adicione este bloco abaixo:
  server: {
    host: "0.0.0.0",
    port: 80,
  },
  preview: {
    host: "0.0.0.0",
    port: 80,
  }
});