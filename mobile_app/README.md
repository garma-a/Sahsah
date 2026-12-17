# Sahsah mobile app

Flutter application for **iOS and Android**. It copies the design of the web prototype (`../sahsah_prototype`) and talks to the same NestJS backend as the web app (`../web_app/backend`) over HTTP.

## What it does today

A mobile game lobby laid out as a phone game, first built from the prototype (`../sahsah_prototype`, live at [sahsah.vercel.app](https://sahsah.vercel.app)). It is moving to the client's approved **"Sa7Sa7 final Design"**, app version V2 (backdrop first, 932×430 landscape), in five steps: 1 colours, fonts, frame and ticker (done); 2 home, pick categories, name teams (done); 3 lobby and enter code (done); 4 board, question, winners (done); 5 account, contact, buy (done; gifts stay on the website). Its brand sheet: navy `#02011E` and cream `#FCF0DC`, with red, cyan, yellow and green on top, chunky navy outlines and hard navy drops; headings in **Alfa Slab One**, text in **Cairo**. The app opens in **Franco** (as the design is written), with Arabic a tap away. The earlier research, audit and reasoning are in [docs/mobile-game-design.md](docs/mobile-game-design.md).

- **Landscape only, full screen:** the whole app plays sideways like a game on the table (`lib/core/ui/orientation.dart`, plus `sensorLandscape` in the Android manifest and landscape-only orientations in the iOS `Info.plist`). The system bars are hidden; a swipe brings them back.
- **Backgrounds:** each screen's sketched Cairo scene under a cream wash behind the menus and a navy one behind the game, as the final design lays them (`lib/core/ui/brand_background.dart`). Menu pages (categories, more) sit on a flat white panel with a 4px navy outline and a navy drop; the board sits on the stadium scene, questions on the night-market one and the winners on the old opera house, each under a navy wash.
- **Setup** (`lib/features/game/setup_screen.dart`), on the wedding backdrop with the ticker and the white top bar: **اختاروا ٦ فئات** is a white panel of section chips over one sideways row of posters (with a search in the bar), beside **اختياراتك** in a navy light-bulb frame, the six places in order (tap one to take it out), a shuffle and **التالي**. **سمّوا الفريقين** puts the cyan and yellow team cards face to face across a light-bulb **ضد**, a note that the game is kept on the server and that friends join by code or QR, the game's six posters with **غيّر**, and the big red **افتح الغرفة**, which opens the room's lobby.
- **Backdrops** (`lib/core/ui/backdrops.dart`): the design's sketched Cairo scenes, the same files and washes as the website (`web_app/frontend/src/lib/backdrops.ts`): graffiti on the home, rooftops on the info pages, the Eid dinner behind contact, the street wedding behind setup, the stadium behind the board, the night market behind questions and the old opera house behind the winners.
- **News ticker** (`lib/features/shell/ticker.dart`): the design's red strip with a cyan rule across the top of the menus, cream words between yellow stars, drifting slowly (still with animations off). It says only what is true today (play is free until the shop opens, how many categories are playable, pick 6 categories, the tagline); the design's payment line waits for the shop. Its red is the brand red a step deeper (`AppColors.press`, `#D11A1A`): small cream words on the brand sheet's `#FF3131` reach only 3.2:1.
- **Text follows its surface:** text without its own colour is cream on dark and ink on paper (`AppText` reads the surrounding `DefaultTextStyle`; `context.mutedText` and `context.accentText` give the matching secondary and accent colours).
- **Scores in a game:** cream cards with an ink edge, the team name on a ribbon of its colour and a big ink score; the leader gets a crown and a deeper drop.
- **Game top bar:** the final design's white pill with a 4px navy outline and a hard navy drop, a round navy back button, the logo and the title in Alfa Slab One. Logo (the client's retro mark, `assets/logo/logo-retro.svg`; its top layer is split into an outline and a fill, because Flutter's SVG renderer ignores `paint-order`) and a guest badge in the lobby (a back button and the screen title elsewhere), the wallet (it reads **اللعب مجاني**, play is free, while the shop is closed; the "+" to buy more shows only when there is a balance) and the language switch on the other side (`lib/features/shell/hud.dart`).
- **Home (one screen, no scrolling)** (`lib/features/home/lobby.dart`), as the final design's App V2 lays it out: three columns, each a big panel over a 56px strip. At the start, a white menu (Logo B, then **حسابي**, **الباقات**, **التوكنز**, **كلّمنا**, each a round coloured mark, a word and a chevron, with dashed rules) over the round tokens badge, the language pill and a yellow **?** (how to play, with the way to the settings). In the middle, the ads slideshow in a dark-red frame of light bulbs, over a strip with the server's real category count and what a game is (two teams, 6 categories, 36 questions); the design's "600+" waits for a real figure. At the end, the big red **العب!** panel with a cyan ring over **معاك كود؟ ادخل**; with a room held the panel goes back to it (**كمّلوا** with the score, or **ارجع للغرفة**) and the strip splits into **جديدة** (a new game) and the code. There is no top bar on the home: the menu carries the logo, tokens and language. A short panel drops the logo and shrinks its rows rather than spilling.
- **Ads slideshow** (`lib/data/promos.dart`, `lib/features/home/promo_banner.dart`): each slide is a picture tilted in a yellow frame (the first new poster, the promo's picture, or a discount's figure) beside its title in Alfa Slab One with a hard navy shadow, a line, a yellow button and the dots; only a new category gets a tag (**فئة جديدة**). It turns every six seconds (not with animations off or a screen reader on) and can be swiped. As the design asks, there is no launch pop-up any more. The promos live in the app and say only what is true in it.
- **Chunky buttons:** as on the website, buttons are flat faces with an ink outline standing on a lip they sink onto when pressed, with haptics. The main button is orange-red with a cyan ring (`lib/core/ui/play_button.dart`); the others are yellow, cream or dark with a cyan ring (`lib/core/ui/game_button.dart`).
- **Cards:** dark cards have the website's TV-cabinet look (charcoal, ink outline, ink drop); the lobby's stage is a sheet of grained cream paper with a cyan offset shadow; a question sits on a white card with a 5px navy outline (`lib/core/ui/surfaces.dart`). The paper grain is a small tile from `tool/make_grain.py`.
- **Category posters** (`lib/core/ui/category_cover.dart`), after the website's covers: the photo as a film still (darkened foot, vignette, grain, a warm cast) with the name hand-lettered in Rakkas and an offset shadow in the tone's second ink, in a frame of the tone's colour. Narrow covers (under 110 px, like the lobby's) put the name on a yellow-on-ink slab at the top instead. On the shelf a yellow **؟** sticker sits on each poster's corner; in setup a picked poster lifts, tilts, casts an ink shadow and its sticker turns green with its place in the pick, and coming-soon ones are greyed under a **قريبًا** stamp. The website's "صحصح تقدّم" billing line is left out.
- **Categories:** section tabs over a sideways row of large posters; tapping one opens its details sheet.
- **Enter code** (`lib/features/join/join_sheet.dart`): the final design's **خش اللعبة** screen on the microbus backdrop, with the ticker and the white top bar. Six white boxes with a navy outline (the next one outlined in red) take the code from the host's screen beside a yellow QR button, and **ادخل اللعبة** checks it with the server first (a wrong, full or started room says so). Then **لقينا الغرفة!** with the free places, a name and a team, and **يلا**. The design's "sign in" tab and its "you won't repeat a pack" note wait for player accounts, which the server doesn't have yet. The seat proof stays on the phone, so a player's room survives the app closing. The QR button opens the camera (`lib/features/join/scan_screen.dart`): the host's join link, or a bare code, fills the digits and is checked at once; a refused camera says why and points back to typing.
- **Waiting room** (`lib/features/game/lobby_screen.dart`), on the ahwa backdrop with the ticker, in the design's three columns: the QR on a white panel with "scan it with the camera" and **أول مرة؟ إزاي تلعبوا**; the code in a big yellow box in a navy light-bulb frame, with the real join link, **انسخ اللينك** (copies it) and the game's six posters; and the two teams as cards in their colours, each player a white pill (their initial, a green ring while their phone is connected, the name, whether they're ready, and the host's remove), the status, the language and the big red **ابدأ اللعبة**, live as players join. A player's own lobby uses the same team cards.
- **More:** sign-in entry, language switch, contact/feedback/business, mission and vision, socials, in two columns.
- **Held upright:** if a tablet or foldable ignores the lock, the same landscape game shows in a band across the middle of the screen, as wide as the screen and 0.6 of that tall (`lib/core/ui/tablet_scale.dart`). There is no second layout.
- **Sound:** a tick for each of the last ten seconds, a time-up sound, a chime when a team takes the points, a soft note for nobody and a fanfare on the results screen (`lib/core/audio/`). The files in `assets/sfx/` are synthesized placeholders from `tool/make_sfx.py`; a recording with the same name replaces one. Sounds can be turned off under More.
- **Readability rules:** no text is smaller than 12 px (`test/text_size_test.dart` enforces it). The teams are cyan and yellow everywhere, as on the website, so red only means the main button and the clock's alarm. An Arabic zero is a small dot, so a lone zero is written "صفر", and no "·" sits next to a number (it reads as a zero: "٣٦ ·" looks like "٣٦٠"); scores are joined by a dash and counts by "و".
- **Feel:** buttons and cards give press feedback and haptics, and screens fade.
- **Mid-game:** the timer's play and reset buttons are full 48×48 targets. A memory question that hasn't been asked yet shows its prompt in full ink and, in place of a faded "show the answer", says the answer comes after the question. After an award, the confirmation sits clear of the board's question dots. In setup, poster titles sit clear of their corner sticker, and "VS" between the teams is a yellow sticker. `test/game_usability_test.dart` covers these.
- **Tablets** (`lib/core/ui/tablet_scale.dart`): a screen whose short side is 600dp or more shows the phone's game scaled up (laid out at the phone's 892×412 proportions, up to 1.6×), with safe areas, keyboard and pixel ratio scaled to match, so text, buttons and art grow together instead of a phone layout stretching around phone-sized type.
- **Images and colours:** covers and other `BoxFit.cover` images are decoded just big enough to cover the box they're drawn in (`CoverAsset` in `lib/core/ui/cover_image.dart`), not at the file's full size: a 40px thumbnail no longer holds a 1800px cover in memory (about a third less image memory on the lobby and the categories shelf). Pictures that are zoomed or shown whole keep their full size. Colours live in `AppColors`: copies of a token elsewhere use its name, and the colours that mean something (form errors, disabled, a tile nobody won, the film-still soot and title cream) have one; what remains as hex is the website's poster palette tables and alpha stops in constant gradients.
- **Large text:** system font scaling is capped at 130%, and at that size nothing overflows on a phone or a small phone, in Arabic or Franco: the top bar's pills and the board's scores shrink to fit, and setup keeps its quick picks right under the title. `test/large_text_test.dart` plays a whole game at 130% to keep it so.
- **Motion** (`lib/core/ui/motion.dart`), after the website's keyframes: cards rise 22px and fade in one after another (board packs, pack tiles, shelf and setup posters, the lobby's posters, which settle a little crooked); a picked poster's sticker pops; the answer slab turns up. The lobby's headings are printed strips stuck on at a tilt, like the website's hero.
- **Animations off** (Android's "Remove animations", iOS's "Reduce motion"): nothing moves. Implicit animations take their time from `motionFor(context, …)`, which is zero then; page changes skip their fade, zoom or slide (`CalmPageTransitions` in the theme, and the pack, question and photo routes); the photo zooms in one step; counts land at their value; the "+200" shows in place with no drop or swell; the banners hold still; no confetti. Small state changes (a pressed button's squash, a picked poster's lift) simply snap. `test/calm_motion_test.dart` plays a game with animations off and fails if a screen fades, zooms or slides in.
- **Contrast:** every text-and-fill pair of the website's look clears WCAG AA, and `test/contrast_test.dart` keeps it so. Small red text on paper uses the deeper press red, since the button red is 4.4:1 there.
- **Screen readers:** every control has a spoken label, and TalkBack or VoiceOver can press it. A control speaks a label of its own through `Pressable(semanticLabel:)` or `GameButton(semanticLabel:)`, which keep the tap with the label; wrapping one in `Semantics(excludeSemantics: true)` would drop it. `test/screen_reader_test.dart` plays a turn by spoken labels alone. In the shop each bundle says the whole bundle ("اشتري ٢ ألعاب، ٢٠٠ جنيه، الأكثر طلبًا") rather than three identical "اشتري", and every form field (`SahsahField`) is announced with its visible name.
- **Icon and launch screen:** the retro صحصح logo on the app's cream paper (#FFF8EA), with the website's one-colour mark for Android's themed icons. The launch screen is the logo on the same cream, never Flutter's plain white. `flutter test tool/brand_icons_test.dart` redraws every icon and launch image from the SVGs.

