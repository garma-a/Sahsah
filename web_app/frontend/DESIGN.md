# صحصح (Sa7Sa7) design rules

This file describes how Sa7Sa7 looks and sounds. Keep it in the root of the website repo and the app repo. AI coding tools (Claude Code, Cursor, Copilot) read it before building or changing a screen, and so should any developer new to the project.

Version: 25 November 2026. Owner: Ahmed El-Sawah. When the design changes, update this file in the same commit.

## 1. The product in one paragraph

Sa7Sa7 is an Egyptian group trivia game. Two teams play on one screen (TV, laptop or tablet). The host picks 6 categories, each shown as a vintage cinema-style poster, and the teams take turns choosing a category and answering its questions: 6 categories, 36 questions, 3 lifelines (وسائل المساعدة) per team. Players can join from their phones with a room code. Games are paid with tokens bought in EGP. The brand idea is "a living library of Egyptian culture" that brings different generations to the same table.

## 2. Where the design lives

- Screens: `01_screens/` (PNG at 2x). Website is Arabic, right to left. The mobile app is English/Franco, landscape.
- Live design canvas (zoomable, same screens plus notes): https://claude.ai/artifact/YP3hxXs86CcTDVHJeNzfGz, page "Sa7Sa7 final Design".
- Each screen as a standalone HTML file: `09_html-reference/`. Open it in a browser and use the inspector to read exact sizes, colours and spacing. This HTML is a reference, not production code.

The screens show the intended look. They are not pixel-final. Section 12 lists what must stay and what can change.

## 3. Colours

| Name | Hex | Used for |
|---|---|---|
| Navy | `#02011E` | Main text, all borders, hard shadows, dark pages (game, winners, hero) |
| Red | `#FF3131` | Main action buttons, top ticker, Home category headings, team 2 accents, "سؤال اليوم" style tags |
| Dark red | `#A31212` | The shadow under red buttons; bulb strip background |
| Cyan | `#2CC4D9` | Border around red buttons, team 1 colour, info pills |
| Yellow | `#FFD43B` | Selected state, chips, token badge, bulbs, highlights |
| Green | `#2FBF5B` | Success, correct answer, "الباقات" button |
| Cream | `#FCF0DC` | Light page background, text on navy or red |
| White | `#FFFFFF` | Cards and form fields |

The logo has its own blue (`#1B4FA0`). Use it only inside the logo artwork.

Token files: `08_tokens/colors.css`, `08_tokens/tokens.json`, `08_tokens/sa7sa7_colors.dart`.

Rules:
- No gradients on buttons or cards. Flat colour, thick navy border, hard shadow.
- No pastel or grey UI colours outside this list. Disabled states use the same colour at lower opacity.
- Team 1 is cyan, team 2 is yellow, everywhere (score cards, glowing frame on the board, winners page).

## 4. Typography

| Font | Where | Weight |
|---|---|---|
| Cairo | Readable web UI, including questions, answers, instructions, buttons, dialogs, banners, team name inputs, Home poster captions and question points | 600 body, 800 headings, buttons and Home poster captions |
| Rakkas | Gameplay poster titles, promo and cinema-wall lettering, team display names, the “فئات اللعبة” heading and large team scores | 400 |

Home poster captions use Cairo in navy. Score labels and question point values use Cairo.

- Website numbers use Eastern Arabic digits (٠١٢٣٤٥٦٧٨٩): scores, prices, room code, counters.
- The app uses Western digits (0123456789).
- Minimum text size 13px on desktop and app, 14px on the phone join page.

## 5. Shapes and components

The look is "retro game show": thick navy outlines, hard offset shadows with no blur, rounded pills, marquee bulbs.

**White card** (main content container on every light page)
`background #FFFFFF; border 5px solid #02011E; border-radius 28px; box-shadow 0 10px 0 #02011E`

**Main button (CTA)**: "العب!", "يلا نلعب", "ادخل اللعبة", "ادفع"
`background #FF3131; color #FCF0DC; border 5px solid #2CC4D9; border-radius 999px; box-shadow 0 9px 0 #A31212; Cairo 800`
Smaller version: 4px border, `0 6px 0 #A31212` shadow. One main button per screen.

