-- إرتقِ IRTAQY v2.9.2 — تحصين أمني
-- مهم جداً: ارفع ملفات الإصدار 2.9.2 إلى الموقع أولاً وحدّث الصفحة، ثم شغّل هذا الملف.
-- (لأن الموقع القديم يقرأ عمود الهاتف، وهذا الملف يغلقه عن بقية المستخدمين.)
-- الصق في Supabase ← SQL Editor ← New query ← Run. يمكن تشغيله أكثر من مرة.

-- 1) تذاكر الدخول: صالحة دقيقتين وتُستعمل مرة واحدة فقط، مع حد لعدد الطلبات
alter table join_tickets add column if not exists used_at timestamptz;
alter table join_tickets add column if not exists created_at timestamptz default now();

create or replace function get_ticket(p_teacher uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare tk uuid;
begin
  if auth.uid() is null then raise exception 'no access'; end if;
  if not (exists (select 1 from teachers where id = p_teacher and open_room)
       or exists (select 1 from subscriptions where student_id = auth.uid() and teacher_id = p_teacher and status = 'active' and ends_on >= current_date)) then
    raise exception 'no access';
  end if;
  delete from join_tickets where expires_at < now() - interval '1 day';
  if (select count(*) from join_tickets where student_id = auth.uid() and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'too many requests';
  end if;
  insert into join_tickets(student_id, teacher_id, expires_at) values (auth.uid(), p_teacher, now() + interval '2 minutes') returning id into tk;
  return tk;
end $$;

create or replace function redeem_ticket(p_ticket uuid) returns text language plpgsql security definer set search_path=public as $$
declare n text; sid uuid;
begin
  update join_tickets set used_at = now()
   where id = p_ticket and teacher_id = auth.uid() and expires_at > now() and used_at is null
   returning student_id into sid;
  if sid is null then return null; end if;
  select full_name into n from profiles where id = sid;
  insert into attendance(teacher_id, student_id, student_name) values (auth.uid(), sid, n) on conflict (teacher_id, student_id, day) do nothing;
  return n;
end $$;

-- 2) إخفاء أرقام الهواتف عن بقية المستخدمين (يقرؤها المدير فقط عبر دالة)
revoke select on profiles from authenticated;
grant select (id, full_name, role, created_at) on profiles to authenticated;

create or replace function admin_phones() returns table(uid uuid, phone text) language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'not admin'; end if;
  return query select p.id, p.phone from profiles p;
end $$;

-- 3) صلاحيات الجداول: الحد الأدنى فقط
revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
revoke all on fee_settlements, join_tickets from authenticated;
grant select on teachers, subscriptions, attendance, settings, upgrade_requests to authenticated;
grant update (full_name, phone) on profiles to authenticated;
grant update (subject, level, price_dzd, payment_info, open_room) on teachers to authenticated;

-- 4) صلاحيات الدوال: لا يستدعيها غير المسجلين
revoke execute on all functions in schema public from public, anon;
revoke execute on function handle_new_user() from authenticated;
grant execute on function is_admin(), request_subscription(uuid, int, text), decide_subscription(uuid, boolean),
  get_ticket(uuid), redeem_ticket(uuid), admin_set_fee(uuid, int), request_upgrade(text, text), decide_upgrade(uuid, boolean),
  admin_set_setting(text, text), add_trial_seconds(int), admin_phones() to authenticated;

-- 5) فحص: اعرض ما تملكه الأدوار (يجب ألا يظهر للدور anon أي صلاحية على الجداول)
select table_name, grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and grantee in ('anon', 'authenticated') order by 1, 2, 3;

-- للتراجع في حال أعاق شيئاً (استثنائي): grant select on profiles to authenticated;
