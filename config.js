/* إرتقِ | IRTAQY — إعدادات التطبيق */
window.IRTAQY_CONFIG = {
  VERSION: "2.11.2",
  // بيانات مشروع Supabase (انظر SETUP.md). اتركها فارغة لاستعمال الحصة السريعة فقط.
  SUPABASE_URL: "https://ypiyozfqmbtwwagkmgoe.supabase.co",
  SUPABASE_KEY: "sb_publishable_SPJVluhBnM2VKbb7EDjjRA_om-3Tw46",
  ID_PREFIX: "irtaqy-",
  MAX_STUDENTS: 8,           // الحد الأقصى للتلاميذ في الحصة الواحدة (نسخة التجربة)
  QUALITY: {                 // جودة فيديو الأستاذ
    low: { width: 320, height: 240, frameRate: 12 },
    mid: { width: 640, height: 480, frameRate: 15 }
  },
  // خوادم STUN/TURN. خوادم TURN العامة المجانية قد تكون بطيئة أو محدودة،
  // ويمكنك استبدالها بحساب مجاني من metered.ca أو Cloudflare لاحقاً.
  // لتحسين الاتصال على شبكات الهاتف: أنشئ حساباً مجانياً في metered.ca (خوادم TURN)
  // وانسخ الخوادم والبيانات التي يعطيك إياها هنا لتضاف تلقائياً:
  CUSTOM_ICE_SERVERS: [
    // { urls: "turn:YOUR_SUBDOMAIN.metered.live:443?transport=tcp", username: "YOUR_USER", credential: "YOUR_PASS" }
  ],
  ICE_SERVERS: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:global.stun.twilio.com:3478" },
    { urls: ["turn:openrelay.metered.ca:80", "turn:openrelay.metered.ca:443", "turns:openrelay.metered.ca:443?transport=tcp"],
      username: "openrelayproject", credential: "openrelayproject" }
  ]
};
