# NOW — the work in progress (the hand-over sheet)

> **The owner works with several AIs on this project (two Claude accounts and Codex).** When one runs out of
> its limit, the owner opens another and says only **«كمل الشغل»** (or «كمّل»). That means: read this file,
> then carry on from «وين وقفنا» below, on the branch it names, keeping the house rules in `PROJECT_MAP.md`.
>
> **Every AI keeps this file true while it works**, so that whoever comes next can carry on with no
> explanation from the owner:
> - after each finished step, commit and push to your **work branch** (never `main` without «ارفع»);
> - and update «وين وقفنا» here in the same push: what the owner asked (their words), what is done, what is
>   left in order, the branch, and what is not tested yet.
> - Keep it short: replace the old state, do not pile up history (git keeps the history).

---

## وين وقفنا (2026-12-17, Codex)

**Private visual review only.** GitHub branch `جرافيكس` based on 1f9a941. Owner asked to revamp Rafaya's looks while keeping its concept, then send a trial. No production release, no bulletin, no changes to player saves, combat calculations, prices or progression. Run `node scripts/cinema.mjs` and serve `dist/visual`. Details in trials/cinema/README.md.

Changed building models, street rendering, day/night, water, the harbour and fleet, war effects, air and naval launch films, and the illustrated world map. The tour uses local practice data and independent scene triggers. 273 game tests passed together and the browser boot test passed separately with PLAYWRIGHT_BROWSERS_PATH=/tmp/raf11pw. Inspected Chromium and WebKit mobile layouts and the local WebGL renderer. Real device frame rates and thermal behaviour need testing before any proposed release. Wait for the owner's review.

## محفوظ على فرع جرافيكس فقط

آخر طلب «ارفع اخر شي وصلته على مستودع فرعي وخله با اسم جرافيكس». هذه نسخة عمل من الجولة. أضيفت نماذج البطاريات والحصون حسب المستوى، وحركة إطلاق عدّة صواريخ، وتصحيح ظهور مدينة افتراضية في انتقال المشاهد البحرية. لم تُنشر على اللعبة. يبقى توصيل الدفعات المختلطة إلى المشهد في واجهة الحرب، وضبط مواضع الاعتراض والأسطح واختبارها.
