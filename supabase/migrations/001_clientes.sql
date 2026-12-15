-- 001_clientes.sql - Tabla de Clientes (1:N con Viajes) + Índices + Trigger + RLS
-- Ejecutar en el SQL Editor de Supabase o mediante Supabase CLI.

create extension if not exists pgcrypto;

-- Función reutilizable para actualizar updated_at automáticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  codigo_legacy text unique,
  nombre_pila text not null check (char_length(trim(nombre_pila)) > 0),
  apellido text not null default '',
  nombre text generated always as (trim(nombre_pila || ' ' || apellido)) stored,
  documento text not null default '',
  documento_normalizado text generated always as (regexp_replace(documento, '[\s.-]', '', 'g')) stored,
  fecha_nacimiento date,
  email text not null default '',
  telefono text not null default '',
  domicilio text not null default '',
  observaciones text not null default '',
  estado text not null default 'activo' check (estado in ('activo', 'inactivo')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Evitar duplicados de DNI cuando documento no está vacío
create unique index if not exists idx_clientes_documento_normalizado_unique
  on public.clientes (documento_normalizado)
  where documento_normalizado <> '';

-- Índices de consulta frecuente
create index if not exists idx_clientes_apellido_nombre
  on public.clientes (apellido, nombre_pila);

create index if not exists idx_clientes_estado
  on public.clientes (estado);

-- Trigger de auditoría temporal
drop trigger if exists trg_clientes_updated_at on public.clientes;
create trigger trg_clientes_updated_at
  before update on public.clientes
  for each row
  execute function public.set_updated_at();

-- Row Level Security (RLS)
alter table public.clientes enable row level security;

-- Política temporal para operar desde la app antes de activar Supabase Auth
-- (cuando agregues login, cambiar `to anon, authenticated` por `to authenticated`).
drop policy if exists "clientes_authenticated_all" on public.clientes;
drop policy if exists "clientes_app_all" on public.clientes;
create policy "clientes_app_all"
  on public.clientes
  for all
  to anon, authenticated
  using (true)
  with check (true);
