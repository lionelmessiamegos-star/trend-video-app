# SETUP.md — دليل الإعداد والمفاتيح خطوة بخطوة (بالمصري البسيط)

التطبيق **شغال دلوقتي من غير أي مفتاح خارجي** باستخدام:
- مصادر تريند مجانية حقيقية (Google Trends RSS، أخبار جوجل، ويكيبيديا العربية، YouTube oEmbed).
- محرك أفكار تجريبي واضح ومكتوب عليه **`mock_ai`** عشان تجرب كل الشاشات من غير ما تدفع مليم.

لما تحب تشغل **الذكاء الاصطناعي الحقيقي** أو **YouTube Data API**، اتبع الخطوات دي واحدة واحدة.

---

## 1. فين بتحط المفاتيح؟
في فولدر المشروع الرئيسي (`/home/hatch/workspace/trend-video-app` أو نفس الفولدر عندك)، اعمل ملف اسمه `.env.local` (انسخ `.env.example`):

```bash
cp .env.example .env.local
```

> **مهم جداً:** ملف `.env.local` متجاهَل في Git ومش بيترفع على الإنترنت أبداً. **أبداً** ما تبعتش مفاتيحك لحد أو تحطها في كود الواجهة.

---

## 2. مفاتيح الأمان الأساسية (مهمة قبل النشر أونلاين)

افتح التيرمينال وشغّل الأمر ده مرتين عشان يطلعلك نص عشوائي قوي:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

وحط الناتج في `.env.local`:
```env
SESSION_SECRET=الناتج_الأول_هنا
CRON_SECRET=الناتج_التاني_هنا
```
- **التكلفة:** مجاني تماماً.
- **لو بتجرب على جهازك بس:** التطبيق بيعمل `SESSION_SECRET` تلقائي جوه `data/.session_secret`، لكن **`CRON_SECRET`** مطلوب لو عايز تستدعي `/api/cron/collect` من جدول زمني خارجي.

---

## 3. اختيار مزوّد الذكاء الاصطناعي (اختار واحد بس)

التطبيق بيشتغل بنظام **مستويين**:
- **موديل سريع ورخيص (`AI_MODEL_FAST`)**: للتصنيف وتوليد المرشحات والنقد.
- **موديل أقوى (`AI_MODEL_STRONG`)**: لكتابة السيناريو النهائي وتكييف المنصات.

### الخيار أ: Google Gemini (أرخص وأسهل للبداية)
1. ادخل على **Google AI Studio**: `https://aistudio.google.com/apikey`
2. سجّل دخول بحساب جوجل واضغط **Create API key**.
3. انسخ المفتاح وحطه في `.env.local`:
```env
AI_PROVIDER=gemini
GEMINI_API_KEY=AIza...مفتاحك_هنا
AI_MODEL_FAST=gemini-2.5-flash
AI_MODEL_STRONG=gemini-2.5-pro
```
- **التكلفة التقريبية:** في طبقة مجانية محدودة للبداية، وبعدها الدفع حسب الاستخدام (في حدود **$0.50 – $5 في الشهر** لمستخدم نشط أو عدد قليل من المستخدمين). تأكد من الأسعار الحالية على صفحة أسعار Gemini قبل التفعيل.

### الخيار ب: OpenAI (GPT)
1. ادخل على `https://platform.openai.com/api-keys`
2. اعمل حساب واشحن رصيد بسيط (مثلاً $5) واضغط **Create new secret key**.
3. حط المفتاح في `.env.local`:
```env
AI_PROVIDER=openai
OPENAI_API_KEY=sk-...مفتاحك_هنا
AI_MODEL_FAST=gpt-4o-mini
AI_MODEL_STRONG=gpt-4o
```
- **التكلفة التقريبية:** حوالي **$1 – $10 في الشهر** للاستخدام الخفيف والمتوسط.

