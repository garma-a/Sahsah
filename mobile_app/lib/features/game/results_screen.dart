import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/audio/sound.dart';
import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/backdrops.dart';
import '../../core/ui/category_cover.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/surfaces.dart';
import '../home/promo_banner.dart' show BulbFrame;
import '../../data/catalog.dart';
import 'game_controller.dart';
import 'setup_screen.dart';
import 'ui/game_ui.dart';
import '../../core/ui/motion.dart';

/// Final scores, locked on the server. Leaving closes the room.
class ResultsScreen extends StatefulWidget {
  const ResultsScreen({super.key});

  @override
  State<ResultsScreen> createState() => _ResultsScreenState();
}

class _ResultsScreenState extends State<ResultsScreen> {
  Game? _game;

  @override
  void initState() {
    super.initState();
    HapticFeedback.heavyImpact();
    context.sound.play(Sfx.win);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Keep our own copy: the controller forgets the game when we leave.
    _game ??= context.game.game;
  }

  void _home() {
    context.game.discard();
    Navigator.of(context).popUntil((route) => route.isFirst);
  }

  void _replay() {
    final game = _game!;
    context.game.discard();
    final navigator = Navigator.of(context);
    navigator.popUntil((route) => route.isFirst);
    // Back to setup with the same teams and categories (Q74).
    openSetup(
      navigator.context,
      categoryIds: game.categoryIds,
      teams: game.teamNames,
    );
  }

  @override
  Widget build(BuildContext context) {
    final game = _game;
    if (game == null) {
      return const GameScaffold(backdrop: Backdrop.winners, child: SizedBox());
    }
    final leader = game.leader;
    final stage = BulbFrame(
      child: _Stage(game: game, leader: leader),
    );
    final categories = _CategoriesPanel(game: game);
    final bar = _ResultsBar(
      game: game,
      onReplay: context.game.isGuest ? null : _replay,
      onHome: _home,
    );

    final screen = GameScaffold(
      backdrop: Backdrop.winners,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
        child: LayoutBuilder(
          builder: (context, box) {
            // Game screens are landscape: the result beside the categories.
            if (box.maxWidth > box.maxHeight) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Expanded(flex: 3, child: stage),
                        const SizedBox(width: 14),
                        Expanded(flex: 2, child: categories),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  bar,
                ],
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(flex: 3, child: stage),
                const SizedBox(height: 12),
                Expanded(flex: 2, child: categories),
                const SizedBox(height: 12),
                bar,
              ],
            );
          },
        ),
      ),
    );

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _home();
      },
      child: Stack(
        children: [
          Positioned.fill(child: screen),
          // A winner gets a burst of confetti; a tie doesn't.
          if (leader != null) const Positioned.fill(child: _Confetti()),
        ],
      ),
    );
  }
}

/// The red stage in its bulbs: the trophy and the winner's name, then a
/// podium with both teams' totals (level on a tie).
class _Stage extends StatelessWidget {
  const _Stage({required this.game, required this.leader});