**Secondary pills** (nav, small actions): `border 3px solid #02011E; border-radius 999px; Cairo 800 15px`, filled white, yellow, cyan or green. Navy filled pill for "عندك كود؟ انضم للعبة".

**Category chips** (filters): white pill, 3px navy border; selected chip is yellow.

**Ticker**: red bar across the top of every website page, Cairo 800 text scrolling right to left, navy on Home and cream on other pages, 4px cyan line under it. Content: promotions, payment methods, social handle.

**Marquee bulbs**: yellow bulbs on a dark red strip, slow glow animation (1.6s) and alternate blinking. Used on the hero curve, around the game board and on the winners page. Keep animations subtle and stop them if the user has "reduce motion" on.

**Poster tile** has a 4:5 artwork area, a caption below it and a 3px navy border. Show the full image and leave space around artwork of other proportions. States include available, picked (red "اختار" badge, yellow frame), used up (greyed with a "خلصت!" stamp), and locked/coming soon (dashed dark red border, cream fill, lock icon, "قريباً"). Category help opens with focus on the heading and the description scrolled to the top.

**Team score card**: rounded card in the team colour, team name in Rakkas, members underneath, score in large Rakkas digits, lifeline buttons below. The active team gets a "دوركم!" tag and a glowing frame.

**Question card**: white card that fills most of the screen. Category and points on top, question text large, image if any, timer ring, and under it: like/dislike, "ارجع للسؤال", help. Fullscreen is in the room header, clear of the card and team scores. Leaving the room exits fullscreen, with a site-wide exit control available if fullscreen is still active.

**Icons**: `05_icons/`, 24px grid, 2.4px stroke, rounded ends, navy by default. Use these instead of an icon library so the line weight matches.

## 6. Backdrops

Every page has a backdrop layer behind the content: a full-screen illustration plus a colour wash on top so text stays readable.

- Light pages: cream wash `rgba(252,240,220,x)`. Dark pages: navy wash `rgba(2,1,30,x)`. The wash strength is per page (0.1 to 0.82 in the designs).
- Build it as a setting, not hard-coded, so backdrops can be swapped later without code changes (for example a config or CMS field per page: image + wash colour + wash strength).
- Images are in `03_backdrops/`. `website-current/` holds the ones used in the screens now. `new-set-sketch/` is the newer risograph set; these are meant to replace or join the current ones.

Current defaults:

| Screen | Backdrop | Wash |
|---|---|---|
| Main | stickers-beige | cream 0.1 |
| Confirm | street-wedding | cream 0.5 |
| Lobby | kiosk | cream 0.3 |
| Game | stickers-navy | navy 0.5 |
| Question | cassette-shop | navy 0.82 |
| Winners | poster-wall | navy 0.55 |
| Contact | living-room | cream 0.6 |
| Code, Popup, Account, Gift, Buy | stickers-beige | cream 0.1 to 0.25 |

The backdrop files are 1536×864 and AI-generated. Treat them as placeholders: an illustrator will redraw them at higher resolution before or soon after launch. Use `object-fit: cover` and keep the important part of each image in the middle.

## 7. Artwork

| Asset | Shape | Recommended size | Formats | Upload limit |
| --- | --- | --- | --- | --- |
| Home slideshow promo poster | 4:5 portrait | 1080×1350 px | PNG/JPEG/WebP | 10 MB |
| Category cover | 4:5 portrait | 1080×1350 px (400–2400 px wide) | PNG/JPEG/WebP | 5 MB |
| Question image and clue card | 4:3 landscape | 1600×1200 px | PNG/JPEG/WebP | 10 MB |

Keep important text and faces away from the edges. The Home slideshow, category covers and web question frames show the full artwork, with empty space around images of other proportions. Question images and clue cards use the same panel-sized frame and can be enlarged fullscreen. Each clue card replaces the main picture, so include any context players still need on it.

- The six legacy category posters in `04_posters/` are 480×720 px placeholders with baked-in titles.
- Final posters will come from an illustrator, with text-free artwork plus the title as a separate layer if possible. Build the poster component so the image and the category name are separate data, even if the current images include the title.
- Style for all future posters: 1960s hand-painted Egyptian cinema poster, invented faces, big two-word Arabic title, a small "٦ أسئلة" badge.

