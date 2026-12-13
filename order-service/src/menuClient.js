// Klien HTTP REST untuk Menu Service di Supabase (komunikasi antar-service)
const BASE = () => process.env.MENU_SERVICE_URL;

class MenuServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function panggil(method, path, body, tulis = false) {
  const headers = {
    Authorization: `Bearer ${process.env.MENU_ANON_KEY}`,
    "Content-Type": "application/json",
  };
  if (tulis) headers["x-api-key"] = process.env.MENU_API_KEY;

  let res;
  try {
    res = await fetch(`${BASE()}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    throw new MenuServiceError(502, `Menu Service tidak dapat dihubungi: ${e.message}`);
  }
  const isi = await res.json().catch(() => ({}));
  if (!res.ok || isi.success === false) {
    throw new MenuServiceError(res.status, isi.message || `Menu Service membalas ${res.status}`);
  }
  return isi.data;
}

module.exports = {
  MenuServiceError,
  daftarMenu: (query = "") => panggil("GET", `/menu${query}`),            // GET
  ambilMenu: (id) => panggil("GET", `/menu/${id}`),                       // GET
  ubahStok: (id, delta) => panggil("PUT", `/menu/${id}/stok`, { delta }, true), // PUT
  cekKesehatan: () => panggil("GET", "/health"),
};
