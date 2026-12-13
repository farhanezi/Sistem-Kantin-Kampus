// Endpoint pesanan (Order Service)
const express = require("express");
const db = require("../db");
const menu = require("../menuClient");

const router = express.Router();

const STATUS = ["menunggu", "diproses", "siap", "selesai", "dibatalkan"];
// Transisi status yang diizinkan
const TRANSISI = {
  menunggu: ["diproses", "dibatalkan"],
  diproses: ["siap", "dibatalkan"],
  siap: ["selesai"],
  selesai: [],
  dibatalkan: [],
};
// Status yang stoknya masih "dipegang" pesanan dan harus dikembalikan bila batal/hapus
const STOK_DIPEGANG = ["menunggu", "diproses"];

const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
const fail = (res, status, message) => res.status(status).json({ success: false, message });

function ambilPesanan(id) {
  const p = db.prepare("SELECT * FROM pesanan WHERE id = ?").get(id);
  if (!p) return null;
  p.items = db.prepare("SELECT menu_id, nama_menu, harga, jumlah, subtotal FROM item_pesanan WHERE pesanan_id = ? ORDER BY id").all(id);
  return p;
}

function parseId(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    fail(res, 400, "ID pesanan tidak valid");
    return null;
  }
  return id;
}

// Kembalikan stok semua item pesanan ke Menu Service (PUT delta positif)
async function kembalikanStok(items) {
  const gagal = [];
  for (const it of items) {
    try {
      await menu.ubahStok(it.menu_id, it.jumlah);
    } catch (e) {
      gagal.push({ menu_id: it.menu_id, alasan: e.message });
    }
  }
  return gagal;
}

// GET /pesanan?status=
router.get("/", (req, res) => {
  const { status } = req.query;
  if (status && !STATUS.includes(status)) return fail(res, 400, `Status harus salah satu dari: ${STATUS.join(", ")}`);
  const rows = status
    ? db.prepare("SELECT * FROM pesanan WHERE status = ? ORDER BY id DESC").all(status)
    : db.prepare("SELECT * FROM pesanan ORDER BY id DESC").all();
  ok(res, rows.map((r) => ambilPesanan(r.id)));
});

// GET /pesanan/:id
router.get("/:id", (req, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const p = ambilPesanan(id);
  return p ? ok(res, p) : fail(res, 404, `Pesanan dengan id ${id} tidak ditemukan`);
});

// POST /pesanan  body: { nama_pemesan, nim?, catatan?, items: [{ menu_id, jumlah }] }
router.post("/", async (req, res, next) => {
  try {
    const { nama_pemesan, nim, catatan, items } = req.body || {};
    if (typeof nama_pemesan !== "string" || !nama_pemesan.trim()) return fail(res, 400, "Field 'nama_pemesan' wajib diisi");
    if (!Array.isArray(items) || items.length === 0) return fail(res, 400, "Field 'items' wajib berisi minimal 1 item");

    // Gabungkan menu yang sama dan validasi jumlah
    const gabung = new Map();
    for (const it of items) {
      if (!Number.isInteger(it?.menu_id) || !Number.isInteger(it?.jumlah) || it.jumlah <= 0) {
        return fail(res, 400, "Setiap item wajib punya 'menu_id' dan 'jumlah' (bilangan bulat > 0)");
      }
      gabung.set(it.menu_id, (gabung.get(it.menu_id) || 0) + it.jumlah);
    }

    // 1) GET ke Menu Service: ambil harga terbaru, cek ketersediaan & stok
    const detail = [];
    for (const [menu_id, jumlah] of gabung) {
      const m = await menu.ambilMenu(menu_id);
      if (!m.tersedia) return fail(res, 409, `Menu '${m.nama}' sedang tidak tersedia`);
      if (m.stok < jumlah) return fail(res, 409, `Stok '${m.nama}' tidak cukup (sisa ${m.stok})`);
      detail.push({ menu_id, nama_menu: m.nama, harga: m.harga, jumlah, subtotal: m.harga * jumlah });
    }

    // 2) PUT ke Menu Service: kurangi stok. Bila satu gagal, stok yang sudah dikurangi dikembalikan (kompensasi)
    const sudah = [];
    for (const d of detail) {
      try {
        await menu.ubahStok(d.menu_id, -d.jumlah);
        sudah.push(d);
      } catch (e) {
        await kembalikanStok(sudah);
        return fail(res, e.status === 409 ? 409 : 502, `Gagal memesan '${d.nama_menu}': ${e.message}`);
      }
    }

    // 3) Simpan pesanan ke basis data lokal dalam satu transaksi
    const total = detail.reduce((s, d) => s + d.subtotal, 0);
    let pesananId;
    db.exec("BEGIN");
    try {
      const r = db
        .prepare("INSERT INTO pesanan (nama_pemesan, nim, catatan, total) VALUES (?, ?, ?, ?)")
        .run(nama_pemesan.trim(), nim ?? null, catatan ?? null, total);
      pesananId = Number(r.lastInsertRowid);
      const ins = db.prepare(
        "INSERT INTO item_pesanan (pesanan_id, menu_id, nama_menu, harga, jumlah, subtotal) VALUES (?, ?, ?, ?, ?, ?)"
      );
      for (const d of detail) ins.run(pesananId, d.menu_id, d.nama_menu, d.harga, d.jumlah, d.subtotal);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      await kembalikanStok(detail);
      throw e;
    }
    ok(res, ambilPesanan(pesananId), 201);
  } catch (e) {
    next(e);
  }
});

