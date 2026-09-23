import express from "express";
import path from "path";

// Standalone static file server for the Vite-built client (dist/). No API code,
// no secrets — deploy this as its own service when the backend runs separately
// (see backend-server.ts). The client build must be pointed at that backend's
// public URL via VITE_API_BASE_URL at build time (see src/lib/utils.ts).
const app = express();
const PORT = Number(process.env.PORT) || 3000;
const distPath = path.join(process.cwd(), "dist");

app.use(express.static(distPath));
app.get("*", (req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Frontend running on http://localhost:${PORT}`);
});