### الخيار ج: Anthropic (Claude)
1. ادخل على `https://console.anthropic.com/settings/keys`
2. اعمل حساب واضغط **Create Key**.
3. حط المفتاح في `.env.local`:
```env
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...مفتاحك_هنا
AI_MODEL_FAST=claude-haiku-4-5
AI_MODEL_STRONG=claude-sonnet-4-20250514
```
- **التكلفة التقريبية:** حوالي **$2 – $15 في الشهر** حسب عدد مرات التوليد.

---

## 4. مفتاح YouTube Data API v3 (مجاني — اختياري بس مفيد جداً)

بيضيفلك الفيديوهات الأكثر رواجاً (Most Popular) في مصر مباشرة من يوتيوب الرسمي.

1. ادخل على **Google Cloud Console**: `https://console.cloud.google.com/`
2. اعمل مشروع جديد (New Project).
3. من **APIs & Services -> Library** دوّر على **YouTube Data API v3** واعمل **Enable**.
4. من **APIs & Services -> Credentials** اضغط **Create Credentials -> API key**.
5. (مهم للأمان) اعمل **Restrict key** وخليه خاص بـ `YouTube Data API v3` بس.
6. حطه في `.env.local`:
```env
YOUTUBE_API_KEY=مفتاحك_هنا
```
- **التكلفة:** **مجاني** ضمن حصة 10,000 وحدة يومياً (كل طلب `videos.list` بياخد وحدة واحدة بس).

---

## 5. حدود الإنفاق (عشان الفاتورة متزيدش أبداً)

تقدر تضبطها من `.env.local` أو مباشرة من **لوحة الإدارة (`/admin`) -> التكاليف والحدود**:
```env
AI_DAILY_LIMIT_USD=2.00
AI_MONTHLY_LIMIT_USD=25.00
TREND_COLLECT_INTERVAL_MINUTES=180
```
أول ما الصرف يوصل الحد اليومي أو الشهري، التوليد بالذكاء الاصطناعي بيقف لوحده فوراً.

---

## 6. المزوّد المدفوع لبيانات TikTok / Instagram (معطّل افتراضياً)

```env
PAID_SOCIAL_PROVIDER_ENABLED=false
PAID_SOCIAL_PROVIDER_KEY=
```
**سيبه `false`** لحد ما تقرر فعلياً تدفع. المزودين غير الرسميين (زي Apify أو RapidAPI) بيتكلفوا غالباً **$15 – $49 في الشهر**، وممكن بعضهم يتعارض مع شروط استخدام المنصات. التطبيق مصمم يشتغل من غيره بمصادر مجانية + روابط المستخدمين + الميمز الموثقة.

---

## 7. بعد ما تعدّل `.env.local`

أعد بناء وتشغيل التطبيق عشان يقرأ المفاتيح الجديدة:
```bash
npm run app
```
وبعدين ادخل بحساب المشرف على `/admin` واتأكد إن اسم المزوّد النشط وحالة `YouTube Data API` ظهروا صح.


---

## قاعدة بيانات دائمة على Vercel (Turso — مجاني وبدون بطاقة)

من غير الخطوة دي، قاعدة SQLite على Vercel مؤقتة (`/tmp`): الحسابات والأفكار
ومفتاح Gemini ممكن يختفوا مع إعادة التشغيل أو النشر.

1. ادخل https://turso.tech وسجّل بحساب GitHub (الخطة المجانية بدون بطاقة).
2. اعمل قاعدة بيانات جديدة اسمها مثلاً `trend-video-app`.
3. من صفحة القاعدة انسخ **Database URL** (بيبدأ بـ `libsql://`) واعمل
   **Auth Token**.
4. في Vercel ← المشروع ← Settings ← Environment Variables ضيف لبيئتي
   Production وPreview:
   - `TURSO_DATABASE_URL` = رابط القاعدة
   - `TURSO_AUTH_TOKEN` = التوكن
5. اعمل Redeploy. التطبيق هيعمل الجداول تلقائياً أول مرة، وبعدها الحسابات
   والأفكار والمفتاح ثابتين. مفتاح Gemini اللي العميل بيضيفه من الإعدادات
   بيتحفظ مشفّر في القاعدة، وكمان نسخة مشفّرة في كوكي الجلسة كاحتياط.
