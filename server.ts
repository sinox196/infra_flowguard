import "dotenv/config";
import express from "express";
import path from "path";
import cors from "cors";
import { registerApiRoutes, startMcpBackgroundConnect } from "./api";

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3001;

  app.use(cors());
  app.use(express.json());

  // Resolve base directory: exe dir in pkg, CWD otherwise
  const baseDir = process.pkg ? path.dirname(process.execPath) : process.cwd();

  registerApiRoutes(app, baseDir);

  // Vite middleware for development — falls back to static if dynamic import fails (e.g. packaged .exe)
  if (process.env.NODE_ENV !== "production" && !process.pkg) {
    try {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          watch: {
            ignored: ["**/data/**"],
          },
        },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } catch {
      const distPath = path.join(baseDir, "dist");
      app.use(express.static(distPath));
      app.get("*", (req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  } else {
    const distPath = path.join(baseDir, "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Connect MCP in background
  startMcpBackgroundConnect();
}

startServer();
