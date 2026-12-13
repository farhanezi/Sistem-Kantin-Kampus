"""Uji integrasi end-to-end: Order Service (lokal) <-> Menu Service (Supabase).

Jalankan setelah Order Service menyala:  python3 tests/uji_integrasi.py
Hasil disimpan ke tests/hasil_uji.json dan diringkas di layar.
"""
import json
import os
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV = {}
with open(os.path.join(ROOT, "order-service", ".env")) as f:
    for line in f:
        if "=" in line and not line.startswith("#"):
            k, v = line.strip().split("=", 1)
            ENV[k] = v

ORDER = "http://localhost:3000"
MENU = ENV["MENU_SERVICE_URL"]
H_ANON = {"Authorization": f"Bearer {ENV['MENU_ANON_KEY']}"}
H_TULIS = {**H_ANON, "x-api-key": ENV["MENU_API_KEY"]}

hasil = []


def req(no, judul, method, url, body=None, headers=None, harap=None):
    data = json.dumps(body).encode() if body is not None else None
    h = {"Content-Type": "application/json", **(headers or {})}
    r = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            status, isi = resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        status, isi = e.code, json.loads(e.read() or b"{}")
    lulus = harap is None or status == harap
    tampil_url = url.replace(MENU, "{{MENU_URL}}").replace(ORDER, "{{ORDER_URL}}")
    hasil.append({"no": no, "judul": judul, "method": method, "url": tampil_url,
                  "body": body, "status": status, "harap": harap, "lulus": lulus, "respons": isi})
    print(f"{'LULUS' if lulus else 'GAGAL'}  {no:>2}. [{status}] {method} {tampil_url}  - {judul}")
    return isi


def stok(menu_id):
    return req_silent("GET", f"{MENU}/menu/{menu_id}")["data"]["stok"]


def req_silent(method, url):
    r = urllib.request.Request(url, method=method, headers=H_ANON)
    with urllib.request.urlopen(r, timeout=30) as resp:
        return json.loads(resp.read())


# --- Skenario ---
req(1, "Cek kesehatan Order Service + koneksi ke Menu Service", "GET", f"{ORDER}/health", harap=200)
req(2, "Daftar menu minuman (Order Service meneruskan ke cloud)", "GET", f"{ORDER}/menu?kategori=minuman", harap=200)

awal1, awal6 = stok(1), stok(6)
p1 = req(3, "Buat pesanan: 2 Nasi Goreng + 2 Es Teh", "POST", f"{ORDER}/pesanan",
         {"nama_pemesan": "Farhan Fahrezi", "nim": "21120124130092", "catatan": "Sambal dipisah",
          "items": [{"menu_id": 1, "jumlah": 2}, {"menu_id": 6, "jumlah": 2}]}, harap=201)
id1 = p1["data"]["id"]
r = req(4, "Cek stok Nasi Goreng di Menu Service setelah dipesan", "GET", f"{MENU}/menu/1", headers=H_ANON, harap=200)
cek_stok_1 = (awal1 - r["data"]["stok"] == 2) and (awal6 - stok(6) == 2)
hasil[-1]["catatan"] = f"stok sebelum {awal1}, sesudah {r['data']['stok']} (berkurang 2): {'sesuai' if cek_stok_1 else 'TIDAK sesuai'}"
hasil[-1]["lulus"] &= cek_stok_1

req(5, "Detail pesanan", "GET", f"{ORDER}/pesanan/{id1}", harap=200)
req(6, "Ubah catatan pesanan (status masih menunggu)", "PUT", f"{ORDER}/pesanan/{id1}", {"catatan": "Sambal dipisah, dibungkus"}, harap=200)
req(7, "Ubah status: menunggu -> diproses", "PUT", f"{ORDER}/pesanan/{id1}/status", {"status": "diproses"}, harap=200)
req(8, "Ubah status: diproses -> siap", "PUT", f"{ORDER}/pesanan/{id1}/status", {"status": "siap"}, harap=200)
req(9, "Hapus pesanan berstatus siap (harus ditolak)", "DELETE", f"{ORDER}/pesanan/{id1}", harap=409)
req(10, "Ubah status: siap -> selesai", "PUT", f"{ORDER}/pesanan/{id1}/status", {"status": "selesai"}, harap=200)
req(11, "Transisi tidak sah: selesai -> menunggu", "PUT", f"{ORDER}/pesanan/{id1}/status", {"status": "menunggu"}, harap=409)

