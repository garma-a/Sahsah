# Handoff: server content fixes (December 2026)

Written 2026-12-17 against `main` at `2efd65b`. It is for whoever owns the site content in the AdminJS dashboard and, for item 5, `web_app/backend`. It comes from a whole-app test of the phone app on the Android emulator. No server code or content was changed.

How each item was found is stated. "Live" means read from `https://sa7sa7.cc` or `https://api.sa7sa7.cc/api/v1/...` on 2026-12-17. The website and the app show the same text, because both read `GET /v1/pages/{slug}` and `GET /v1/promo-posters`.

## At a glance

| # | Item | Who | Priority |
| --- | --- | --- | --- |
| 1 | Privacy page still has draft placeholders | owner decides, staff edits | Before store release |
| 2 | Terms page still has draft placeholders and unmade decisions | owner (with legal) decides, staff edits | Before store release |
| 3 | Terms say all payments go through Paymob, but the app sells through Google Play and the App Store | owner (with legal) decides, staff edits | Before store release |
| 4 | FAQ tells app users they don't need an app; two Franco page titles are English | staff edits | Small |
| 5 | Home slides have no Franco text | staff now, backend later | Soon |

Items 1 to 4 are text edits in the dashboard: **Public site** → the page → edit → publish. They need no deploy. Edit both the Arabic body (`bodyAr`) and the Franco body (`bodyFranco`). Both have the same placeholders.

## 1. Privacy page still has draft placeholders

- **Where:** the `privacy` row in `public_pages`, edited from the dashboard (`src/admin/public-site/service.ts`). The text is not in the repository: staff typed it.
- **Live, Arabic.** The Franco body has the same, for example "A5er ta7dis: [tarikh el nashr]".
  - `آخر تحديث: [تاريخ النشر]`. **Delete this line.** The app and the website already print the real date from the page's `updatedAt`, so the page shows two dates, one of them a placeholder.
  - `و كذا شركه اخرى` ("and some other company"), under the list of service providers. Name each remaining provider (for example the hosting and database company) or delete the line. A vague line weakens the policy.
  - `خلال [٣٠ يوم]`: how long after an account is deleted its data is erased. Confirm the number, then remove the brackets.
  - `خلال [١٤ يوم]`: how fast a data request is answered. Confirm, then remove the brackets.
  - `[١٨] سنة`: the minimum age for an account and for paying. Confirm, then remove the brackets.
- **Done when:** the privacy page in both languages has no `[` or `]` left, and every provider is named.
- **Evidence:** Live.

## 2. Terms page still has draft placeholders and unmade decisions

- **Where:** the `terms` row in `public_pages`.
- **Live, Arabic.** The Franco body matches.
  - `آخر تحديث: [تاريخ النشر]`. Delete, as in item 1.
  - `[١٨] سنة`. Confirm, as in item 1.
  - `التوكنز [مالهاش تاريخ انتهاء / بتنتهي بعد ... من الشراء]`. **A decision is still open:** do tokens expire? Pick one and write it out.
  - The whole refund section is a bracketed draft: `[سياسة الاسترجاع اللي هيتفق عليها. مثال: …]`. **A decision is still open:** the refund policy. Write the agreed one.
  - `آخر [٣] شهور`: the liability cap. Confirm, then remove the brackets.
  - `قدام [محاكم القاهرة]`: the courts for disputes. Confirm, then remove the brackets.
- **Done when:** no brackets are left and the two open decisions are written as rules.
- **Evidence:** Live.

## 3. Terms say all payments go through Paymob

- **Live:** the payment section says `الدفع بيتم عن طريق Paymob بالكارت أو المحفظة`, and the refund draft talks about returning money for unused tokens.
- **Why it matters:** the app sells tokens only through Google Play and the App Store ([ADR 0009](../adr/0009-native-store-purchases.md)). There the store takes the payment and handles refunds under its own rules. The same terms page is shown inside the app (More → الشروط والأحكام).
- **Suggested fix:** say that on the website payment goes through Paymob, and in the app through Google Play or the App Store, whose own refund rules apply to those purchases. The gifts paragraph is website-only too; say so.
- **Nothing to change in the app:** the app already hides slides that sell tokens (`sellsTokens` in `mobile_app/lib/data/catalog.dart`), so the live "خصم … NEW27" slide does not appear there.
- **Evidence:** Live, and read.

## 4. FAQ wording and Franco page titles

- **FAQ (`faq` row):** the answer to `محتاج أنزل أبلكيشن؟` starts `لأ. افتح الموقع على التلفزيون أو اللابتوب…`. Inside the app this reads oddly. Suggested: "مش لازم: تقدر تلعب من الموقع على التلفزيون أو اللابتوب، أو من الأبلكيشن. والباقي يدخلوا من موبايلاتهم بكود الغرفة أو الـQR." Do the same in Franco.
- **Franco titles (`titleFranco`):** `privacy` is "Privacy and Policy" and `terms` is "Terms of Use", in English, while the FAQ's is Franco ("As2ela btetsa2al ketir"). Suggested: "Seyaset el khososeya" and "El shorout wel a7kam". At the least, fix "Privacy and Policy" to "Privacy Policy".
- **Evidence:** Live, from `GET /v1/pages/{slug}?language=franco`.

## 5. Home slides have no Franco text

- **What happens:** in Franco, the Home slideshow still shows Arabic slides ("ازاي العب / يلا مستني ايه", "تابعونا"). Seen on the emulator; the website is the same.
- **Why:** `promo_posters` has one `title`, `body`, `tag` and `link_label` (`web_app/backend/src/database/schema/public.ts`), and `GET /v1/promo-posters` takes no language. Announcements already have `title_franco` and `body_franco`, and take `?language=`.
- **Now, no code:** staff can write slide text that reads fine in both (short brand words, like the "Instagram, TikTok and Facebook" line already does), or accept Arabic for Franco users.
- **Later, backend:**
  - Add optional `title_franco`, `body_franco`, `tag_franco` and `link_label_franco` to `promo_posters`, with the same bounds as the Arabic columns.
  - Add the fields to the dashboard's poster form.
  - Have `GET /v1/promo-posters` take `?language=franco|ar` and fall back to Arabic per field, as announcements do.
  - The poster cache in `src/gameplay/site/site.ts` (`posterCache`) must then be kept per language.
- **Then the app:** one small change: send `language` with `promoPosters()` (`mobile_app/lib/core/api/sahsah_api.dart`) and reload the slides when the language changes. Tell the app side when the API is live.
- **Done when:** a slide with Franco text shows it in Franco on both the website and the app, and a slide without Franco text still shows its Arabic.
- **Evidence:** emulator, live API, and read.

## Not checked

- The `about` page was not read for placeholders.
- No other dashboard content was checked: category texts, question texts or past announcements.
