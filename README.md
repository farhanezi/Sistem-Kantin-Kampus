# Sistem Pemesanan Kantin Kampus

Tugas Besar Sistem Terintegrasi 2026/2027 Ganjil. Dua service yang berkomunikasi lewat HTTP REST API:

| Service | Lokasi | Teknologi | Basis data |
|---|---|---|---|
| **Menu Service** | Cloud (Supabase, Singapura) | Supabase Edge Function (Deno, TypeScript) | PostgreSQL |
| **Order Service** | Lokal (port 3000) | Node.js 22.13+, Express 4 | SQLite (`node:sqlite`) |

Order Service memanggil Menu Service untuk membaca menu (`GET`) dan mengurangi atau mengembalikan stok (`PUT /menu/{id}/stok`). Admin kantin mengelola menu langsung ke Menu Service (`POST`, `PUT`, `DELETE`).

URL Menu Service: `https://uhjwubdyyhzqjbymnmcx.supabase.co/functions/v1/menu-service`

## Struktur

```
kantin-kampus/
├── menu-service/
│   ├── openapi.yaml                        dokumentasi API (OpenAPI 3)
│   └── supabase/
│       ├── functions/menu-service/index.ts kode Edge Function
│       └── migrations/*.sql                skema, fungsi ubah_stok, data awal
├── order-service/
│   ├── openapi.yaml                        dokumentasi API, tampil di /docs
│   ├── .env.example
│   └── src/ (server.js, app.js, db.js, menuClient.js, routes/pesanan.js)
├── docs/Kantin_Kampus.postman_collection.json
└── tests/uji_integrasi.py                  26 skenario uji end-to-end
```

## Menjalankan Order Service (lokal)

```bash
cd order-service
cp .env.example .env      # isi MENU_SERVICE_URL, MENU_ANON_KEY, MENU_API_KEY
npm install
npm start                 # http://localhost:3000, Swagger UI di http://localhost:3000/docs
```

`MENU_ANON_KEY` adalah anon key (legacy, format JWT) di Supabase: Project Settings > API Keys. `MENU_API_KEY` adalah key antar-service yang hash-nya terdaftar di tabel `api_client`.

## Deploy ulang Menu Service (cloud)

Dengan Supabase CLI:

```bash
cd menu-service
supabase link --project-ref uhjwubdyyhzqjbymnmcx
supabase db push                          # menjalankan migrations/*.sql
supabase functions deploy menu-service    # verify_jwt aktif (default)
```

## Pengujian

```bash
cd order-service && npm start   # terminal 1
python3 tests/uji_integrasi.py  # terminal 2, dari folder root
```

## Dokumentasi API

- Swagger UI Order Service: `http://localhost:3000/docs`
- OpenAPI Menu Service: `menu-service/openapi.yaml` (buka di https://editor.swagger.io)
- Postman: impor `docs/Kantin_Kampus.postman_collection.json`, lalu isi variabel `anon_key` dan `api_key`.