### Playing a game

A game runs **on the Sahsah server**, the same rooms and games as the website (`lib/features/game/game_controller.dart`). The host's phone holds the room's control proof (`sahsah.room.v1`), so the game resumes after the app closes; the server keeps it for 24 hours without a host action. Every host action is a server command, and the screens show what the server says, including its own list of what's allowed right now (`controls`). Live updates come over the room's socket (`lib/core/api/room_channel.dart`, `docs/api/realtime-protocol.md`): it signs in with its first frame, takes the complete state the server pushes after every change, drops old or repeated frames, and reconnects with jitter.

1. **Setup:** pick six of the server's categories (or random), then name the two teams. The first game on a phone signs the host in, the way the server's `GET /v1/site` `identityMode` says (ADR 0026): in preview mode the preview passcode and the host's name once (the website's "قبل ما نبدأ", ADR 0017), kept for 30 days and renewed in their last week; in phone mode a name and an Egyptian mobile number, then the 6-digit WhatsApp code (`lib/features/game/sign_in_sheet.dart`, `docs/api/sign-in.md`). Phone mode trades the server's custom token for Firebase tokens over Firebase's REST API (no Firebase SDK) and renews the hour-long ID token before it runs out, on return to the app, and after a 401. Starting picks each category's next pack this host hasn't played, opens a room and starts it. Starting while an unfinished game exists asks first; the old room is closed, and one left open on another device is taken over and closed.
   - **Lobby:** the room's code in big digits and as a QR of the join link (players without the app scan it with the camera and join on the website), the two teams filling up live with each player's "ready" and connection dot, and **ابدأ اللعبة** once everyone who joined is ready (no players: at once).
   - **Players' phones** (`guest_room_screen.dart`) follow the room as the server pushes it: their lobby (pick a team, **أنا جاهز**), then the board, the open question and its answer, and the result, in the host's look and all shown only; the host's phone runs the game.
