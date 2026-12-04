-- إرتقِ IRTAQY v2.8 — الصق في Supabase ← SQL Editor ← New query ← Run (يمكن تشغيله أكثر من مرة)

-- 1) سجل الحضور
create table if not exists attendance(
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers,
  student_id uuid not null references profiles,
  student_name text,
  day date not null default current_date,
  unique(teacher_id, student_id, day)
);
alter table attendance enable row level security;
drop policy if exists a_sel on attendance;
create policy a_sel on attendance for select to authenticated using (teacher_id=auth.uid() or student_id=auth.uid() or is_admin());
grant select on attendance to authenticated;

-- 2) تسجيل الحضور تلقائياً عند قبول تذكرة الدخول
create or replace function redeem_ticket(p_ticket uuid) returns text language plpgsql security definer set search_path=public as $$
declare n text; sid uuid;
begin
  select j.student_id, p.full_name into sid, n from join_tickets j join profiles p on p.id=j.student_id
   where j.id=p_ticket and j.teacher_id=auth.uid() and j.expires_at>now();
  if sid is null then return null; end if;
  insert into attendance(teacher_id, student_id, student_name) values(auth.uid(), sid, n) on conflict (teacher_id, student_id, day) do nothing;
  return n;
end $$;
grant execute on function redeem_ticket(uuid) to authenticated;

-- 3) تعديل نسبة المنصة (للمدير فقط)
create or replace function admin_set_fee(p_teacher uuid, p_pct int) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'not admin'; end if;
  if p_pct < 0 or p_pct > 100 then raise exception 'bad pct'; end if;
  update teachers set fee_pct = p_pct where id = p_teacher;
end $$;
grant execute on function admin_set_fee(uuid, int) to authenticated;
