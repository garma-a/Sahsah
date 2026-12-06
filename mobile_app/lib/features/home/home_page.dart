import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/brand_art.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/play_button.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/surfaces.dart';
import '../../data/catalog.dart';
import '../../data/game_rules.dart';
import '../../data/promos.dart';
import '../categories/category_widgets.dart';
import '../game/room_route.dart';
import '../game/game_controller.dart';
import '../game/ui/game_ui.dart';
import '../shell/app_route.dart';
import '../shell/header.dart';
import '../shell/link_opener.dart';
import 'promo_banner.dart';
import '../../core/ui/motion.dart';
import '../../core/ui/cover_image.dart';

part 'lobby.dart';

/// "How to play" as a pop-up, for screens outside the home (the room's
/// lobby).
Future<void> showHowToPlay(BuildContext context) => _showHowTo(context);

/// Game lobby: start or join first, then browse categories.
/// See `docs/mobile-game-design.md`.
class HomePage extends StatelessWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final nav = ShellNav.of(context);

    final active = context.game.hasActiveGame ? context.game.game : null;
    final size = MediaQuery.sizeOf(context);

    // Landscape (the app's orientation): a one-screen game lobby. The
    // scrolling layout below is the portrait fallback.
    if (size.width > size.height) {
      return _Reveal(child: _Lobby(active: active));
    }

    Widget padded(Widget child) => Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: child,
    );

    final resume = active == null ? null : padded(_ResumeCard(game: active));
    final play = padded(const _PlayCard());
    final catalog = context.catalog;
    final rows = [
      if (catalog.status != CatalogStatus.ready)
        const CatalogStatusView()
      else
        for (final section in catalog.shelves)
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SectionHeader(
                title: section.title(lang),
                onSeeAll: () => nav.go(AppRoute.categories),
              ),
              PosterRow(categories: section.categories, width: 132),
            ],
          ),
    ];
    final howTo = padded(
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Semantics(
              header: true,
              child: Text(
                lang.t('إزاي نلعب؟', 'Ezay nel3ab?'),
                style: AppText.display(24, height: 1.2),
              ),
            ),
          ),
          _Steps(steps: _howToSteps(lang)),
        ],
      ),
    );

    Widget stack(List<Widget> items, {double gap = 28}) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (i, item) in items.indexed) ...[
          if (i > 0) SizedBox(height: gap),
          item,
        ],
      ],
    );

    return _Reveal(
      child: Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (resume != null) ...[resume, const SizedBox(height: 14)],
            stack([play, ...rows, howTo]),
          ],
        ),
      ),
    );
  }
}

/// The main call to action: host a game or join one.
class _PlayCard extends StatelessWidget {
  const _PlayCard();

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final nav = ShellNav.of(context);
    final radius = BorderRadius.circular(28);

