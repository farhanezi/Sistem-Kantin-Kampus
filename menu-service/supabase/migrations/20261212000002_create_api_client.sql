-- Daftar klien yang boleh melakukan operasi tulis ke Menu Service.
-- Yang disimpan hanya hash SHA-256 dari API key, bukan key aslinya.
create table public.api_client (
  id bigint generated always as identity primary key,
  nama text not null,
  key_hash text not null unique,
  aktif boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.api_client enable row level security;

-- Daftarkan Order Service. Buat key dan hash-nya di terminal:
--   KEY="kk_$(openssl rand -hex 24)"; printf '%s' "$KEY" | sha256sum
-- Simpan KEY di order-service/.env (MENU_API_KEY), lalu jalankan:
-- insert into public.api_client (nama, key_hash) values ('order-service', '<hash>');
