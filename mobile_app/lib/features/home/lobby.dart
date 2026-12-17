part of 'home_page.dart';

/// The three "how to play" steps (portrait card and the lobby's help).
List<(String, String)> _howToSteps(LangController lang) => [
  (
    lang.t('اختاروا ٦ فئات', 'Ekhtaro 6 fe2at'),
    lang.t('من المكتبة الكبيرة', 'Men el maktaba el kebeera'),
  ),
  (
    lang.t('سمّوا الفريقين', 'Sammo el fare2een'),
    lang.t(
      'والشلة تدخل بالكود أو الـQR',
      'W el shella tedkhol bel code aw el QR',
    ),
  ),
  (
    lang.t('العبوا واكسبوا', 'El3abo w eksabo'),
    lang.t('٣٦ سؤال والأعلى نقط يكسب', '36 so2al wel a3la no2at yeksab'),
  ),
];

/// Landscape home, as the final design lays it out: three columns, each a
/// big panel over a 56px strip. The menu at the start, the ads slideshow in
/// its light-bulb frame in the middle, the big red play panel at the end
/// where the thumb rests.
class _Lobby extends StatelessWidget {
  const _Lobby({required this.active});

  final Game? active;

  @override
  Widget build(BuildContext context) {
    const gap = 16.0;
    return LayoutBuilder(
      builder: (context, box) {
        // The design's 200 : 400 : 200 split, the side columns held to a
        // usable width on narrow and wide phones.
        final side = ((box.maxWidth - 2 * gap) / 4).clamp(176.0, 240.0);
        return Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              width: side,
              child: _Column(
                panel: const _MenuPanel(),
                strip: const _QuickStrip(),
              ),
            ),
            const SizedBox(width: gap),
            const Expanded(
              child: _Column(panel: _Stage(), strip: _FactsStrip()),
            ),
            const SizedBox(width: gap),
            SizedBox(
              width: side,
              child: _PlayColumn(active: active),
            ),
          ],
        );
      },
    );
  }
}

/// Height of the strips under the home's panels.
const _stripHeight = 56.0;

/// A panel over its strip, 14px apart.
class _Column extends StatelessWidget {
  const _Column({required this.panel, required this.strip});

  final Widget panel;
  final Widget strip;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Expanded(child: panel),
      const SizedBox(height: 14),
      SizedBox(height: _stripHeight, child: strip),
    ],
  );
}

/// A white panel with a navy outline and drop, as the design draws them.
class _WhitePanel extends StatelessWidget {
  const _WhitePanel({required this.child, this.padding = EdgeInsets.zero});

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => Container(
    padding: padding,
    decoration: sheetDecoration(radius: BorderRadius.circular(20)),
    child: DefaultTextStyle.merge(
      style: const TextStyle(color: AppColors.ink),
      child: child,
    ),
  );
}

