const path = require("node:path");
try {
  process.loadEnvFile(path.join(__dirname, "..", ".env"));
} catch {
  console.warn("File .env tidak ditemukan, memakai environment variable sistem");
}

for (const v of ["MENU_SERVICE_URL", "MENU_ANON_KEY", "MENU_API_KEY"]) {
  if (!process.env[v]) {
    console.error(`Environment variable ${v} belum diisi (lihat .env.example)`);
    process.exit(1);
  }
}

const app = require("./app");
const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => {
  console.log(`Order Service berjalan di http://localhost:${PORT}`);
  console.log(`Dokumentasi API: http://localhost:${PORT}/docs`);
});
