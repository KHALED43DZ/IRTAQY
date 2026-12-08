-- إرتقِ IRTAQY v2.9.1 — إلغاء نظام نسبة المنصة من اشتراكات التلاميذ (الربح من اشتراك الأستاذ فقط)
-- الصق في Supabase ← SQL Editor ← New query ← Run (يمكن تشغيله أكثر من مرة)
update teachers set fee_pct = 0;
alter table teachers alter column fee_pct set default 0;
update subscriptions set fee_dzd = 0;
delete from fee_settlements;
