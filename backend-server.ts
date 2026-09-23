import "dotenv/config";
import express from "express";
import cors from "cors";
import { registerApiRoutes, startMcpBackgroundConnect } from "./api";

// Standalone backend/API service — no Vite middleware, no static frontend serving.
// Used when the frontend is deployed as its own service (see frontend-server.ts)
// and needs to reach this one over CORS instead of same-origin.
const app = express();
const PORT = Number(process.env.PORT) || 3001;

// CORS_ORIGIN restricts which frontend origin(s) may call this API in production;
// unset (the local-dev default) reflects the request origin, matching cors()'s default.
app.use(cors({ origin: process.env.CORS_ORIGIN || true }));
app.use(express.json());

registerApiRoutes(app, process.cwd());

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Backend API running on http://localhost:${PORT}`);
});

startMcpBackgroundConnect();