2. **Board** (the final design's game screen): the six categories stand side by side as posters on a cream board in a glowing cyan frame, each with **فاضل n/6** and a row of six dots under it, coloured by points (green 200, yellow 400, red 600), a ring while one is open and hollow once played (in the winning team's colour). A finished category greys out under a tilted **خلصت** stamp. Tap a poster to pick it: it lights up and offers **اختار دي!** (its cheapest open question), or tap one of its dots; the pick holds between questions, and a small × drops it. Along the top: the room's code, a tilted banner in the picking team's colour (**الدور على …: اختاروا فئة**; tap it to hand the pick over), the language, the flag (end the game early) and X (home, keeping the game). Along the bottom: both scores, **دوركم!** on the team whose turn it is, how many of the 36 are played and **صحّح النتيجة** to correct a total.
3. **Turns:** the pick passes to the other team after every settled question.
4. **Question** (the final design's question screen): one white card with a back button, the category's yellow tag, what the question is worth now and the language along the top, then the question, start-aligned and large. A picture takes the card's full height on the far side, with a **كبّر** pill to open it full screen. Under the question: the clock (a ring that drains around the seconds left, cyan, amber when paused and red for the last ten seconds, with pause and reset beside it), then **وضّح الصورة** where the format allows and the red **إظهار الإجابة**. Under the card, the host's red bar: **مين كسب؟** with each team and its current total, **محدش كسب**, **خد كام؟** with the points, and **أكّد**. Pick, then confirm; confirming before the reveal reveals first. The server gives a question's current value and nothing else, so the worth is shown, not chosen; the design's like and dislike buttons are left out because the server can't keep them. A question can't be left open: back (or the gesture) first asks who took the points — a team, nobody, or keep playing — and the answer stays hidden in that dialog until the host asks for it. An award can't be taken back on the server; a wrong one is corrected on the team's score. A player's phone shows the same card with both scores below it.
   - **6A normal:** the question, with its photo when it has one. Picture rounds: *who's in the picture* shows a strip of the portrait, *original colour* starts grayscale (the server sends the crop and the grey; the full picture and the colour come with the answer), *picture proverb*, and *memory* (show → hide to ask → revisit).
   - **Audio:** a clip the host plays out loud (*guess the sound*, *played backwards*, *whose voice* with its spoken clue); a backwards clip's answer can be played forwards.
   - **6B acting (مثّلها):** the rules and a QR code of the card's address, then **جاهز** starts a fresh minute. The actor scans it and the word opens on their phone only (ADR 0019).
   - **6C clarify the picture:** a blurred, close-up or clue picture and a points ladder; **وضّح الصورة** shows a clearer picture (or adds a clue card) and lowers the points, by the server's ladder (600 → 400 → 200, 400 → 250 → 150, 200 → 150 → 50 by default).
   - **Photos:** tap any question photo to open it full screen and zoom (pinch or double-tap). Pictures and clips come from short-lived signed links (`media-access`), kept in memory only; a clip renews its link before it plays.
   - **7A answer:** the answer on a yellow slab that turns up from its top edge (and the full picture), with **ارجع للسؤال**; the award bar stays below.
5. **Winners** (the final design's winners screen): a red stage in a frame of light bulbs with the trophy, **الفايز هو** and the winner's name (or **تعادل!**), how many questions were played, and a podium: the winner's block taller with a crown, each with its total and place (level on a tie). Beside it a white panel, **نتيجة الفئات**: each category's poster with a ribbon naming the team that took more of its points (or **محدش** / **تعادل**) and both teams' points. Along the bottom: **اللعبة خلصت بدري** when not all 36 were played, **نلعب تاني** (the host's: back to setup with the same teams and categories) and **اخرج**. Paper confetti falls once for a winner (not on a tie, nor with animations off). The design's player names on the stage and its share button are left out: the server doesn't keep the players once the game starts, and there's nothing to share to yet. Ending a game early asks first, with **كمّلوا اللعب** as the yellow button and **أنهي اللعبة** as a red outline, so the inviting button never ends anything.

Rules are the server's (`docs/api/question-lifecycle.md`): timeout never reveals or awards on its own, the 36th answer finishes the game, scores lock at the end. Questions, answers and pictures are the content team's, from the server. When a command fails, a message on the screen in front says why in the website's words (`lib/core/api/problems.dart`); if another device takes the room, the board says so and offers to take it back.

### Shop, account and contact

These follow the final design's account, contact and buy pages: each lays its own panels on the scene under the top bar (`DesignPanel` in `lib/features/shared/form_widgets.dart`), the content scrolling inside a panel when it doesn't fit, and the panel's main button pinned at its foot so it's always in reach. Store billing and the support inbox aren't in the backend yet (nor phone sign-in on the live API, which runs preview mode), so each page works up to that button, which then explains that the feature is coming and offers to start a game (or open the socials). The design's gift page, its "gift a friend" card and the home menu's gift entry are left out (gifts are bought on the website); the menu's slot opens the buy page instead. What the server can't back is left out rather than faked: no discount codes, refund policy, packs-played history, wins or log-out, no WhatsApp number, reply time or photo upload.

- **Buy** (`lib/features/shop/`, **اشتري توكنز**): the personal bundles of 1, 2 (most popular, red and yellow) and 5 games to pick from, an order summary and **اشتري من Google Play** (**App Store** on an iPhone). Apple and Google take digital goods only through their own billing, so the app sells tokens by in-app purchase alone ([ADR 0009](../docs/adr/0009-native-store-purchases.md)): the store's verified price is the one charged, and the 100 EGP a game shown (the website's price, `docs/database/commerce-design.md`) is what store prices aim to match, so the page says the final price shows in the store. Paymob, gifts and promo codes belong to the website and appear nowhere in the app, not even as a link, since pointing buyers to an outside payment is itself grounds for rejection. Prices live in `lib/data/shop.dart`.
- **Account** (`lib/features/account/`, **حسابي**): a strip with the guest, the balance (free for now), the game in progress and where games are kept; **كمّل من مكان ما وقفت** with the saved game's teams and scores and **كمّل**, a held room's state as home words it (waiting, or **اللعبة خلصت.** with **النتيجة**) and **ارجع**, or a play button; and sign-in with name and WhatsApp number. In phone mode that opens the code sheet, and once signed in the strip shows the player's name and number with **اخرج من الحساب**; in preview mode it says sign-in is coming.
- **Contact** (`lib/features/contact/`, **ألو.. صحصح معاك**): three big buttons for a problem, feedback (five faces) or business/influencers, each form with its own checks, beside the social accounts and how a game goes.

