"""Bangun koleksi Postman v2.1 untuk kedua service, dengan contoh respons dari hasil_uji.json."""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
hasil = {h["no"]: h for h in json.load(open(os.path.join(ROOT, "tests", "hasil_uji.json")))}

STATUS_TEKS = {200: "OK", 201: "Created", 400: "Bad Request", 401: "Unauthorized",
               404: "Not Found", 409: "Conflict", 502: "Bad Gateway"}


def item(nama, method, base, path, desc, body=None, tulis=False, menu=False, contoh=None):
    headers = [{"key": "Content-Type", "value": "application/json"}]
    if menu:
        headers.append({"key": "Authorization", "value": "Bearer {{anon_key}}"})
    if tulis:
        headers.append({"key": "x-api-key", "value": "{{api_key}}"})
    raw_path, _, query = path.partition("?")
    url = {"raw": f"{{{{{base}}}}}{path}", "host": [f"{{{{{base}}}}}"],
           "path": [p for p in raw_path.split("/") if p]}
    if query:
        url["query"] = [{"key": k, "value": v} for k, v in (q.split("=") for q in query.split("&"))]
    req = {"method": method, "header": headers, "url": url, "description": desc}
    if body is not None:
        req["body"] = {"mode": "raw", "raw": json.dumps(body, indent=2, ensure_ascii=False),
                       "options": {"raw": {"language": "json"}}}
    out = {"name": nama, "request": req, "response": []}
    for no in contoh or []:
        h = hasil[no]
        out["response"].append({
            "name": f"{h['status']} - {h['judul']}",
            "originalRequest": req,
            "status": STATUS_TEKS.get(h["status"], ""),
            "code": h["status"],
            "_postman_previewlanguage": "json",
            "header": [{"key": "Content-Type", "value": "application/json"}],
            "body": json.dumps(h["respons"], indent=2, ensure_ascii=False),
        })
    return out


pesanan_baru = {"nama_pemesan": "Farhan Fahrezi", "nim": "21120124130092", "catatan": "Sambal dipisah",
                "items": [{"menu_id": 1, "jumlah": 2}, {"menu_id": 6, "jumlah": 2}]}

order = [
    item("Health check", "GET", "order_url", "/health", "Status Order Service dan koneksinya ke Menu Service.", contoh=[1]),
    item("Daftar menu (proxy ke cloud)", "GET", "order_url", "/menu?kategori=minuman",
         "Diteruskan ke GET /menu di Menu Service. Filter opsional: kategori, tersedia.", contoh=[2]),
    item("Daftar pesanan", "GET", "order_url", "/pesanan", "Filter opsional ?status=menunggu|diproses|siap|selesai|dibatalkan", contoh=[19]),
    item("Detail pesanan", "GET", "order_url", "/pesanan/1", "Detail pesanan beserta item.", contoh=[5]),
    item("Buat pesanan", "POST", "order_url", "/pesanan",
         "Cek menu (GET) dan kurangi stok (PUT) di Menu Service, lalu simpan ke SQLite.", body=pesanan_baru,
         contoh=[3, 12, 13, 14]),
    item("Ubah data pemesan", "PUT", "order_url", "/pesanan/1", "Hanya saat status 'menunggu'.",
         body={"catatan": "Sambal dipisah, dibungkus"}, contoh=[6]),
    item("Ubah status pesanan", "PUT", "order_url", "/pesanan/1/status",
         "menunggu→diproses/dibatalkan, diproses→siap/dibatalkan, siap→selesai. Batal = stok dikembalikan.",
         body={"status": "diproses"}, contoh=[7, 16, 11]),
    item("Hapus pesanan", "DELETE", "order_url", "/pesanan/3",
         "Status menunggu/diproses: stok dikembalikan ke Menu Service sebelum dihapus. Status siap: ditolak.",
         contoh=[18, 9]),
]
menu = [
    item("Health check", "GET", "menu_url", "/health", "Status Menu Service.", menu=True),
    item("Daftar menu", "GET", "menu_url", "/menu", "Filter opsional ?kategori=&tersedia=", menu=True),
    item("Detail menu", "GET", "menu_url", "/menu/1", "", menu=True, contoh=[4, 26]),
    item("Tambah menu", "POST", "menu_url", "/menu", "Butuh x-api-key.",
         body={"nama": "Es Kopi Susu", "kategori": "minuman", "harga": 10000, "stok": 40, "deskripsi": "Kopi susu dingin"},
         tulis=True, menu=True, contoh=[21, 20]),
    item("Ubah menu", "PUT", "menu_url", "/menu/11", "Butuh x-api-key. Boleh sebagian field.",
         body={"tersedia": False}, tulis=True, menu=True, contoh=[22, 24]),
    item("Ubah stok", "PUT", "menu_url", "/menu/1/stok", "Butuh x-api-key. Delta negatif mengurangi, positif menambah.",
         body={"delta": -2}, tulis=True, menu=True),
    item("Hapus menu", "DELETE", "menu_url", "/menu/11", "Butuh x-api-key.", tulis=True, menu=True, contoh=[25]),
]

koleksi = {
    "info": {
        "name": "Sistem Pemesanan Kantin Kampus",
        "description": "Order Service (lokal, Node.js + SQLite) dan Menu Service (Supabase Edge Function + PostgreSQL).\n\n"
                       "Isi variabel koleksi `anon_key` dan `api_key` sebelum mencoba (lihat file .env Order Service).",
        "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    "item": [
        {"name": "Order Service (lokal)", "item": order},
        {"name": "Menu Service (cloud - Supabase)", "item": menu},
    ],
    "variable": [
        {"key": "order_url", "value": "http://localhost:3000"},
        {"key": "menu_url", "value": "https://uhjwubdyyhzqjbymnmcx.supabase.co/functions/v1/menu-service"},
        {"key": "anon_key", "value": ""},
        {"key": "api_key", "value": ""},
    ],
}
out = os.path.join(ROOT, "docs", "Kantin_Kampus.postman_collection.json")
os.makedirs(os.path.dirname(out), exist_ok=True)
json.dump(koleksi, open(out, "w"), indent=2, ensure_ascii=False)
print("ok", out, sum(len(g["item"]) for g in koleksi["item"]), "request")