  final Game game;
  final int? leader;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final win = leader;
    final name = win == null
        ? lang.t('تعادل!', 'Ta3adol!')
        : game.teamNames[win];
    final title = Row(
      children: [
        const Icon(LucideIcons600.trophy, size: 44, color: AppColors.sun),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                win == null
                    ? lang.t('النتيجة', 'El nateega')
                    : lang.t('الفايز هو', 'El fayez howa'),
                style: AppText.sans(
                  17,
                  weight: FontWeight.w800,
                  color: AppColors.sun,
                  height: 1.2,
                ),
              ),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: AlignmentDirectional.centerStart,
                child: Text(
                  name,
                  maxLines: 1,
                  style:
                      AppText.display(
                        46,
                        height: 1.15,
                        color: AppColors.brandCream,
                      ).copyWith(
                        shadows: const [
                          Shadow(color: AppColors.ink, offset: Offset(3, 3)),
                        ],
                      ),
                ),
              ),
            ],
          ),
        ),
      ],
    );

    // The winner stands on the taller block; on a tie both stand level.
    final order = win == null ? [0, 1] : [win, 1 - win];
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 12, 18, 0),
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0.9, end: 1),
        duration: motionFor(context, const Duration(milliseconds: 600)),
        curve: Curves.elasticOut,
        builder: (context, v, child) => Transform.scale(scale: v, child: child),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            title,
            const SizedBox(height: 6),
            Text(
              lang.t(
                // A lone Arabic zero is a dot, so none is said in words.
                game.resolvedCount == 0
                    ? 'ولا سؤال من ${lang.toAr(game.totalQuestions)}'
                    : '${lang.toAr(game.resolvedCount)} سؤال من ${lang.toAr(game.totalQuestions)}',
                '${game.resolvedCount} so2al men ${game.totalQuestions}',
              ),
              style: AppText.sans(
                14,
                weight: FontWeight.w700,
                color: Colors.white,
              ),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: LayoutBuilder(
                builder: (context, box) => Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    for (final (i, team) in order.indexed) ...[
                      if (i > 0) const SizedBox(width: 12),
                      SizedBox(
                        width: math.min(190, (box.maxWidth - 12) / 2),
                        height:
                            box.maxHeight * (i == 0 || win == null ? 1 : 0.7),
                        child: _Podium(
                          game: game,
                          team: team,
                          place: win == null ? 1 : i + 1,
                          crowned: win == team,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// One team on the podium: its name on a tag, then a block of its colour
/// with its total and its place.
class _Podium extends StatelessWidget {
  const _Podium({
    required this.game,
    required this.team,
    required this.place,
    required this.crowned,
  });

  final Game game;
  final int team;
  final int place;
  final bool crowned;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final color = teamColors[team];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (crowned)
          const Pop(
            trigger: true,
            child: Icon(LucideIcons600.crown, size: 30, color: AppColors.sun),
          ),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: AppColors.ink, width: 3),
          ),
          child: Text(
            game.teamNames[team],
            textAlign: TextAlign.center,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppText.display(17, height: 1.3, color: AppColors.ink),
          ),
        ),
        const SizedBox(height: 6),
        Expanded(
          child: Container(
            decoration: BoxDecoration(
              color: color,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(16),
              ),
              border: const Border(
                top: BorderSide(color: AppColors.ink, width: 4),
                left: BorderSide(color: AppColors.ink, width: 4),
                right: BorderSide(color: AppColors.ink, width: 4),
              ),
            ),
            padding: const EdgeInsets.all(8),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TweenAnimationBuilder<double>(
                    tween: Tween(begin: 0, end: game.scores[team].toDouble()),
                    duration: motionFor(
                      context,
                      const Duration(milliseconds: 1200),
                    ),
                    curve: Curves.easeOutCubic,
                    // An Arabic zero is a dot, so zero is written out, as on
                    // the board.
                    builder: (context, v, _) => Text(
                      v.round() == 0 && lang.ar ? 'صفر' : lang.toAr(v.round()),
                      textDirection: TextDirection.ltr,
                      style: AppText.num(40, color: AppColors.ink, height: 1.1),
                    ),
                  ),
                  Text(
                    lang.t('نقطة', 'no2ta'),
                    style: AppText.sans(
                      13,
                      weight: FontWeight.w800,
                      color: AppColors.ink,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.ink,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      lang.t('المركز ${lang.toAr(place)}', 'El markaz $place'),
                      style: AppText.sans(
                        13,
                        weight: FontWeight.w800,
                        color: Colors.white,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// The white panel of the game's categories: each poster with the team
/// that took the most points in it, and both teams' points.
class _CategoriesPanel extends StatelessWidget {
  const _CategoriesPanel({required this.game});

  final Game game;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: AppColors.ink, width: 4),
        boxShadow: [inkDrop(5)],
      ),
      child: DefaultTextStyle.merge(
        style: const TextStyle(color: AppColors.ink),
        child: CustomScrollView(
          slivers: [
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
              sliver: SliverToBoxAdapter(
                child: Text(
                  lang.t('نتيجة الفئات', 'Nateeget el fe2at'),
                  textAlign: TextAlign.center,
                  style: AppText.display(20, height: 1.2, color: AppColors.ink),
                ),
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(12, 4, 12, 14),
              sliver: SliverGrid.builder(
                gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                  maxCrossAxisExtent: 110,
                  mainAxisSpacing: 12,
                  crossAxisSpacing: 10,
                  childAspectRatio: 0.62,
                ),
                itemCount: game.categoryIds.length,
                itemBuilder: (context, i) => _CategoryResult(
                  game: game,
                  categoryId: game.categoryIds[i],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// One category's poster, a ribbon with who took it, and the points.
class _CategoryResult extends StatelessWidget {
  const _CategoryResult({required this.game, required this.categoryId});

  final Game game;
  final String categoryId;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final totals = game.categoryPoints(categoryId);
    final took = totals[0] == totals[1]
        ? null
        : totals[0] > totals[1]
        ? 0
        : 1;
    final name = game.nameOf(categoryId);
    final ribbon = took == null
        ? (totals[0] == 0
              ? lang.t('محدش', 'Ma7adsh')
              : lang.t('تعادل', 'Ta3adol'))
        : game.teamNames[took];
    String pts(int p) => p == 0 && lang.ar ? 'صفر' : lang.toAr(p);
    return Semantics(
      label: lang.t(
        '$name: ${game.teamNames[0]} ${pts(totals[0])}، ${game.teamNames[1]} ${pts(totals[1])}',
        '$name: ${game.teamNames[0]} ${totals[0]}, ${game.teamNames[1]} ${totals[1]}',
      ),
      excludeSemantics: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                Positioned.fill(
                  bottom: 12,
                  child: Opacity(
                    opacity: took == null ? 0.6 : 1,
                    child: Container(
                      decoration: BoxDecoration(
                        border: Border.all(color: AppColors.ink, width: 3),
                      ),
                      child: CategoryCover(
                        image: coverOf(context.catalog.byId(categoryId)),
                        name: name,
                        tone: game.categoryIds.indexOf(categoryId),
                        footInset: 16,
                      ),
                    ),
                  ),
                ),
                PositionedDirectional(
                  bottom: 0,
                  start: -4,
                  end: -4,
                  child: Transform.rotate(
                    angle: -2 * math.pi / 180,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 6,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: took == null
                            ? AppColors.brandCream
                            : teamColors[took],
                        border: Border.all(color: AppColors.ink, width: 2.5),
                      ),
                      child: Text(
                        ribbon,
                        textAlign: TextAlign.center,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.sans(
                          13,
                          weight: FontWeight.w800,
                          color: AppColors.ink,
                          height: 1.2,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              for (var t = 0; t < 2; t++) ...[
                if (t > 0) const SizedBox(width: 4),
                Expanded(
                  child: Container(
                    padding: const EdgeInsets.symmetric(vertical: 2),
                    decoration: BoxDecoration(
                      color: teamColors[t].withValues(
                        alpha: totals[t] == 0 ? 0.25 : 1,
                      ),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: AppColors.ink, width: 2),
                    ),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        pts(totals[t]),
                        textDirection: TextDirection.ltr,
                        style: AppText.num(
                          14,
                          color: AppColors.ink,
                          height: 1.2,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

/// The white bar under the result: a note when the game ended early,
/// then "play again" (the host's) and "leave".
class _ResultsBar extends StatelessWidget {
  const _ResultsBar({
    required this.game,
    required this.onReplay,
    required this.onHome,
  });

  final Game game;
  final VoidCallback? onReplay;
  final VoidCallback onHome;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final early = game.resolvedCount < game.totalQuestions;
    final replay = onReplay;
    return Container(
      height: 72,
      padding: const EdgeInsets.symmetric(horizontal: 14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: AppColors.ink, width: 4),
      ),
      child: Row(
        children: [
          if (early)
            Flexible(
              child: CustomPaint(
                painter: const DashedOutline(color: AppColors.ink),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 8,
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        LucideIcons.info,
                        size: 16,
                        color: AppColors.ink,
                      ),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          lang.t('اللعبة خلصت بدري', 'El le3ba khelset badry'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppText.sans(
                            14,
                            weight: FontWeight.w800,
                            color: AppColors.ink,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          const Spacer(),
          if (replay != null) ...[
            SizedBox(
              width: 220,
              child: GameButton(
                key: const ValueKey('results-replay'),
                height: 52,
                radius: 999,
                depth: 4,
                color: AppColors.sun,
                semanticLabel: lang.t('نلعب تاني', 'Nel3ab tany'),
                onTap: replay,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    lang.t('نلعب تاني', 'Nel3ab tany'),
                    style: AppText.display(
                      22,
                      height: 1.1,
                      color: AppColors.ink,
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(width: 12),
          ],
          SizedBox(
            width: 130,
            child: GameButton(
              key: const ValueKey('results-home'),
              height: 52,
              radius: 999,
              depth: 4,
              color: Colors.white,
              semanticLabel: lang.t('اخرج', 'Okhrog'),
              onTap: onHome,
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  lang.t('اخرج', 'Okhrog'),
                  style: AppText.sans(
                    18,
                    weight: FontWeight.w800,
                    color: AppColors.ink,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One burst of paper confetti in the brand's colours, falling once when
/// the result comes in. Nothing with the system's animations off.
class _Confetti extends StatefulWidget {
  const _Confetti();

  @override
  State<_Confetti> createState() => _ConfettiState();
}

class _ConfettiState extends State<_Confetti>
    with SingleTickerProviderStateMixin {
  late final _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2800),
  );
  final _pieces = List.generate(70, (i) => _Piece(math.Random(i * 7919)));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_c.isAnimating &&
        _c.value == 0 &&
        !MediaQuery.disableAnimationsOf(context)) {
      _c.forward();
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) return const SizedBox();
    return IgnorePointer(
      child: ExcludeSemantics(
        child: RepaintBoundary(
          child: CustomPaint(
            size: Size.infinite,
            painter: _ConfettiPainter(_c, _pieces),
          ),
        ),
      ),
    );
  }
}

class _Piece {
  _Piece(math.Random r)
    : x = r.nextDouble(),
      delay = r.nextDouble() * 0.25,
      drift = (r.nextDouble() - 0.5) * 0.25,
      fall = 0.75 + r.nextDouble() * 0.5,
      spin = (r.nextDouble() - 0.5) * 18,
      size = 6 + r.nextDouble() * 6,
      color = const [
        AppColors.press,
        AppColors.cyan,
        AppColors.sun,
        AppColors.green,
        AppColors.pinkPress,
        AppColors.logoBlue,
      ][r.nextInt(6)];

  final double x, delay, drift, fall, spin, size;
  final Color color;
}

class _ConfettiPainter extends CustomPainter {
  _ConfettiPainter(this.t, this.pieces) : super(repaint: t);

  final Animation<double> t;
  final List<_Piece> pieces;

  @override
  void paint(Canvas canvas, Size size) {
    if (t.value == 0 || t.value == 1) return;
    final paint = Paint();
    for (final p in pieces) {
      final local = ((t.value - p.delay) / (1 - p.delay)).clamp(0.0, 1.0);
      if (local == 0) continue;
      // Falls from above the top with a little sway, fading at the end.
      final y = -0.1 + local * local * p.fall * 1.3;
      final x = p.x + p.drift * local + math.sin(local * 9 + p.x * 6) * 0.02;
      paint.color = p.color.withValues(
        alpha: 1 - ((local - 0.8) / 0.2).clamp(0.0, 1.0),
      );
      canvas
        ..save()
        ..translate(x * size.width, y * size.height)
        ..rotate(p.spin * local)
        ..drawRect(
          Rect.fromCenter(
            center: Offset.zero,
            width: p.size,
            height: p.size * 0.6,
          ),
          paint,
        )
        ..restore();
    }
  }

  @override
  bool shouldRepaint(_ConfettiPainter old) => false;
}