// PUT /pesanan/:id  ubah data pemesan (hanya saat status 'menunggu')
router.put("/:id", (req, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const p = ambilPesanan(id);
  if (!p) return fail(res, 404, `Pesanan dengan id ${id} tidak ditemukan`);
  if (p.status !== "menunggu") return fail(res, 409, "Data pesanan hanya bisa diubah saat status 'menunggu'");

  const { nama_pemesan, nim, catatan } = req.body || {};
  if (nama_pemesan === undefined && nim === undefined && catatan === undefined)
    return fail(res, 400, "Isi minimal satu field: nama_pemesan, nim, atau catatan");
  if (nama_pemesan !== undefined && (typeof nama_pemesan !== "string" || !nama_pemesan.trim()))
    return fail(res, 400, "Field 'nama_pemesan' tidak boleh kosong");

  db.prepare(
    `UPDATE pesanan SET nama_pemesan = ?, nim = ?, catatan = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(
    nama_pemesan !== undefined ? nama_pemesan.trim() : p.nama_pemesan,
    nim !== undefined ? nim : p.nim,
    catatan !== undefined ? catatan : p.catatan,
    id
  );
  ok(res, ambilPesanan(id));
});

// PUT /pesanan/:id/status  body: { status }
router.put("/:id/status", async (req, res, next) => {
  try {
    const id = parseId(req, res);
    if (!id) return;
    const p = ambilPesanan(id);
    if (!p) return fail(res, 404, `Pesanan dengan id ${id} tidak ditemukan`);
    const baru = req.body?.status;
    if (!STATUS.includes(baru)) return fail(res, 400, `Status harus salah satu dari: ${STATUS.join(", ")}`);
    if (!TRANSISI[p.status].includes(baru))
      return fail(res, 409, `Status tidak bisa diubah dari '${p.status}' ke '${baru}'`);

    let stok_gagal_dikembalikan = [];
    if (baru === "dibatalkan") stok_gagal_dikembalikan = await kembalikanStok(p.items); // PUT ke Menu Service

    db.prepare("UPDATE pesanan SET status = ?, updated_at = datetime('now') WHERE id = ?").run(baru, id);
    const hasil = ambilPesanan(id);
    if (stok_gagal_dikembalikan.length) hasil.stok_gagal_dikembalikan = stok_gagal_dikembalikan;
    ok(res, hasil);
  } catch (e) {
    next(e);
  }
});

// DELETE /pesanan/:id
router.delete("/:id", async (req, res, next) => {
  try {
    const id = parseId(req, res);
    if (!id) return;
    const p = ambilPesanan(id);
    if (!p) return fail(res, 404, `Pesanan dengan id ${id} tidak ditemukan`);
    if (p.status === "siap") return fail(res, 409, "Pesanan sudah siap diambil; selesaikan dulu sebelum dihapus");

    let stok_dikembalikan = false;
    if (STOK_DIPEGANG.includes(p.status)) {
      const gagal = await kembalikanStok(p.items);
      if (gagal.length) return fail(res, 502, "Stok gagal dikembalikan ke Menu Service, pesanan tidak dihapus");
      stok_dikembalikan = true;
    }
    db.prepare("DELETE FROM pesanan WHERE id = ?").run(id);
    ok(res, { pesan: "Pesanan dihapus", id, stok_dikembalikan });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
