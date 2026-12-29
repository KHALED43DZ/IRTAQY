-- إرتقِ IRTAQY v2.14 — نبضة لإبقاء المشروع نشطاً + فهارس لتسريع الاستعلامات
-- الصق في Supabase ← SQL Editor ← New query ← Run (يمكن تشغيله أكثر من مرة)

-- 1) دالة النبضة: تستدعيها خدمة مراقبة كل بضع ساعات فتولّد نشاطاً حقيقياً على قاعدة البيانات
create or replace function ping() returns json language sql security definer set search_path = public as $$
  select json_build_object('ok', true, 'n', (select count(*) from settings), 't', now())
$$;
revoke execute on function ping() from public;
grant execute on function ping() to anon, authenticated;

-- 2) فهارس على الأعمدة الكثيرة الاستعمال
create index if not exists idx_subs_teacher on subscriptions (teacher_id, status);
create index if not exists idx_subs_student on subscriptions (student_id, status);
create index if not exists idx_att_teacher_day on attendance (teacher_id, day desc);
create index if not exists idx_tickets_student on join_tickets (student_id, created_at);
create index if not exists idx_tickets_expires on join_tickets (expires_at);
create index if not exists idx_upg_teacher on upgrade_requests (teacher_id, status);
create index if not exists idx_upg_status on upgrade_requests (status, created_at desc);

-- 3) فحص: يجب أن ترجع {"ok": true, ...}
select ping();
