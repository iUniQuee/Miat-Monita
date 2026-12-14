-- ============================================================
-- МИАТ Монита: нэвтрэх кодоо мартсан гишүүнд нэг удаагийн код
--
-- Supabase Dashboard → SQL Editor дээр энэ файлыг бүхэлд нь нэг
-- удаа ажиллуулна уу. Дахин ажиллуулж болно (idempotent).
--
-- Энэ файл зөвхөн ШИНЭ хүснэгт, ШИНЭ функц нэмнэ. Одоо байгаа
-- profiles, event_dates, assignments хүснэгтийн мөр, бүтэц,
-- нэвтрэлтийн урсгалыг өөрчлөхгүй.
--
-- Урсгал:
--   1) Гишүүн "Кодоо мартсан" дарж sign code-оо илгээнэ →
--      request_code_reset() нь code_requests мөр үүсгэнэ (pending).
--   2) Админ "Код үүсгэх" дарна → issue_one_time_code() нь
--      8 тэмдэгтийн кодыг bcrypt-ээр хадгалж, 24 цаг хүчинтэй болгоно.
--   3) Гишүүн кодоо оруулна → redeem_code_and_set_password() нь
--      кодыг шалгаж, нэг удаа ашиглана (used) ба нууц үгийг солино.
-- ============================================================

-- 0. pgcrypto (bcrypt) ---------------------------------------
-- Supabase дээр анхнаасаа extensions schema-д байдаг.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pgcrypto') then
    create extension pgcrypto with schema extensions;
  end if;
end;
$$;

-- 1. Хүснэгт -------------------------------------------------

