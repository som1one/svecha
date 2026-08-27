-- Боевая схема «Свечи» для Supabase: три таблицы и бакет, на которые смотрит store.js.
-- Выполняется целиком в SQL Editor проекта. Пока ключи в config.js пустые,
-- сайт и панель живут в demo-режиме и сюда не ходят.
--
-- Заведение одно и страница одна — никакого мультисайта здесь нет: записи
-- (bookings), настройки формы брони (settings) и правки текстов с фотографиями
-- (content) — последние две таблицы по одной строке.
--
-- Разделение прав единственное и жёсткое:
--   · anon (гость с сайта) — INSERT записи, SELECT настроек и правок (форме
--     нужно окно посадки, странице — переписанные тексты и фото);
--   · authenticated (панель) — всё остальное.
-- Ключ anon публичный и лежит в JS, поэтому любые запреты обязаны стоять
-- в базе, а не в клиенте.

-- ── настройки страницы ─────────────────────────────────────────────────────

create table if not exists public.settings (
  id              text primary key default 'main' check (id = 'main'), -- строка ровно одна
  accepts         boolean     not null default true,
  closed_message  text        not null default 'Бронь через сайт сейчас закрыта — позвоните, пожалуйста, мы всё решим голосом.',
  slot_from       time        not null default '09:00',
  slot_to         time        not null default '22:30',
  slot_step       smallint    not null default 30 check (slot_step in (15, 30, 60)),
  max_guests      smallint    not null default 8 check (max_guests between 1 and 40),
  closed_dates    jsonb       not null default '[]'::jsonb,
  updated_at      timestamptz not null default now(),
  check (slot_to >= slot_from)
);

insert into public.settings (id) values ('main') on conflict (id) do nothing;

-- ── записи ─────────────────────────────────────────────────────────────────

create table if not exists public.bookings (
  id            uuid primary key default gen_random_uuid(),
  name          text        not null,
  phone         text        not null,
  booking_date  date        not null,
  booking_time  time        not null,
  guests        smallint    not null check (guests between 1 and 40),
  occasion      text,
  comment       text,
  status        text        not null default 'new'
                check (status in ('new', 'confirmed', 'declined', 'done')),
  created_at    timestamptz not null default now()
);

create index if not exists bookings_when_idx on public.bookings (booking_date, booking_time);

-- Выключенный в панели приём и закрытые дни — не украшение: заявка гостя
-- не заводится. Панель работает под authenticated и этот запрет обходит:
-- бронь по телефону принимают даже при закрытой форме.
create or replace function public.bookings_respect_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.settings%rowtype;
begin
  if auth.role() <> 'anon' then
    return new;
  end if;

  select * into s from public.settings where id = 'main';

  if not s.accepts then
    raise exception '%', s.closed_message;
  end if;
  if s.closed_dates ? to_char(new.booking_date, 'YYYY-MM-DD') then
    raise exception 'В этот день бронь через сайт закрыта.';
  end if;

  return new;
end;
$$;

drop trigger if exists bookings_respect_settings on public.bookings;
create trigger bookings_respect_settings
  before insert on public.bookings
  for each row execute function public.bookings_respect_settings();

-- ── тексты и фотографии страницы ───────────────────────────────────────────

-- Одна строка на всю страницу: в texts лежат только переписанные места
-- (ключ → текст), в photos — {ключ: {url, name, size}}. Ключи собирает
-- content-map.js по разметке; база их не проверяет и проверять не должна.
create table if not exists public.content (
  id          text primary key default 'main' check (id = 'main'),
  texts       jsonb       not null default '{}'::jsonb,
  photos      jsonb       not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

insert into public.content (id) values ('main') on conflict (id) do nothing;

-- Файлы фотографий. Бакет публичный на чтение: страницу смотрят все.
insert into storage.buckets (id, name, public)
values ('site', 'site', true)
on conflict (id) do nothing;

drop policy if exists "staff writes site files" on storage.objects;
create policy "staff writes site files" on storage.objects
  for all to authenticated
  using (bucket_id = 'site') with check (bucket_id = 'site');

-- ── права ──────────────────────────────────────────────────────────────────

alter table public.bookings enable row level security;
alter table public.settings enable row level security;
alter table public.content  enable row level security;

-- гость: оставить заявку и только
drop policy if exists "anon inserts bookings" on public.bookings;
create policy "anon inserts bookings" on public.bookings
  for insert to anon with check (true);

-- гость: прочитать настройки — форма брони строит по ним время и гостей
drop policy if exists "anon reads settings" on public.settings;
create policy "anon reads settings" on public.settings
  for select to anon using (true);

-- панель: полный доступ вошедшему
drop policy if exists "staff manages bookings" on public.bookings;
create policy "staff manages bookings" on public.bookings
  for all to authenticated using (true) with check (true);

drop policy if exists "staff manages settings" on public.settings;
create policy "staff manages settings" on public.settings
  for all to authenticated using (true) with check (true);


-- гость: прочитать тексты и фотографии — из них собирается страница
drop policy if exists "anon reads content" on public.content;
create policy "anon reads content" on public.content
  for select to anon using (true);

drop policy if exists "staff manages content" on public.content;
create policy "staff manages content" on public.content
  for all to authenticated using (true) with check (true);

-- Учётная запись для входа в панель заводится руками:
-- Authentication → Users → Add user (почта и пароль). Регистрация с сайта
-- не нужна и намеренно не включается.
