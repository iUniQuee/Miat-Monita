-- Зохион байгуулагчийн Sign code-ийг MIAT2026 болгож солих.
-- Supabase → SQL Editor дээр энэ файлыг бүтнээр нь хуулж Run дарна.
-- Дараа нь MIAT2026 sign code-оор шинэ бүртгэл үүсгэнэ (автоматаар approved болно).

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = auth.uid()
      and p.sign_code = 'MIAT2026'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sign_code text := upper(btrim(coalesce(new.raw_user_meta_data ->> 'sign_code', '')));
  v_phone     text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'phone', '')), '');
begin
  if v_sign_code = '' then
    raise exception 'sign_code_required';
  end if;

  insert into public.profiles (user_id, email, full_name, sign_code, phone, wishlist, status)
  values (
    new.id,
    null,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    v_sign_code,
    v_phone,
    coalesce(new.raw_user_meta_data ->> 'wishlist', ''),
    case when v_sign_code = 'MIAT2026' then 'approved' else 'pending' end
  );

  return new;
end;
$$;

-- Хуучин 1804MB бүртгэл админ эрхгүй болно. Хэрэгтэй бол админ самбараас устгана.
