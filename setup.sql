-- إرتقِ IRTAQY v2.0 — الصق هذا الملف كاملاً في Supabase ← SQL Editor ← Run
create table profiles(id uuid primary key references auth.users on delete cascade, full_name text not null, role text not null default 'student' check(role in('student','teacher','admin')), phone text, created_at timestamptz default now());
create table teachers(id uuid primary key references profiles on delete cascade, subject text, level text, price_dzd int default 1000, payment_info text, room_code text unique not null, open_room boolean default false, fee_pct int default 20 check(fee_pct between 0 and 100));
create table subscriptions(id uuid primary key default gen_random_uuid(), student_id uuid not null references profiles, student_name text, teacher_id uuid not null references teachers, status text default 'pending' check(status in('pending','active','rejected')), months int default 1 check(months between 1 and 12), amount_dzd int, fee_dzd int default 0, payment_ref text, created_at timestamptz default now(), confirmed_at timestamptz, ends_on date);
create table fee_settlements(id uuid primary key default gen_random_uuid(), teacher_id uuid not null references teachers, amount_dzd int not null, note text, created_at timestamptz default now());
create table join_tickets(id uuid primary key default gen_random_uuid(), student_id uuid not null, teacher_id uuid not null, expires_at timestamptz not null);

create function is_admin() returns boolean language sql security definer stable set search_path=public as $$ select exists(select 1 from profiles where id=auth.uid() and role='admin') $$;

create function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare r text := case when new.raw_user_meta_data->>'role'='teacher' then 'teacher' else 'student' end; c text;
begin
  insert into profiles(id,full_name,role,phone) values(new.id, coalesce(nullif(left(new.raw_user_meta_data->>'full_name',60),''),'مستخدم'), r, left(new.raw_user_meta_data->>'phone',20));
  if r='teacher' then
    loop c := upper(substr(md5(random()::text||clock_timestamp()::text),1,6)); exit when not exists(select 1 from teachers where room_code=c); end loop;
    insert into teachers(id,room_code) values(new.id,c);
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function request_subscription(p_teacher uuid, p_months int, p_ref text) returns void language plpgsql security definer set search_path=public as $$
declare t teachers; n text;
begin
  select * into t from teachers where id=p_teacher; if not found then raise exception 'teacher not found'; end if;
  if exists(select 1 from subscriptions where student_id=auth.uid() and teacher_id=p_teacher and status='pending') then raise exception 'pending exists'; end if;
  select full_name into n from profiles where id=auth.uid();
  insert into subscriptions(student_id,student_name,teacher_id,months,amount_dzd,payment_ref) values(auth.uid(),n,p_teacher,p_months,t.price_dzd*p_months,left(p_ref,80));
end $$;

create function decide_subscription(p_id uuid, p_ok boolean) returns void language plpgsql security definer set search_path=public as $$
declare s subscriptions; t teachers; base date;
begin
  select * into s from subscriptions where id=p_id and teacher_id=auth.uid() and status='pending'; if not found then raise exception 'not found'; end if;
  if p_ok then
    select * into t from teachers where id=auth.uid();
    select coalesce(max(ends_on),current_date) into base from subscriptions where student_id=s.student_id and teacher_id=s.teacher_id and status='active' and ends_on>current_date;
    update subscriptions set status='active', confirmed_at=now(), fee_dzd=round(amount_dzd*t.fee_pct/100.0), ends_on=base+30*s.months where id=p_id;
  else update subscriptions set status='rejected' where id=p_id; end if;
end $$;

create function get_ticket(p_teacher uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare tk uuid;
begin
  if not (exists(select 1 from teachers where id=p_teacher and open_room) or exists(select 1 from subscriptions where student_id=auth.uid() and teacher_id=p_teacher and status='active' and ends_on>=current_date)) then raise exception 'no access'; end if;
  delete from join_tickets where expires_at<now()-interval '1 day';
  insert into join_tickets(student_id,teacher_id,expires_at) values(auth.uid(),p_teacher,now()+interval '5 minutes') returning id into tk;
  return tk;
end $$;

create function redeem_ticket(p_ticket uuid) returns text language sql security definer set search_path=public as $$
  select p.full_name from join_tickets j join profiles p on p.id=j.student_id where j.id=p_ticket and j.teacher_id=auth.uid() and j.expires_at>now()
$$;

alter table profiles enable row level security; alter table teachers enable row level security;
alter table subscriptions enable row level security; alter table fee_settlements enable row level security; alter table join_tickets enable row level security;
create policy p_sel on profiles for select to authenticated using (id=auth.uid() or role='teacher' or is_admin());
create policy p_upd on profiles for update to authenticated using (id=auth.uid());
create policy t_sel on teachers for select to authenticated using (true);
create policy t_upd on teachers for update to authenticated using (id=auth.uid() or is_admin());
create policy s_sel on subscriptions for select to authenticated using (student_id=auth.uid() or teacher_id=auth.uid() or is_admin());
create policy f_sel on fee_settlements for select to authenticated using (teacher_id=auth.uid() or is_admin());
create policy f_ins on fee_settlements for insert to authenticated with check (is_admin());
revoke update on profiles from authenticated; grant update(full_name,phone) on profiles to authenticated;
revoke update on teachers from authenticated; grant update(subject,level,price_dzd,payment_info,open_room) on teachers to authenticated;
-- نسبة المنصة fee_pct يعدلها المدير فقط من Table Editor.

-- صلاحيات الوصول عبر الواجهة (ضرورية في مشاريع Supabase الجديدة)
grant usage on schema public to anon, authenticated;
grant select on profiles, teachers, subscriptions, fee_settlements to authenticated;
grant insert on fee_settlements to authenticated;
grant execute on function is_admin(), request_subscription(uuid,int,text), decide_subscription(uuid,boolean), get_ticket(uuid), redeem_ticket(uuid) to authenticated;
