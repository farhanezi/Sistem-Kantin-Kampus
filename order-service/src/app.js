const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const swaggerUi = require("swagger-ui-express");
const YAML = require("yaml");
const menu = require("./menuClient");
const pesananRouter = require("./routes/pesanan");

const app = express();
app.use(express.json());

// Dokumentasi API (Swagger UI) di /docs
const spec = YAML.parse(fs.readFileSync(path.join(__dirname, "..", "openapi.yaml"), "utf8"));
app.use("/docs", swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: "Order Service API - Kantin Kampus" }));
app.get("/openapi.json", (_req, res) => res.json(spec));

// Halaman utama: ringkasan endpoint
app.get("/", (_req, res) => {
  res.json({
    success: true,
    data: {
      service: "order-service",
      dokumentasi: "/docs",
      endpoint: [
        "GET    /health",
        "GET    /menu",
        "GET    /pesanan",
        "GET    /pesanan/{id}",
        "POST   /pesanan",
        "PUT    /pesanan/{id}",
        "PUT    /pesanan/{id}/status",
        "DELETE /pesanan/{id}",
      ],
    },
  });
});

// Cek status Order Service sekaligus koneksinya ke Menu Service
app.get("/health", async (_req, res) => {
  let menu_service = "down";
  try {
    await menu.cekKesehatan();
    menu_service = "up";
  } catch {}
  res.json({ success: true, data: { service: "order-service", status: "up", menu_service } });
});

// Daftar menu diteruskan dari Menu Service (GET antar-service)
app.get("/menu", async (req, res, next) => {
  try {
    const qs = new URLSearchParams(req.query).toString();
    res.json({ success: true, data: await menu.daftarMenu(qs ? `?${qs}` : "") });
  } catch (e) {
    next(e);
  }
});

app.use("/pesanan", pesananRouter);

app.use((_req, res) => res.status(404).json({ success: false, message: "Endpoint tidak ditemukan" }));

// Penanganan error terpusat
app.use((err, _req, res, _next) => {
  if (err instanceof SyntaxError && err.type === "entity.parse.failed")
    return res.status(400).json({ success: false, message: "Body harus JSON yang valid" });
  if (err instanceof menu.MenuServiceError)
    return res.status(err.status >= 500 ? 502 : err.status).json({ success: false, message: err.message });
  console.error(err);
  res.status(500).json({ success: false, message: "Terjadi kesalahan pada server" });
});

module.exports = app;
