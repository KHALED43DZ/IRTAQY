-- إرتقِ IRTAQY v2.9 — الصق في Supabase ← SQL Editor ← New query ← Run (يمكن تشغيله أكثر من مرة)

-- 1) أعمدة الخطة والتجربة
alter table teachers add column if not exists plan_until date;
alter table teachers add column if not exists trial_seconds int not null default 0;
alter table teachers add column if not exists trial_at timestamptz;

-- 2) إعدادات المنصة (الأسعار وبيانات الدفع)
create table if not exists settings(key text primary key, value text);
insert into settings(key, value) values ('price_monthly',''), ('price_yearly',''), ('pay_info','') on conflict (key) do nothing;
alter table settings enable row level security;
drop policy if exists st_sel on settings;
create policy st_sel on settings for select to authenticated using (true);
grant select on settings to authenticated;

-- 3) طلبات الترقية
create table if not exists upgrade_requests(
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers,
  plan text not null check (plan in ('monthly','yearly')),
  amount_dzd int,
  payment_ref text,
  status text not null default 'pending' check (status in ('pending','active','rejected')),
  created_at timestamptz default now(),
  confirmed_at timestamptz
);
alter table upgrade_requests enable row level security;
drop policy if exists u_sel on upgrade_requests;
create policy u_sel on upgrade_requests for select to authenticated using (teacher_id = auth.uid() or is_admin());
grant select on upgrade_requests to authenticated;

-- 4) الدوال
create or replace function request_upgrade(p_plan text, p_ref text) returns void language plpgsql security definer set search_path=public as $$
declare price int;
begin
  if not exists (select 1 from teachers where id = auth.uid()) then raise exception 'not teacher'; end if;
  if p_plan not in ('monthly','yearly') then raise exception 'bad plan'; end if;
  if exists (select 1 from upgrade_requests where teacher_id = auth.uid() and status = 'pending') then raise exception 'pending exists'; end if;
  select coalesce(nullif(value,'')::int, 0) into price from settings where key = 'price_' || p_plan;
  insert into upgrade_requests(teacher_id, plan, amount_dzd, payment_ref) values (auth.uid(), p_plan, price, left(p_ref, 80));
end $$;

create or replace function decide_upgrade(p_id uuid, p_ok boolean) returns void language plpgsql security definer set search_path=public as $$
declare r upgrade_requests; base date;
begin
  if not is_admin() then raise exception 'not admin'; end if;
  select * into r from upgrade_requests where id = p_id and status = 'pending';
  if not found then raise exception 'not found'; end if;
  if p_ok then
    select greatest(coalesce(plan_until, current_date), current_date) into base from teachers where id = r.teacher_id;
    update teachers set plan_until = base + (case r.plan when 'yearly' then 365 else 30 end) where id = r.teacher_id;
    update upgrade_requests set status = 'active', confirmed_at = now() where id = p_id;
  else
    update upgrade_requests set status = 'rejected' where id = p_id;
  end if;
end $$;

create or replace function admin_set_setting(p_key text, p_value text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'not admin'; end if;
  if p_key not in ('price_monthly','price_yearly','pay_info') then raise exception 'bad key'; end if;
  if p_key like 'price_%' and p_value <> '' and p_value !~ '^[0-9]{1,9}$' then raise exception 'bad price'; end if;
  insert into settings(key, value) values (p_key, left(p_value, 200)) on conflict (key) do update set value = excluded.value;
end $$;

create or replace function add_trial_seconds(p_sec int) returns int language plpgsql security definer set search_path=public as $$
declare s int;
begin
  if not exists (select 1 from teachers where id = auth.uid()) then return 0; end if;
  update teachers set trial_seconds = trial_seconds + least(greatest(p_sec, 0), 120), trial_at = now()
   where id = auth.uid() and (trial_at is null or now() - trial_at >= interval '50 seconds');
  select trial_seconds into s from teachers where id = auth.uid();
  return s;
end $$;

grant execute on function request_upgrade(text, text) to authenticated;
grant execute on function decide_upgrade(uuid, boolean) to authenticated;
grant execute on function admin_set_setting(text, text) to authenticated;
grant execute on function add_trial_seconds(int) to authenticated;
