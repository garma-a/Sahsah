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
import '../../core/ui/whole_name.dart';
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

  /// Leaving closes the room for good, so the host is asked first.
  Future<void> _home() async {
    final lang = context.lang;
    final leave = await confirmDialog(
      context,
      title: lang.t('تخرجوا من النتيجة؟', 'Tekhrogo men el nateega?'),
      message: lang.t(
        'الغرفة هتتقفل، ومش هتقدروا ترجعوا للنتيجة دي تاني.',
        'El oda hatet2efel, w mesh hate2daro terga3o lel nateega di tany.',
      ),
      confirm: lang.t('اخرج', 'Okhrog'),
      destructive: true,
    );
    if (!leave || !mounted) return;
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
    final name = win == null ? lang.t('تعادل', 'Ta3adol') : game.teamNames[win];
    final label = win == null
        ? lang.t('النتيجة', 'El nateega')
        : lang.t('الفايز هو', 'El fayez howa');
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
                label,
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
                child: _WinnerName(name),
              ),
            ],
          ),
        ),
      ],
    );

    // The winner stands on the taller block; on a tie both stand level.
    final order = win == null ? [0, 1] : [win, 1 - win];
    final played = Text(
      lang.t(
        // A lone Arabic zero is a dot, so none is said in words.
        '${game.resolvedCount == 0 ? 'ولا سؤال' : questionCount(lang, game.resolvedCount)} من ${lang.toAr(game.totalQuestions)}',
        '${questionCount(lang, game.resolvedCount)} men ${game.totalQuestions}',
      ),
      style: AppText.sans(14, weight: FontWeight.w700, color: Colors.white),
    );
    final full = Padding(
      padding: const EdgeInsets.fromLTRB(18, 12, 18, 0),
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0.9, end: 1),
        duration: motionFor(context, const Duration(milliseconds: 600)),
        curve: Curves.easeOutCubic,
        builder: (context, v, child) => Transform.scale(scale: v, child: child),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            title,
            const SizedBox(height: 6),
            played,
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
    // Who won, said once and read out as it appears.
    final [a, b] = [for (final t in order) lang.count(game.scores[t])];
    final sentence = win == null
        ? lang.t('تعادل، $a مقابل $b', 'Ta3adol, $a mo2abel $b')
        : lang.t('$name كسبوا، $a مقابل $b', '$name kesbo, $a mo2abel $b');
    return Semantics(
      container: true,
      liveRegion: true,
      label: sentence,
      explicitChildNodes: true,
      child: LayoutBuilder(
        builder: (context, box) {
          // What the title, at this text size, leaves the podium. With too
          // little the totals shrank to nothing, so there they come first.
          final podium =
              box.maxHeight - MediaQuery.textScalerOf(context).scale(95) - 26;
          return podium < 150
              ? _ShortStage(
                  game: game,
                  label: label,
                  name: name,
                  played: played,
                  order: order,
                )
              : full;
        },
      ),
    );
  }
}

/// The stage on a short screen, or with big text: the winner's name on one
/// line, then both totals side by side. Each part has its share of the
/// height and shrinks inside it, so none can push another out.
class _ShortStage extends StatelessWidget {
  const _ShortStage({
    required this.game,
    required this.label,
    required this.name,
    required this.played,
    required this.order,
  });

  final Game game;

  /// "The winner is": the trophy says it here; screen readers hear it.
  final String label;
  final String name;
  final Widget played;
  final List<int> order;

  @override
  Widget build(BuildContext context) {
    Widget part(int flex, Widget child) => Expanded(
      flex: flex,
      child: FittedBox(fit: BoxFit.scaleDown, child: child),
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 6, 14, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          part(
            3,
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  LucideIcons600.trophy,
                  size: 36,
                  color: AppColors.sun,
                  semanticLabel: label,
                ),
                const SizedBox(width: 10),
                _WinnerName(name),
              ],
            ),
          ),
          part(1, played),
          const SizedBox(height: 6),
          Expanded(
            flex: 5,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final (i, team) in order.indexed) ...[
                  if (i > 0) const SizedBox(width: 10),
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: teamColors[team],
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: AppColors.ink, width: 3),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          part(2, _TeamName(game: game, team: team)),
                          part(3, _Total(team: team, score: game.scores[team])),
                        ],
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The winner's name (or "a draw"), with the design's hard shadow.
class _WinnerName extends StatelessWidget {
  const _WinnerName(this.name);

  final String name;

  @override
  Widget build(BuildContext context) => Text(
    name,
    maxLines: 1,
    style: AppText.display(46, height: 1.15, color: AppColors.brandCream)
        .copyWith(
          shadows: const [Shadow(color: AppColors.ink, offset: Offset(3, 3))],
        ),
  );
}

class _TeamName extends StatelessWidget {
  const _TeamName({required this.game, required this.team});

  final Game game;
  final int team;

  @override
  Widget build(BuildContext context) => Text(
    game.teamNames[team],
    key: ValueKey('result-name-$team'),
    maxLines: 1,
    style: AppText.display(17, height: 1.3, color: AppColors.ink),
  );
}

/// A team's total, counting up to its score.
class _Total extends StatelessWidget {
  const _Total({required this.team, required this.score});

  final int team;
  final int score;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: score.toDouble()),
      duration: motionFor(context, const Duration(milliseconds: 1200)),
      curve: Curves.easeOutCubic,
      // The stage says the result in one sentence; a number half-way
      // through counting would only confuse.
      builder: (context, v, _) => ExcludeSemantics(
        child: Text(
          lang.count(v.round()),
          key: ValueKey('result-score-$team'),
          textDirection: TextDirection.ltr,
          style: AppText.num(40, color: AppColors.ink, height: 1.1),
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
          // A long name shrinks to its line; it's never cut.
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: _TeamName(game: game, team: team),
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
                  _Total(team: team, score: game.scores[team]),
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
    return Semantics(
      label: lang.t(
        '$name: ${game.teamNames[0]} ${lang.count(totals[0])}، ${game.teamNames[1]} ${lang.count(totals[1])}',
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
                      padding: const EdgeInsets.symmetric(vertical: 1),
                      decoration: BoxDecoration(
                        color: took == null
                            ? AppColors.brandCream
                            : teamColors[took],
                        border: Border.all(color: AppColors.ink, width: 2.5),
                      ),
                      child: WholeName(
                        name: ribbon,
                        centered: true,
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
                        lang.count(totals[t]),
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
          // The note takes all that the buttons leave.
          Expanded(
            child: !early
                ? const SizedBox()
                : Align(
                    alignment: AlignmentDirectional.centerStart,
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
                                lang.t(
                                  'اللعبة خلصت بدري',
                                  'El le3ba khelset badry',
                                ),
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
          ),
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