/// The home's menu: the logo, then the account, the packs, gifts and
/// "talk to us", each a round coloured mark, a word and a chevron, with
/// dashed rules between them.
class _MenuPanel extends StatelessWidget {
  const _MenuPanel();

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final nav = ShellNav.of(context);
    final rtl = Directionality.of(context) == TextDirection.rtl;
    // Signed in by phone, the account row is the player's own name.
    final session = context.game.session;
    final me = session.phoneMode && session.signedIn
        ? session.displayName?.trim()
        : null;
    final named = me != null && me.isNotEmpty;
    final items = [
      (
        LucideIcons600.userRound,
        named ? me : lang.t('حسابي', '7esaby'),
        AppRoute.account,
        Colors.white,
      ),
      (
        LucideIcons600.package,
        lang.t('الفئات', 'El Fe2at'),
        AppRoute.categories,
        AppColors.green,
      ),
      (
        LucideIcons600.coins,
        lang.t('التوكنز', 'El Tokens'),
        AppRoute.shop,
        AppColors.press,
      ),
      // Settings, help and contact, the legal pages and about: a gear.
      (
        LucideIcons600.settings,
        lang.t('المزيد', 'Aktar'),
        AppRoute.more,
        AppColors.cyan,
      ),
    ];
    return Rise(
      child: _WhitePanel(
        padding: const EdgeInsets.fromLTRB(8, 6, 8, 6),
        child: LayoutBuilder(
          builder: (context, box) {
            // A short panel (a small phone, big system text) drops the
            // logo first, then shrinks the rows rather than spilling.
            final logo = box.maxHeight >= 220;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (logo) ...[
                  const Center(child: Logo(size: 44)),
                  const SizedBox(height: 2),
                ],
                for (final (i, (icon, label, route, fill))
                    in items.indexed) ...[
                  if (i > 0) const _DashedRule(),
                  Expanded(
                    child: Pressable(
                      key: ValueKey('home-menu-${route.name}'),
                      semanticLabel: named && route == AppRoute.account
                          ? lang.t('$label، حسابي', '$label, 7esaby')
                          : label,
                      onTap: () => nav.go(route),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: SizedBox(
                          width: box.maxWidth,
                          height: 44,
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 6),
                            child: Row(
                              children: [
                                Container(
                                  width: 32,
                                  height: 32,
                                  decoration: BoxDecoration(
                                    color: fill,
                                    shape: BoxShape.circle,
                                    border: Border.all(
                                      color: AppColors.ink,
                                      width: 3,
                                    ),
                                  ),
                                  child: Icon(
                                    icon,
                                    size: 16,
                                    color: AppColors.inkOn(fill),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    label,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: AppText.sans(
                                      15,
                                      weight: FontWeight.w800,
                                      color: AppColors.ink,
                                      height: 1.2,
                                    ),
                                  ),
                                ),
                                Icon(
                                  rtl
                                      ? LucideIcons600.chevronLeft
                                      : LucideIcons600.chevronRight,
                                  size: 16,
                                  color: AppColors.ink,
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            );
          },
        ),
      ),
    );
  }
}

/// The menu's dashed rule: 2px navy at 20%.
class _DashedRule extends StatelessWidget {
  const _DashedRule();

  @override
  Widget build(BuildContext context) => const SizedBox(
    height: 2,
    width: double.infinity,
    child: CustomPaint(painter: _Dashes()),
  );
}

class _Dashes extends CustomPainter {
  const _Dashes();

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = AppColors.ink.withValues(alpha: 0.2)
      ..strokeWidth = 2;
    for (var x = 6.0; x < size.width - 6; x += 8) {
      canvas.drawLine(
        Offset(x, 1),
        Offset(math.min(x + 4, size.width - 6), 1),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(_Dashes oldDelegate) => false;
}

const _quickGap = 8.0;

/// Under the menu: the tokens, the language and "how to play".
class _QuickStrip extends StatelessWidget {
  const _QuickStrip();

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return _WhitePanel(
      padding: const EdgeInsets.symmetric(horizontal: 6),
      // Shrinks as one rather than spilling on a narrow phone or with big
      // system text.
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            // One visible gap between the three. The tokens and language
            // pills fill their width; the "?" circle sits inside its 48px
            // tap area, so its gap is made up of that margin.
            const TokenWallet(compact: true),
            const SizedBox(width: _quickGap),
            const LangToggle(),
            const SizedBox(width: _quickGap - (48 - 34) / 2),
            // The design's yellow "?": how to play.
            Pressable(
              key: const ValueKey('home-help'),
              semanticLabel: lang.t('إزاي نلعب؟', 'Ezay nel3ab?'),
              onTap: () => _showHowTo(context),
              child: SizedBox(
                width: 48,
                height: 48,
                child: Center(
                  child: Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      color: AppColors.sun,
                      shape: BoxShape.circle,
                      border: Border.all(color: AppColors.ink, width: 3),
                    ),
                    child: Center(
                      child: Text(
                        '?',
                        style: AppText.sans(
                          17,
                          weight: FontWeight.w800,
                          color: AppColors.ink,
                          height: 1,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Centre stage: the ads slideshow in its light-bulb frame. A button on
/// each slide acts on it.
class _Stage extends StatelessWidget {
  const _Stage();

  @override
  Widget build(BuildContext context) {
    final promos = homePromos(
      context.lang,
      context.catalog,
      free: context.game.session.freePlay,
      returning: context.game.hasPlayed,
    );
    return Rise(
      delay: const Duration(milliseconds: 60),
      child: BulbFrame(
        child: PromoCarousel(
          // Other slides (the server's arrived) start from the first.
          key: ValueKey(promos.map((p) => p.id).join(' ')),
          promos: promos,
          onAction: (promo) => runPromo(context, promo),
        ),
      ),
    );
  }
}

/// Under the slideshow: how much there is to play, and what a game is.
/// Only the server's real count: the design's "600+" waits for it.
class _FactsStrip extends StatelessWidget {
  const _FactsStrip();

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final playable = [
      for (final shelf in context.catalog.shelves)
        for (final c in shelf.categories)
          if (c.playable) c,
    ].length;
    // Plain words in one ink: framed in colour, they looked like buttons.
    final facts = [
      lang.t('فريقين', 'Fare2een'),
      lang.t('${lang.toAr(boardCategories)} فئات', '$boardCategories fe2at'),
      lang.t('${lang.toAr(boardQuestions)} سؤال', '$boardQuestions so2al'),
    ];
    return _WhitePanel(
      padding: const EdgeInsets.symmetric(horizontal: 14),
      child: LayoutBuilder(
        builder: (context, strip) {
          final count = Text(
            categoryCount(lang, playable),
            maxLines: 1,
            style: AppText.display(20, color: AppColors.ink, height: 1.2),
          );
          // A strip too narrow for the facts at a size anyone can read
          // keeps the count; the play panel says the rest.
          if (playable > 0 &&
              strip.maxWidth < MediaQuery.textScalerOf(context).scale(190)) {
            return Center(
              child: FittedBox(fit: BoxFit.scaleDown, child: count),
            );
          }
          return Row(
            children: [
              // Its own width: a share of the row it didn't use was the empty
              // band.
              if (playable > 0) ...[count, const SizedBox(width: 10)],
              // The pills spread over the strip (bunched at one end they left an
              // empty band), and shrink as one before they'd spill.
              Expanded(
                child: LayoutBuilder(
                  builder: (context, box) => FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: AlignmentDirectional.centerEnd,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(minWidth: box.maxWidth),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                        children: [
                          for (final (i, label) in facts.indexed) ...[
                            if (i > 0)
                              Text(
                                '  ·  ',
                                style: AppText.sans(
                                  14,
                                  weight: FontWeight.w800,
                                  color: AppColors.inkMuted,
                                ),
                              ),
                            Text(
                              label,
                              maxLines: 1,
                              style: AppText.sans(
                                14,
                                weight: FontWeight.w800,
                                color: AppColors.ink,
                                height: 1.3,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

/// Does what [promo]'s button says, from a context under the shell.
void runPromo(BuildContext context, Promo promo) {
  final nav = ShellNav.of(context);
  switch (promo.action) {
    case PromoAction.newPack:
      nav.go(AppRoute.categories);
    case PromoAction.play:
      nav.go(AppRoute.play);
    case PromoAction.howTo:
      _showHowTo(context);
    case PromoAction.link:
      if (promo.url case final url?) openExternal(url);
  }
}

/// End column: the big red play panel over the "got a code?" button. With
/// a room held, the panel goes back to it and the strip splits into "new
/// game" and the code.
class _PlayColumn extends StatelessWidget {
  const _PlayColumn({required this.active});

  final Game? active;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final nav = ShellNav.of(context);
    final controller = context.game;
    // Over, but its results are still open to go back to.
    final over = controller.isHost && (controller.game?.finished ?? false);
    final game = over ? controller.game : active;
    // A room is held: a game, its lobby, or a seat in someone's room.
    final held = game != null || controller.hasRoom;
    void resume() => openHeldRoom(context);

    final title = !held
        // The design's own words.
        ? lang.t('العب', 'EL3AB')
        : game == null
        ? lang.t('ارجع للغرفة', 'Erga3 lel oda')
        : over
        ? lang.t('شوفوا النتيجة', 'Shoofo el nateega')
        : lang.t('كمّلوا', 'Kammelo');
    final String sub;
    if (held && game == null) {
      sub = controller.isGuest
          ? lang.t('إنت لاعب في غرفة', 'Enta la3eb fe oda')
          : lang.t('الغرفة مستنية اللاعبين', 'El oda mestanya el la3eebeen');
    } else if (game == null) {
      // "و", not "·": next to "٣٦" a dot reads as a zero ("٣٦٠").
      sub = lang.t(
        '${lang.toAr(boardCategories)} فئات و${lang.toAr(boardQuestions)} سؤال',
        '$boardCategories fe2at w $boardQuestions so2al',
      );
    } else {
      // Where the game stands; a dash, as a dot after a score reads as a
      // zero.
      sub =
          '${game.teamNames[0]} ${lang.count(game.scores[0])}  –  '
          '${game.teamNames[1]} ${lang.count(game.scores[1])}';
    }

    final code = _StripButton(
      key: const ValueKey('home-code'),
      icon: LucideIcons600.keyRound,
      label: held
          ? lang.t('بكود', 'Bel code')
          : lang.t('معاك كود؟ ادخل', '3andak code? Khosh'),
      onTap: nav.openJoin,
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: Rise(
            delay: const Duration(milliseconds: 120),
            child: GameButton(
              key: const ValueKey('lobby-main'),
              color: AppColors.press,
              radius: 28,
              depth: 6,
              borderColor: AppColors.cyan,
              borderWidth: 5,
              edgeColor: AppColors.darkRed,
              semanticLabel: sentences(title, sub),
              onTap: held ? resume : () => nav.go(AppRoute.play),
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 76,
                        height: 76,
                        decoration: BoxDecoration(
                          color: AppColors.brandCream,
                          shape: BoxShape.circle,
                          border: Border.all(color: AppColors.ink, width: 4),
                        ),
                        child: const Icon(
                          Icons.play_arrow_rounded,
                          size: 52,
                          color: AppColors.press,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        title,
                        style: AppText.sans(
                          !held ? 46 : 30,
                          weight: FontWeight.w900,
                          color: AppColors.brandCream,
                          height: 1.1,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        sub,
                        style: AppText.sans(
                          13,
                          weight: FontWeight.w800,
                          color: AppColors.brandCream,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 14),
        SizedBox(
          height: _stripHeight,
          child: held
              ? Row(
                  children: [
                    Expanded(
                      child: _StripButton(
                        key: const ValueKey('lobby-new'),
                        icon: LucideIcons600.plus,
                        // One word, like "بكود" beside it: two shrank to a scrap on
                        // the smallest phones.
                        label: lang.t('جديدة', 'Gdeeda'),
                        onTap: () => nav.go(AppRoute.play),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(child: code),
                  ],
                )
              : code,
        ),
      ],
    );
  }
}

/// A white strip button: navy outline, a hard drop, an icon and a word.
class _StripButton extends StatelessWidget {
  const _StripButton({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => GameButton(
    color: Colors.white,
    radius: 14,
    depth: 4,
    borderColor: AppColors.ink,
    onTap: onTap,
    semanticLabel: label,
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      child: LayoutBuilder(
        builder: (context, box) {
          final word = Text(
            label,
            maxLines: 1,
            style: AppText.sans(
              15,
              weight: FontWeight.w800,
              color: AppColors.ink,
              height: 1.2,
            ),
          );
          final mark = Icon(icon, size: 18, color: AppColors.ink);
          // Half a narrow strip: the icon goes above the word, so the word
          // gets the whole width instead of being cut to "Gdee…". Shrinks
          // rather than cuts if it still doesn't fit (large text).
          final narrow = box.maxWidth < 120;
          return FittedBox(
            fit: BoxFit.scaleDown,
            child: narrow
                ? Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [mark, const SizedBox(height: 2), word],
                  )
                : Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [mark, const SizedBox(width: 6), word],
                  ),
          );
        },
      ),
    ),
  );
}

/// "How to play" as a pop-up from the home's "?", with the way to the
/// settings (sound, language, about), which the design's home has no
/// button of its own for.
Future<void> _showHowTo(BuildContext context) {
  final lang = context.lang;
  return showDialog<void>(
    context: context,
    barrierColor: Colors.black.withValues(alpha: 0.6),
    builder: (dialogContext) => Dialog(
      backgroundColor: Colors.white,
      insetPadding: const EdgeInsets.symmetric(horizontal: 40, vertical: 16),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: AppColors.ink, width: 4),
      ),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 460),
        // The title and "OK" stay put; only the steps scroll when big text
        // needs it, so the way out is always in sight.
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Semantics(
                header: true,
                child: Text(
                  lang.t('إزاي نلعب؟', 'Ezay nel3ab?'),
                  style: AppText.display(26, height: 1.2, color: AppColors.ink),
                ),
              ),
              const SizedBox(height: 10),
              Flexible(
                child: SingleChildScrollView(
                  child: DefaultTextStyle.merge(
                    style: const TextStyle(color: AppColors.ink),
                    child: _Steps(steps: _howToSteps(lang)),
                  ),
                ),
              ),
              const SizedBox(height: 14),
              GoldButton(
                label: lang.t('تمام', 'Tamam'),
                onTap: () => Navigator.of(dialogContext).pop(),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
