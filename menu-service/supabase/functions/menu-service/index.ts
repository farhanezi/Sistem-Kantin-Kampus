// Menu Service - Sistem Pemesanan Kantin Kampus
// Berjalan di cloud sebagai Supabase Edge Function (Deno) dengan basis data PostgreSQL.
//
// Endpoint (relatif terhadap https://<ref>.supabase.co/functions/v1/menu-service):
//   GET    /health              cek status service
//   GET    /menu                daftar menu (filter: ?kategori=&tersedia=)
//   GET    /menu/:id            detail satu menu
//   POST   /menu                tambah menu              (butuh x-api-key)
//   PUT    /menu/:id            ubah data menu           (butuh x-api-key)
//   PUT    /menu/:id/stok       tambah/kurangi stok      (butuh x-api-key)
//   DELETE /menu/:id            hapus menu               (butuh x-api-key)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);
// Cek API key antar-service: SHA-256 dari header x-api-key dicocokkan dengan tabel api_client
async function apiKeyValid(key: string | null): Promise<boolean> {
  if (!key) return false;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const hash = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  const { data } = await supabase.from("api_client").select("id").eq("key_hash", hash).eq("aktif", true).maybeSingle();
  return !!data;
}

const KATEGORI = ["makanan", "minuman", "camilan"];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-api-key",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}
const ok = (data: unknown, status = 200) => json(status, { success: true, data });
const fail = (status: number, message: string) => json(status, { success: false, message });

// Validasi body menu. partial=true untuk PUT (field boleh tidak lengkap)
function validasiMenu(b: Record<string, unknown>, partial: boolean): string | null {
  const wajib = ["nama", "kategori", "harga"];
  if (!partial) {
    for (const f of wajib) if (b[f] === undefined) return `Field '${f}' wajib diisi`;
  }
  if (b.nama !== undefined && (typeof b.nama !== "string" || !b.nama.trim()))
    return "Field 'nama' harus berupa teks";
  if (b.kategori !== undefined && !KATEGORI.includes(b.kategori as string))
    return `Field 'kategori' harus salah satu dari: ${KATEGORI.join(", ")}`;
  for (const f of ["harga", "stok"]) {
    if (b[f] !== undefined && (!Number.isInteger(b[f]) || (b[f] as number) < 0))
      return `Field '${f}' harus bilangan bulat >= 0`;
  }
  if (b.tersedia !== undefined && typeof b.tersedia !== "boolean")
    return "Field 'tersedia' harus boolean";
  return null;
}

function ambilField(b: Record<string, unknown>) {
  const izin = ["nama", "kategori", "harga", "stok", "deskripsi", "tersedia"];
  return Object.fromEntries(Object.entries(b).filter(([k]) => izin.includes(k)));
}

async function bacaBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = await req.json();
    return b && typeof b === "object" && !Array.isArray(b) ? b : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  // Ambil path setelah nama function, mis. "/menu-service/menu/3" -> ["menu","3"]
  const url = new URL(req.url);
  const after = url.pathname.split("/menu-service")[1] ?? "";
  const seg = after.split("/").filter(Boolean);
  const method = req.method;

  try {
    if (seg.length === 0 || seg[0] === "health") {
      return ok({ service: "menu-service", status: "up", waktu: new Date().toISOString() });
    }
    if (seg[0] !== "menu") return fail(404, "Endpoint tidak ditemukan");

    // Operasi tulis wajib membawa API key antar-service
    if (method !== "GET" && !(await apiKeyValid(req.headers.get("x-api-key")))) {
      return fail(401, "x-api-key tidak valid");
    }

    const id = seg[1] ? Number(seg[1]) : null;
    if (seg[1] && (!Number.isInteger(id) || id! <= 0)) return fail(400, "ID menu tidak valid");

    // GET /menu
    if (method === "GET" && !id) {
      let q = supabase.from("menu").select("*").order("id");
      const kat = url.searchParams.get("kategori");
      const ters = url.searchParams.get("tersedia");
      if (kat) q = q.eq("kategori", kat);
      if (ters === "true" || ters === "false") q = q.eq("tersedia", ters === "true");
      const { data, error } = await q;
      if (error) throw error;
      return ok(data);
    }

    // GET /menu/:id
    if (method === "GET" && id && seg.length === 2) {
      const { data, error } = await supabase.from("menu").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data ? ok(data) : fail(404, `Menu dengan id ${id} tidak ditemukan`);
    }

    // POST /menu
    if (method === "POST" && !id) {
      const body = await bacaBody(req);
      if (!body) return fail(400, "Body harus JSON object");
      const err = validasiMenu(body, false);
      if (err) return fail(400, err);
      const { data, error } = await supabase.from("menu").insert(ambilField(body)).select().single();
      if (error) throw error;
      return ok(data, 201);
    }

    // PUT /menu/:id/stok  body: { "delta": -2 }
    if (method === "PUT" && id && seg[2] === "stok") {
      const body = await bacaBody(req);
      const delta = body?.delta;
      if (!Number.isInteger(delta) || delta === 0) return fail(400, "Field 'delta' harus bilangan bulat selain 0");
      const { data, error } = await supabase.rpc("ubah_stok", { p_menu_id: id, p_delta: delta });
      if (error) {
        if (error.message.includes("STOK_TIDAK_CUKUP")) return fail(409, "Stok tidak cukup");
        if (error.message.includes("MENU_TIDAK_DITEMUKAN")) return fail(404, `Menu dengan id ${id} tidak ditemukan`);
        throw error;
      }
      return ok(data);
    }

    // PUT /menu/:id
    if (method === "PUT" && id && seg.length === 2) {
      const body = await bacaBody(req);
      if (!body) return fail(400, "Body harus JSON object");
      const field = ambilField(body);
      if (Object.keys(field).length === 0) return fail(400, "Tidak ada field yang diubah");
      const err = validasiMenu(field, true);
      if (err) return fail(400, err);
      const { data, error } = await supabase.from("menu").update(field).eq("id", id).select().maybeSingle();
      if (error) throw error;
      return data ? ok(data) : fail(404, `Menu dengan id ${id} tidak ditemukan`);
    }

    // DELETE /menu/:id
    if (method === "DELETE" && id && seg.length === 2) {
      const { data, error } = await supabase.from("menu").delete().eq("id", id).select().maybeSingle();
      if (error) throw error;
      return data ? ok({ pesan: "Menu dihapus", menu: data }) : fail(404, `Menu dengan id ${id} tidak ditemukan`);
    }

    return fail(405, `Method ${method} tidak didukung untuk ${url.pathname}`);
  } catch (e) {
    console.error(e);
    return fail(500, "Terjadi kesalahan pada server");
  }
});