Fonts (Alfa Slab One for headings and numbers, Cairo for text, Rakkas for poster titles and for Arabic headings, which Alfa Slab One can't letter) are bundled in `assets/fonts/`; images and logos are copied from the prototype into `assets/`. Icons use the same Lucide set as the web.

```text
lib/
  main.dart                       # loads the saved language, sign-in and room, starts the app
  app.dart                        # theme, locale/direction, API, catalogue, game and language scopes
  core/api/                       # API client, wire types, problem messages
  core/session/host_session.dart  # the host's preview sign-in
  core/i18n/lang.dart             # Arabic / Franco
  core/theme/app_theme.dart
  core/ui/                        # surfaces, play button, pressable, art
  data/catalog.dart               # the server's categories, kept on the phone
  data/game_rules.dart            # board size
  features/game/                  # server game controller, sign-in, setup, board, pack, question, results
  features/shell/                 # game top bar, routes
  features/home/                  # lobby (lobby.dart)
  features/categories/            # grid, poster rows, details sheet
  features/join/                  # join-with-code sheet
  features/more/
  features/shop/                  # buy tokens in-app
  features/account/               # guest, sign-in, your games
  features/contact/               # support, feedback, business
  features/shared/                # form fields, choice pills, notice sheet
docs/mobile-game-design.md
test/
  sahsah_api_test.dart
  home_test.dart
  support/fake_server.dart        # an in-memory Sahsah API the game tests play against
  catalog_test.dart               # the catalogue: sections, saved copy, retry
  game_controller_test.dart       # rooms, commands, timer, award, resume, control
  game_flow_test.dart             # setup → board → question → award
  online_game_test.dart           # passcode, charades code, audio and clue rounds
  pages_test.dart                 # prices/phone rules, shop, account, contact
```

## Backend API

The app uses the backend exactly as deployed; nothing on the server is mobile-specific. Native apps are not subject to browser CORS, so the backend's `CORS_ORIGINS` does not need a mobile entry.

| Endpoint | Used by |
| --- | --- |
| `GET /api/health` | Backend connection check |
| `GET /api/v1/categories` | Home, shelf, setup (`CatalogController`) |
| `POST /api/v1/preview/sessions` | Host sign-in and renewal (`HostSession`) |
| `GET /api/v1/categories/:id/packs` | Picking each category's next pack |
| `POST /api/v1/rooms`, `GET /api/v1/rooms/:id`, `POST …/games`, `POST …/closure` | Opening, reading, starting and closing the host's room |
| `GET`/`POST /api/v1/rooms/:id/control` | Taking a room back from another device |
| `POST /api/v1/games/:id/commands` | Every host action on the board and questions |
| `POST /api/v1/games/:id/media-access` | Signed links for the open question's pictures and clips |
| `GET /api/v1/rooms/:id/invitation` | The lobby's code and join link |
| `GET /api/v1/room-invitations/:code`, `POST …/memberships` | Checking a code and joining with it |
| `PUT …/memberships/me/readiness`, `PATCH …/memberships/me`, `POST …/memberships/me/departure` | A player's ready, team and leaving |
| `wss://…/api/v1/realtime` | Live updates for host and players |

Every write sends an `Idempotency-Key`, kept per intent so a retry after a lost answer is the same operation; the room's creation key and control secret are saved before sending. `SahsahApi` is available to every screen through `ApiScope.of(context)`; add one method per endpoint, with the wire types in `core/api/wire.dart` and `core/api/game_wire.dart`.

## Running

Use the current stable Flutter SDK with Dart 3.8 or later, Android SDK/JDK for Android, and macOS/Xcode for iOS. The app talks to the live API by default; to use a local backend, start it first (`cd ../web_app/backend && pnpm dev`) and pass its address. From this folder:

```sh
flutter pub get
flutter analyze
flutter test
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3001/api
```

GitHub runs `flutter analyze` and `flutter test` on every pull request that changes this folder (`.github/workflows/mobile-app.yml`), with the Flutter version named there.

Phone sign-in also needs `--dart-define=FIREBASE_API_KEY=…`, the Firebase project's public web API key (the website's `NEXT_PUBLIC_FIREBASE_API_KEY`; not a secret). Without it a phone-mode server's sign-in says it isn't available in this build.

