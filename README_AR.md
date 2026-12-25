# MaxHRM | HxM — حزمة النشر الفوري (مربوطة بـ Supabase)

تم إعداد `config.js` وتفعيل محوّل الربط الآمن **للقراءة فقط** (`readOnlyMode: true`) داخل `index.html`.
- الرابط العام: `https://grwptanungnqllvpqeag.supabase.co`
- المفتاح المستخدم: المفتاح العام `sb_publishable_...` فقط (صفر أسرار برمجية).

## خطوات النشر من الموبايل (خلال دقيقتين)
1. فك الضغط عن الملف `MaxHRM-Live-Ready.zip` على هاتفك أو ارفعه مباشرة عبر **Cloudflare Pages → Direct Upload** (أو إلى مستودع **GitHub خاص Private** مربوط بـ Cloudflare Pages).
2. تأكد من رفع الملفات الأربعة في نفس المجلد (`index.html`, `config.js`, `_headers`, `README_AR.md`).
3. قبل مشاركة الرابط مع الفريق، شغّل فحص **RLS** في Supabase SQL Editor:
```sql
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND (tablename LIKE 'bk_%' OR tablename LIKE '%_bak_%' OR tablename LIKE 'snap_%')
ORDER BY tablename;
```