req(12, "Pesan melebihi stok (999 Soto Ayam)", "POST", f"{ORDER}/pesanan",
    {"nama_pemesan": "Budi", "items": [{"menu_id": 4, "jumlah": 999}]}, harap=409)
req(13, "Pesan menu yang tidak ada (id 9999)", "POST", f"{ORDER}/pesanan",
    {"nama_pemesan": "Budi", "items": [{"menu_id": 9999, "jumlah": 1}]}, harap=404)
req(14, "Body tidak lengkap (tanpa items)", "POST", f"{ORDER}/pesanan", {"nama_pemesan": "Budi"}, harap=400)

awal3 = stok(3)
p2 = req(15, "Buat pesanan: 3 Ayam Geprek", "POST", f"{ORDER}/pesanan",
         {"nama_pemesan": "Siti", "items": [{"menu_id": 3, "jumlah": 3}]}, harap=201)
id2 = p2["data"]["id"]
req(16, "Batalkan pesanan (stok dikembalikan ke cloud)", "PUT", f"{ORDER}/pesanan/{id2}/status", {"status": "dibatalkan"}, harap=200)
ok3 = stok(3) == awal3
hasil[-1]["catatan"] = f"stok Ayam Geprek kembali ke {awal3}: {'sesuai' if ok3 else 'TIDAK sesuai'}"
hasil[-1]["lulus"] &= ok3

awal7 = stok(7)
p3 = req(17, "Buat pesanan: 4 Es Jeruk", "POST", f"{ORDER}/pesanan",
         {"nama_pemesan": "Andi", "items": [{"menu_id": 7, "jumlah": 4}]}, harap=201)
id3 = p3["data"]["id"]
req(18, "Hapus pesanan berstatus menunggu (stok dikembalikan)", "DELETE", f"{ORDER}/pesanan/{id3}", harap=200)
ok7 = stok(7) == awal7
hasil[-1]["catatan"] = f"stok Es Jeruk kembali ke {awal7}: {'sesuai' if ok7 else 'TIDAK sesuai'}"
hasil[-1]["lulus"] &= ok7
req(19, "Daftar semua pesanan", "GET", f"{ORDER}/pesanan", harap=200)

# CRUD langsung ke Menu Service (cloud)
req(20, "Tambah menu tanpa x-api-key (harus ditolak)", "POST", f"{MENU}/menu",
    {"nama": "Es Kopi Susu", "kategori": "minuman", "harga": 10000}, headers=H_ANON, harap=401)
m = req(21, "Tambah menu baru", "POST", f"{MENU}/menu",
        {"nama": "Es Kopi Susu", "kategori": "minuman", "harga": 10000, "stok": 40, "deskripsi": "Kopi susu dingin"},
        headers=H_TULIS, harap=201)
mid = m["data"]["id"]
req(22, "Ubah menu: set tidak tersedia", "PUT", f"{MENU}/menu/{mid}", {"tersedia": False}, headers=H_TULIS, harap=200)
req(23, "Pesan menu yang tidak tersedia (harus ditolak)", "POST", f"{ORDER}/pesanan",
    {"nama_pemesan": "Budi", "items": [{"menu_id": mid, "jumlah": 1}]}, harap=409)
req(24, "Validasi kategori salah", "PUT", f"{MENU}/menu/{mid}", {"kategori": "dessert"}, headers=H_TULIS, harap=400)
req(25, "Hapus menu", "DELETE", f"{MENU}/menu/{mid}", headers=H_TULIS, harap=200)
req(26, "Ambil menu yang sudah dihapus", "GET", f"{MENU}/menu/{mid}", headers=H_ANON, harap=404)

with open(os.path.join(ROOT, "tests", "hasil_uji.json"), "w") as f:
    json.dump(hasil, f, indent=2, ensure_ascii=False)
lulus = sum(h["lulus"] for h in hasil)
print(f"\n{lulus}/{len(hasil)} skenario lulus")
sys.exit(0 if lulus == len(hasil) else 1)