    return Container(
      decoration: BoxDecoration(
        borderRadius: radius,
        color: AppColors.card,
        border: Border.all(color: AppColors.gold.withValues(alpha: 0.25)),
        boxShadow: [
          cssShadow(AppColors.shadow.withAlpha(0x73), y: 24, blur: 60),
        ],
      ),
      child: ClipRRect(
        borderRadius: radius,
        child: Stack(
          children: [
            Positioned.fill(
              child: CoverAsset(
                BrandImages.herowide,
                alignment: const Alignment(-0.6, -0.4),
              ),
            ),
            Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.bottomCenter,
                    end: Alignment.topCenter,
                    colors: [
                      AppColors.card,
                      AppColors.homeSmoke.withAlpha(0xE6),
                      AppColors.homeSmoke.withAlpha(0x33),
                    ],
                    stops: [0, 0.45, 1],
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 120, 18, 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    lang.t('يلا نلعب؟', 'Yalla nel3ab?'),
                    style: AppText.display(40, height: 1.1),
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      _Chip(
                        icon: LucideIcons.users,
                        label: lang.t('فريقين', 'Fare2een'),
                      ),
                      _Chip(
                        icon: LucideIcons.layoutGrid,
                        label: lang.t(
                          '${lang.toAr(boardCategories)} فئات',
                          '$boardCategories fe2at',
                        ),
                      ),
                      _Chip(
                        icon: LucideIcons.circleQuestionMark,
                        label: lang.t(
                          '${lang.toAr(boardQuestions)} سؤال',
                          '$boardQuestions so2al',
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  Row(
                    children: [
                      Expanded(
                        flex: 3,
                        child: PlayButton(
                          height: 60,
                          onPressed: () => nav.go(AppRoute.play),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.play_arrow_rounded, size: 26),
                              const SizedBox(width: 6),
                              Flexible(
                                child: Text(
                                  lang.t('العب', 'EL3AB'),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppText.sans(
                                    20,
                                    weight: FontWeight.w700,
                                    color: Colors.white,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        flex: 2,
                        child: Semantics(
                          button: true,
                          child: Pressable(
                            onTap: nav.openJoin,
                            child: Container(
                              height: 60,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                              ),
                              decoration: glassDecoration(
                                radius: BorderRadius.circular(16),
                                borderColor: AppColors.gold.withValues(
                                  alpha: 0.45,
                                ),
                              ),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  const Icon(
                                    LucideIcons600.keyRound,
                                    size: 19,
                                    color: AppColors.gold,
                                  ),
                                  const SizedBox(width: 8),
                                  Flexible(
                                    child: FittedBox(
                                      fit: BoxFit.scaleDown,
                                      child: Text(
                                        lang.t(
                                          'معاك كود؟ ادخل',
                                          '3andak code? Khosh',
                                        ),
                                        maxLines: 1,
                                        style: AppText.sans(
                                          16,
                                          weight: FontWeight.w700,
                                          color: AppColors.gold,
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  const _TokenLine(),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Token note under the play buttons: free on a passcode server, a token
/// a game on a phone one.
class _TokenLine extends StatelessWidget {
  const _TokenLine();

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Icon(LucideIcons.coins, size: 15, color: AppColors.gold),
        const SizedBox(width: 6),
        Flexible(
          child: Text(
            context.game.session.phoneMode
                ? lang.t(
                    'كل لعبة بتحتاج توكن واحد',
                    'Kol le3ba bete7tag token wa7ed',
                  )
                : lang.t(
                    'تجريبي: اللعب مجاني لحد ما المتجر يفتح',
                    'Tagreeby: el le3b magany le7ad ma el matgar yeftah',
                  ),
            style: AppText.sans(
              13,
              color: AppColors.ivory.withValues(alpha: 0.65),
            ),
          ),
        ),
      ],
    );
  }
}

/// Unfinished game on this phone: jump back to the board.
class _ResumeCard extends StatelessWidget {
  const _ResumeCard({required this.game});

  final Game game;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    void resume() => openHeldRoom(context);

    return Semantics(
      button: true,
      child: Pressable(
        scale: 0.98,
        onTap: resume,
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(22),
            color: AppColors.play.withValues(alpha: 0.14),
            border: Border.all(color: AppColors.play.withValues(alpha: 0.6)),
          ),
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: const BoxDecoration(
                  color: AppColors.play,
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.play_arrow_rounded,
                  size: 28,
                  color: Colors.white,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      lang.t('كمّلوا', 'Kammelo'),
                      style: AppText.display(20, height: 1.2),
                    ),
                    const SizedBox(height: 2),
                    Text.rich(
                      TextSpan(
                        children: [
                          for (var t = 0; t < 2; t++) ...[
                            if (t > 0) const TextSpan(text: '  –  '),
                            TextSpan(
                              text: '${game.teamNames[t]} ',
                              style: AppText.sans(13, weight: FontWeight.w600),
                            ),
                            TextSpan(
                              text: lang.toAr(game.scores[t]),
                              style: AppText.num(14, color: teamColors[t]),
                            ),
                          ],
                        ],
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Text(
                lang.toAr('${game.resolvedCount}/${game.totalQuestions}'),
                textDirection: TextDirection.ltr,
                style: AppText.num(
                  14,
                  color: AppColors.ivory.withValues(alpha: 0.7),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(999),
        color: Colors.black.withValues(alpha: 0.25),
        border: Border.all(color: Colors.white.withValues(alpha: 0.12)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: AppColors.gold),
          const SizedBox(width: 6),
          Text(label, style: AppText.sans(13, weight: FontWeight.w600)),
        ],
      ),
    );
  }
}

/// "How to play": the three steps as compact rows in one card.
class _Steps extends StatelessWidget {
  const _Steps({required this.steps});

  final List<(String, String)> steps;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Glass(
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 6),
      child: Column(
        children: [
          for (final (i, (title, sub)) in steps.indexed) ...[
            if (i > 0)
              Divider(height: 1, color: Colors.white.withValues(alpha: 0.08)),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 14),
              child: Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    alignment: Alignment.center,
                    decoration: const BoxDecoration(
                      color: AppColors.gold,
                      shape: BoxShape.circle,
                    ),
                    child: Text(
                      lang.toAr(i + 1),
                      style: AppText.num(18, color: AppColors.forest),
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(title, style: AppText.display(21, height: 1.3)),
                        Text(
                          sub,
                          style: AppText.sans(
                            13,
                            color: AppColors.ivory.withValues(alpha: 0.6),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Fade up 12px over 420 ms when the page opens.
class _Reveal extends StatelessWidget {
  const _Reveal({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: motionFor(context, const Duration(milliseconds: 420)),
      curve: easeBrand,
      builder: (context, v, child) => Opacity(
        opacity: v,
        child: Transform.translate(
          offset: Offset(0, 12 * (1 - v)),
          child: child,
        ),
      ),
      child: child,
    );
  }
}