`API_BASE_URL` defaults to the live API, `https://api.sa7sa7.cc/api`. For a local backend, pick the address that reaches it from the device:

| Device | `API_BASE_URL` |
| --- | --- |
| Android emulator | `http://10.0.2.2:3001/api` |
| iOS simulator | `http://localhost:3001/api` |
| Physical device | `http://<your-computer-LAN-IP>:3001/api` |
| Production | your HTTPS API URL |

Plain HTTP is allowed only for development:

- **Android**: `android/app/src/debug/AndroidManifest.xml` enables cleartext traffic for debug builds. Release builds stay HTTPS-only.
- **iOS**: `Info.plist` sets `NSAllowsLocalNetworking` (local hosts only; App Transport Security still applies everywhere else) and `NSLocalNetworkUsageDescription` for physical devices on your LAN.

Commit the generated `pubspec.lock` after resolving dependencies for the first time.

On Windows, `android/gradle.properties` sets `kotlin.incremental=false`: when the project and the pub cache are on different drives, Kotlin's incremental caches fail the build.

## Release builds

```sh
flutter build appbundle --dart-define=API_BASE_URL=https://api.example.com/api
flutter build ipa --dart-define=API_BASE_URL=https://api.example.com/api
```

The provisional application/bundle identifier is `com.sahsah.game`; replace it with the final store identifier before distribution. Configure an Android release keystore and replace the debug signing placeholder before a store build. Select your Apple development team and signing settings in `ios/Runner.xcworkspace` before building an IPA. No production signing credentials are included.

The platform hosts come from the official Flutter app templates (revision `abaf9c523780a608bd46686fd5e53740a07077f8`) with the Gradle 9.3.1 wrapper; the iOS project uses Flutter's Swift Package Manager integration. Template reference: [Flutter app templates](https://github.com/flutter/flutter/tree/stable/packages/flutter_tools/templates/app).
