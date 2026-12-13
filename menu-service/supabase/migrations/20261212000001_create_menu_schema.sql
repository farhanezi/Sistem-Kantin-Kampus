-- Skema basis data Menu Service (PostgreSQL di Supabase)
create table public.menu (
  id bigint generated always as identity primary key,
  nama text not null,
  kategori text not null check (kategori in ('makanan','minuman','camilan')),
  harga integer not null check (harga >= 0),
  stok integer not null default 0 check (stok >= 0),
  deskripsi text,
  tersedia boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.menu enable row level security;
-- Tidak ada policy: tabel hanya diakses Edge Function dengan service role.

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_menu_updated_at
before update on public.menu
for each row execute function public.set_updated_at();

-- Ubah stok secara atomik; gagal bila stok akan menjadi negatif
create or replace function public.ubah_stok(
  p_menu_id bigint, p_delta integer)
returns public.menu
language plpgsql
set search_path = ''
as $$
declare
  hasil public.menu;
begin
  update public.menu
     set stok = stok + p_delta
   where id = p_menu_id
     and stok + p_delta >= 0
  returning * into hasil;

  if hasil.id is null then
    if exists (select 1 from public.menu
               where id = p_menu_id) then
      raise exception 'STOK_TIDAK_CUKUP'
        using errcode = 'P0001';
    else
      raise exception 'MENU_TIDAK_DITEMUKAN'
        using errcode = 'P0002';
    end if;
  end if;
  return hasil;
end;
$$;

revoke execute on function public.ubah_stok(bigint, integer) from public, anon, authenticated;
grant execute on function public.ubah_stok(bigint, integer) to service_role;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

insert into public.menu (nama, kategori, harga, stok, deskripsi) values
 ('Nasi Goreng Spesial', 'makanan', 15000, 30, 'Nasi goreng dengan telur dan ayam suwir'),
 ('Mie Ayam Bakso', 'makanan', 13000, 25, 'Mie ayam dengan dua butir bakso'),
 ('Ayam Geprek', 'makanan', 14000, 40, 'Ayam goreng tepung dengan sambal bawang'),
 ('Soto Ayam', 'makanan', 12000, 20, 'Soto ayam bening dengan nasi'),
 ('Nasi Pecel', 'makanan', 10000, 25, 'Nasi dengan sayur dan sambal kacang'),
 ('Es Teh Manis', 'minuman', 4000, 100, 'Teh manis dingin'),
 ('Es Jeruk', 'minuman', 5000, 80, 'Jeruk peras dingin'),
 ('Kopi Susu', 'minuman', 8000, 50, 'Kopi susu gula aren'),
 ('Pisang Goreng', 'camilan', 2000, 60, 'Per potong'),
 ('Tahu Isi', 'camilan', 2000, 60, 'Tahu isi sayur, per potong');