## 8. Layout and platforms

**Website**
- Arabic, `dir="rtl"`. Design width 1440px; content max width about 1240px.
- Game screens (lobby, game, question, winners) are designed for 1440×900, one screen with no scrolling, because they are shown on a TV or laptop. Other pages scroll.
- The join-by-code page is a phone page (390×844), because players open it on their phones.
- Make the home page readable by search engines (server-side rendering).

**Mobile app (Flutter)**
- Landscape only, designed at 932×430 (iPhone landscape). Keep a 50px safe area on the left and right for the notch.
- English/Franco copy. Same colours, cards, buttons, backdrops and posters as the website.
- Two variants are in `01_screens/mobile-app/`: V1 (website-style) and V2 (backdrop-first). Only one will be built; the choice is still open.
- Posters and question cards should be one shared component used by both website and app.

## 9. Language and tone

- Website copy is Egyptian Arabic (عامية مصرية), never Gulf dialect and never formal Arabic for UI text. Short, warm, a bit cheeky: "يلا نلعب", "عندك كود؟ انضم للعبة", "دوركم!".
- App copy is Franco (Egyptian Arabic in Latin letters with numbers: 3 = ع, 7 = ح, 2 = ء). Example: "Ekhtar 6 fe2at", "Khammen el Makan".
- Keep these terms consistent:

| Arabic | Franco | Meaning |
|---|---|---|
| فئة / فئات | fe2a / fe2at | category |
| الباقات | el bakat | packs (groups of categories) |
| توكن / توكنز | token(s) | paid credit, one game = one token |
| وسائل المساعدة | wasa2el mosa3da | lifelines |
| كود الغرفة | code el oda | room code |
| الفريق الأول / التاني | El Fare2 El Awal / El Tany | team 1 / team 2 |

## 10. Content rules (always)

- No eyes as a motif, no evil-eye charms, no hamsa hands, anywhere.
- No real celebrities, footballers or copyrighted characters in images. Invented faces only.
- No real brand logos except payment methods on the payment step (Fawry, Vodafone Cash, InstaPay).
- Question count is written "٦٠٠+ سؤال" on the website.

## 11. Accessibility

- Text on cream or white is navy; text on navy or red is cream. Do not put cream text on yellow or cyan.
- Tap targets at least 44×44px in the app and on the phone join page.
- Every icon-only button needs a label (`aria-label` on web, `Semantics` in Flutter).
- Respect "reduce motion": stop bulb blinking, ticker scrolling and confetti.

## 12. What must stay, and what can change

Must stay: the colours, fonts, thick navy outline with hard shadow, red CTA with cyan border, poster-based category picking, team colours (cyan and yellow), backdrop layer, Egyptian dialect copy, content rules.

Developers can change: spacing, exact sizes, grid columns, the order of secondary elements, responsive behaviour between the designed widths, animation timing, and anything that makes a screen faster or easier to build. Flag bigger changes to Ahmed before building them.

## 13. Placeholders in the designs (not real data)

- Prices (10/20/50 EGP), gift prices (9/18/45), promo code SA7SA7 = 10%, token balance 6.
- Room code length (shown as 6 digits, 723980): confirm the real length.
- Refund rule ("14 days if tokens unused"): needs a legal decision.
- WhatsApp hours, payment methods list, follower counts, team and player names, dates, scores.
- Join link `sa7sa7.app/join`: the final domain is not chosen yet.

## 14. Instructions for AI coding tools

When you build or change any Sa7Sa7 screen:
1. Use only the colours in section 3 and the fonts in section 4. Read them from the token files; do not hard-code new values.
2. Build containers as the white card and actions as the CTA or pill buttons from section 5. Do not use default UI-kit styles (Material, Bootstrap, shadcn) unless restyled to match.
3. Every page gets the backdrop layer from section 6.
4. Website UI text is Egyptian Arabic, right to left, with Eastern Arabic digits. App UI text is Franco with Western digits. Ask for copy rather than inventing Gulf or formal Arabic.
5. Check section 10 before adding any image.
6. Compare your result with the matching PNG in `01_screens/` before finishing.