create table if not exists public.code_requests (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  sign_code   text not null,
  status      text not null default 'pending'
              check (status in ('pending', 'issued', 'used', 'expired')),
  -- Нэг удаагийн кодын bcrypt хэш. Тод код хадгалахгүй.
  code_hash   text,
  -- Буруу оролдлогын тоо. 5 хүрвэл хүсэлт хүчингүй болно.
  attempts    integer not null default 0,
  expires_at  timestamptz,
  issued_at   timestamptz,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists code_requests_status_created_idx
  on public.code_requests (status, created_at desc);

-- 2. Функцууд ------------------------------------------------
-- Бүгд security definer: хүснэгт болон auth.users-ыг зөвхөн
-- функц дотроос уншиж, бичнэ. Гаднаас шууд эрх өгөхгүй.

-- 2.1 Гишүүн хүсэлт илгээнэ (anon дуудна).
create or replace function public.request_code_reset(p_sign_code text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code    text := upper(btrim(coalesce(p_sign_code, '')));
  v_profile public.profiles%rowtype;
  v_recent  integer;
begin
  if v_code = '' then
    raise exception 'sign_code_required';
  end if;

  select * into v_profile
  from public.profiles p
  where p.sign_code = v_code;

  -- Нэвтрэх бүртгэлгүй мөр (жишээ: туршилтын гишүүн) бол сэргийлнэ.
  if not found or v_profile.user_id is null then
    raise exception 'sign_code_not_found';
  end if;

  -- Давхар дарахаас сэргийлж 60 секундэд нэг л хүсэлт үүсгэнэ.
  select count(*) into v_recent
  from public.code_requests r
  where r.profile_id = v_profile.id
    and r.created_at > now() - interval '60 seconds';

  if v_recent > 0 then
    return;
  end if;

  -- Өмнөх ашиглагдаагүй хүсэлт, кодыг хүчингүй болгоно.
  update public.code_requests
     set status = 'expired'
   where profile_id = v_profile.id
     and status in ('pending', 'issued');

  insert into public.code_requests (profile_id, sign_code)
  values (v_profile.id, v_profile.sign_code);
end;
$$;

-- 2.2 Админ нэг удаагийн код үүсгэнэ.
-- Кодыг браузер дээр үүсгэж, энд зөвхөн тод кодыг дамжуулна.
-- Функц bcrypt хэш л хадгална; тод код сервер дээр үлдэхгүй.
create or replace function public.issue_one_time_code(p_request_id uuid, p_code text)
returns timestamptz
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code    text := upper(btrim(coalesce(p_code, '')));
  v_expires timestamptz := now() + interval '24 hours';
  v_row     public.code_requests%rowtype;
begin
  if not public.is_admin() then
    raise exception 'admin_only';
  end if;

  if char_length(v_code) < 6 then
    raise exception 'one_time_code_invalid';
  end if;

  select * into v_row from public.code_requests where id = p_request_id;

  if not found then
    raise exception 'request_not_found';
  end if;

  if v_row.status = 'used' then
    raise exception 'request_already_used';
  end if;

  update public.code_requests
     set code_hash  = crypt(v_code, gen_salt('bf')),
         status     = 'issued',
         attempts   = 0,
         issued_at  = now(),
         expires_at = v_expires,
         used_at    = null
   where id = p_request_id;

  return v_expires;
end;
$$;

-- 2.3 Гишүүн кодоо ашиглаж, шинэ нууц үг тавина (anon дуудна).
-- Амжилттай бол код used болж, auth.users.encrypted_password солигдоно.
create or replace function public.redeem_code_and_set_password(
  p_sign_code    text,
  p_code         text,
  p_new_password text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_sign    text := upper(btrim(coalesce(p_sign_code, '')));
  v_code    text := upper(btrim(coalesce(p_code, '')));
  v_profile public.profiles%rowtype;
  v_req     public.code_requests%rowtype;
  v_email   text;
begin
  if char_length(coalesce(p_new_password, '')) < 6 then
    raise exception 'password_too_short';
  end if;

  -- bcrypt 72 байтаас урт нууц үгийг хүлээж авахгүй.
  if char_length(p_new_password) > 72 then
    raise exception 'password_too_long';
  end if;

  select * into v_profile
  from public.profiles p
  where p.sign_code = v_sign;

  if not found or v_profile.user_id is null then
    raise exception 'sign_code_not_found';
  end if;

  select * into v_req
  from public.code_requests r
  where r.profile_id = v_profile.id
    and r.status = 'issued'
  order by r.issued_at desc nulls last
  limit 1;

  if not found then
    raise exception 'code_not_found';
  end if;

  if v_req.expires_at is null or v_req.expires_at <= now() then
    update public.code_requests set status = 'expired' where id = v_req.id;
    raise exception 'code_expired';
  end if;

  if v_req.attempts >= 5 then
    update public.code_requests set status = 'expired' where id = v_req.id;
    raise exception 'code_attempts_exceeded';
  end if;

  if v_req.code_hash is null or crypt(v_code, v_req.code_hash) <> v_req.code_hash then
    update public.code_requests
       set attempts = attempts + 1,
           status = case when attempts + 1 >= 5 then 'expired' else status end
     where id = v_req.id;
    raise exception 'code_incorrect';
  end if;

  -- Нэвтрэлт sign code-оос имэйл үүсгэдэг (authEmailFor). Тиймээс
  -- auth.users.email нь "<sign_code>@monita.mn" байх ёстой. Зөрүүтэй
  -- бол нууц үг сольсон ч гишүүн нэвтэрч чадахгүй тул урьдчилан
  -- зогсоож, админд мэдэгдэнэ.
  select u.email into v_email
  from auth.users u
  where u.id = v_profile.user_id;

  if v_email is null
     or lower(v_email) <> lower(v_profile.sign_code) || '@monita.mn' then
    raise exception 'auth_email_mismatch';
  end if;

  update auth.users
     set encrypted_password = crypt(p_new_password, gen_salt('bf')),
         updated_at = now()
   where id = v_profile.user_id;

  update public.code_requests
     set status = 'used', used_at = now()
   where id = v_req.id;
end;
$$;

-- 3. RLS -----------------------------------------------------
-- anon-д хүснэгтийн эрх өгөхгүй. Хүсэлт оруулах нь зөвхөн
-- request_code_reset() функцээр дамжина. Ингэснээр гадны хүн
-- code_hash, expires_at, status зэрэг баганыг бичиж чадахгүй.

alter table public.code_requests enable row level security;

drop policy if exists "code_requests_select_admin" on public.code_requests;
create policy "code_requests_select_admin" on public.code_requests
  for select to authenticated
  using (public.is_admin());

-- 4. Эрхүүд --------------------------------------------------

grant usage on schema public to anon, authenticated;

-- Зөвхөн функцээр удирдана: хүснэгтэд шууд бичих эрх өгөхгүй.
revoke all on public.code_requests from anon, authenticated;
grant select on public.code_requests to authenticated;

revoke all on function public.request_code_reset(text) from public;
revoke all on function public.issue_one_time_code(uuid, text) from public;
revoke all on function public.redeem_code_and_set_password(text, text, text) from public;

grant execute on function public.request_code_reset(text) to anon, authenticated;
grant execute on function public.redeem_code_and_set_password(text, text, text) to anon, authenticated;
-- Актив код үүсгэх нь зөвхөн админд (функц дотор is_admin() шалгана).
grant execute on function public.issue_one_time_code(uuid, text) to authenticated;

-- ============================================================
-- Шалгах (сонголтоор):
--   select status, sign_code, attempts, expires_at, created_at
--   from public.code_requests order by created_at desc limit 20;
-- ============================================================
