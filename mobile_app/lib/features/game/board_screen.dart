import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/backdrops.dart';
import '../../core/ui/category_cover.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/surfaces.dart';
import '../../core/ui/whole_name.dart';
import '../../data/catalog.dart';
import 'game_controller.dart';
import 'model/question.dart';
import 'lobby_screen.dart';
import 'question_screen.dart';
import 'results_screen.dart';
import 'ui/game_ui.dart';
import '../../core/ui/motion.dart';

/// The 6 × 6 board the host plays from.
class BoardScreen extends StatefulWidget {
  const BoardScreen({super.key});

  /// The progress box at the middle of the foot, between the two scores. The
  /// award message shows over it, so it covers nothing the next team needs.
  static const progressSize = Size(200, 74);
  static const footGap = 10.0;

  @override
  State<BoardScreen> createState() => _BoardScreenState();
}

class _BoardScreenState extends State<BoardScreen> {
  bool _leaving = false;

  @override
  void initState() {
    super.initState();
    // The host's phone shouldn't sleep in the middle of a round.
    WakelockPlus.enable().ignore();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      // Restored mid-question (app was closed): reopen it, once the room is
      // in (its fetch at start may have failed).
      final game = context.game;
      await game.ensureLoaded();
      final active = game.game?.activeId;
      if (mounted && active != null) _openQuestion(active);
    });
  }

  @override
  void dispose() {
    WakelockPlus.disable().ignore();
    super.dispose();
  }

  Future<void> _openQuestion(String id) async {
    await playQuestion(context, id);
    if (mounted && (context.game.game?.finished ?? false)) _showResults();
  }

  void _showResults() {
    if (_leaving) return;
    _leaving = true;
    // The award message belongs over the board's foot, not the results.
    ScaffoldMessenger.of(context).removeCurrentSnackBar();
    Navigator.of(
      context,
    ).pushReplacement(MaterialPageRoute(builder: (_) => const ResultsScreen()));
  }

  Future<void> _exit() async {
    final lang = context.lang;
    final ok = await confirmDialog(
      context,
      title: lang.t('نخرج من اللعبة؟', 'Nokhrog men el le3ba?'),
      message: lang.t(
        'اللعبة هتفضل محفوظة، وتقدروا تكملوها من الرئيسية خلال ٢٤ ساعة.',
        'El le3ba hatfdal ma7fooza, w te2daro tkammelooha mel re2eseya khelal 24 sa3a.',
      ),
      confirm: lang.t('اخرج', 'Okhrog'),
    );
    if (ok && mounted) Navigator.of(context).pop();
  }

  Future<void> _endGame() async {
    final lang = context.lang;
    final ok = await confirmDialog(
      context,
      title: lang.t('ننهي اللعبة؟', 'Nenhy el le3ba?'),
      message: lang.t(
        'النتيجة هتتقفل على كده، ومش هتقدروا تكملوا الأسئلة الباقية.',
        'El nateega hat2fel 3ala keda, w mesh hate2daro tkammelo el as2ela el ba2ya.',
      ),
      confirm: lang.t('أنهي اللعبة', 'Anhy el le3ba'),
      cancel: lang.t('كمّلوا اللعب', 'Kammelo el le3b'),
      destructive: true,
    );
    if (!ok || !mounted) return;
    final game = context.game;
    await game.end();
    if (mounted && (game.game?.finished ?? false)) _showResults();
  }

  /// The category picked on the board: its poster lights up and offers its
  /// next question. It belongs to the team whose turn it was.
  String? _picked;
  int? _pickedTurn;

  /// The picked category's cheapest open question, or null when it's done.
  String? _nextIn(Game game, String categoryId) {
    for (var r = 0; r < tilePoints.length; r++) {
      final id = '$categoryId-$r';
      if (!game.results.containsKey(id)) return id;
    }
    return null;
  }

  /// "Fix the score": which team's total to correct.
  Future<void> _fixScore(Game game) async {
    final lang = context.lang;
    final team = await showDialog<int>(
      context: context,
      barrierColor: Colors.black.withValues(alpha: 0.6),
      builder: (dialogContext) => Dialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: const BorderSide(color: AppColors.ink, width: 4),
        ),
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                lang.t('نصحّح نتيجة مين؟', 'Nesa7a7 nateeget meen?'),
                style: AppText.display(22, height: 1.2, color: AppColors.ink),
              ),
              const SizedBox(height: 14),
              for (var t = 0; t < 2; t++) ...[
                if (t > 0) const SizedBox(height: 10),
                GameButton(
                  height: 52,
                  radius: 16,
                  depth: 4,
                  color: teamColors[t],
                  semanticLabel: game.teamNames[t],
                  onTap: () => Navigator.of(dialogContext).pop(t),
                  child: Text(
                    game.teamNames[t],
                    style: AppText.display(20, color: AppColors.ink),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
    if (team != null && mounted) await _editScore(context, game, team);
  }

  @override
  Widget build(BuildContext context) {
    final controller = context.game;
    final game = controller.game;
    // Back in the lobby (a game not started yet): the lobby takes over.
    if (controller.isHost && controller.lobby != null && !_leaving) {
      _leaving = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const HostLobbyScreen()),
        );
      });
    }
    if (game == null) {
      return GameScaffold(
        backdrop: Backdrop.board,
        child: _Gone(loading: controller.hasRoom),
      );
    }
    if (controller.controlLost) {
      return const GameScaffold(
        backdrop: Backdrop.board,
        child: _ControlLost(),
      );
    }
    final lang = context.lang;
    // The next team starts with nothing picked.
    if (_pickedTurn != game.turn) {
      _picked = null;
      _pickedTurn = game.turn;
    }
    // A finished category lets go of the pick.
    final picked = _picked != null && _nextIn(game, _picked!) != null
        ? _picked
        : null;
    final next = picked == null ? null : _nextIn(game, picked);

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _exit();
      },
      child: GameScaffold(
        backdrop: Backdrop.board,
        // Over the middle of the posters' pictures, under their names and
        // over their counts: clear of the turn, the buttons and the scores.
        noteAt: 0.41,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, BoardScreen.footGap),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _BoardTop(
                game: game,
                code: controller.invitation?.code,
                onExit: _exit,
                onEnd: _endGame,
              ),
              const SizedBox(height: 10),
              Expanded(
                child: BoardPanel(
                  child: BoardGrid(
                    game: game,
                    picked: picked,
                    onPick: (id) => setState(() => _picked = id),
                    onOpen: _openQuestion,
                    pickLabel: next == null
                        ? null
                        : lang.t('اختار دي', 'Ekhtar di'),
                    onPickGo: next == null ? null : () => _openQuestion(next),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              _BoardFoot(game: game, onFix: () => _fixScore(game)),
            ],
          ),
        ),
      ),
    );
  }
}

/// The board on a player's phone: the host's board, shown only. The host
/// picks, so its place says that, and the only control is the way out.
class ViewerBoard extends StatelessWidget {
  const ViewerBoard({super.key, required this.game, required this.onLeave});

  final Game game;
  final VoidCallback onLeave;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return GameScaffold(
      backdrop: Backdrop.board,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, BoardScreen.footGap),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: 48,
              child: Row(
                children: [
                  Expanded(
                    child: Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: AppColors.brandCream,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            lang.t(
                              'المضيف بيختار السؤال الجاي…',
                              'El host beyekhtar el so2al el gay…',
                            ),
                            style: AppText.sans(
                              15,
                              weight: FontWeight.w800,
                              color: AppColors.ink,
                              height: 1.2,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  _TopPill(
                    icon: LucideIcons.x,
                    label: lang.t('اخرج من الغرفة', 'Okhrog men el oda'),
                    onTap: onLeave,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            Expanded(
              child: BoardPanel(child: BoardGrid(game: game)),
            ),
            const SizedBox(height: 10),
            _BoardFoot(game: game),
          ],
        ),
      ),
    );
  }
}

/// The board's foot: the two scores, and between them how far the game has
/// come with the host's [onFix].
class _BoardFoot extends StatelessWidget {
  const _BoardFoot({required this.game, this.onFix});

  final Game game;
  final VoidCallback? onFix;

  @override
  Widget build(BuildContext context) => SizedBox(
    height: BoardScreen.progressSize.height,
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(child: TeamScore(game: game, team: 0)),
        const SizedBox(width: 12),
        _Progress(game: game, onFix: onFix),
        const SizedBox(width: 12),
        Expanded(child: TeamScore(game: game, team: 1)),
      ],
    ),
  );
}

/// The board's top row: the room's code, whose turn it is, and the
/// language, "leave" and "end the game".
class _BoardTop extends StatelessWidget {
  const _BoardTop({
    required this.game,
    required this.code,
    required this.onExit,
    required this.onEnd,
  });

  final Game game;
  final String? code;
  final VoidCallback onExit;
  final VoidCallback onEnd;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final room = code;
    return SizedBox(
      height: 48,
      child: Row(
        children: [
          if (room != null)
            Flexible(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Semantics(
                  label: lang.t(
                    'كود الغرفة ${room.split('').join(' ')}',
                    'Code el oda ${room.split('').join(' ')}',
                  ),
                  excludeSemantics: true,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: AppColors.brandCream,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text.rich(
                      TextSpan(
                        children: [
                          TextSpan(
                            text: lang.t('كود الغرفة: ', 'Code el oda: '),
                            style: AppText.sans(
                              13,
                              weight: FontWeight.w800,
                              color: AppColors.ink,
                            ),
                          ),
                          TextSpan(
                            text: lang.toAr(room),
                            style: AppText.num(
                              18,
                              color: AppColors.ink,
                              height: 1.1,
                            ).copyWith(letterSpacing: 2),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          const SizedBox(width: 10),
          Expanded(
            flex: 2,
            child: Align(child: TurnChip(game: game)),
          ),
          const SizedBox(width: 10),
          // Words, not two look-alike icons: one leaves, one ends the game.
          _TopPill(
            key: const ValueKey('board-end'),
            icon: LucideIcons.flag,
            label: lang.t('أنهي اللعبة', 'Anhy el le3ba'),
            strong: true,
            onTap: onEnd,
          ),
          const SizedBox(width: 6),
          _TopPill(
            key: const ValueKey('board-exit'),
            icon: LucideIcons.x,
            label: lang.t('خروج', 'Khoroog'),
            onTap: onExit,
          ),
        ],
      ),
    );
  }
}

/// A host control in the board's top corner: an icon and its word. The
/// [strong] one (ending the game) is red; leaving is quiet.
class _TopPill extends StatelessWidget {
  const _TopPill({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.strong = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool strong;

  @override
  Widget build(BuildContext context) {
    final face = strong ? AppColors.press : Colors.white;
    final ink = strong ? Colors.white : AppColors.ink;
    return Pressable(
      semanticLabel: label,
      onTap: onTap,
      child: SizedBox(
        height: 48,
        child: Center(
          child: Container(
            height: 44,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(
              color: face,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: AppColors.ink, width: 3),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 18, color: ink),
                const SizedBox(width: 6),
                Text(
                  label,
                  style: AppText.sans(14, weight: FontWeight.w800, color: ink),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Between the scores: how far the game has come, and the host's way to
/// fix a score.
class _Progress extends StatelessWidget {
  const _Progress({required this.game, required this.onFix});

  final Game game;
  final VoidCallback? onFix;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final host = context.game.isHost;
    final done = game.resolvedCount;
    final total = game.totalQuestions;
    final bar = ClipRRect(
      borderRadius: BorderRadius.circular(4),
      child: LinearProgressIndicator(
        value: total == 0 ? 0 : done / total,
        minHeight: 8,
        backgroundColor: AppColors.brandCream.withValues(alpha: 0.2),
        color: AppColors.sun,
      ),
    );
    // Shrinks a little rather than spill when system text is large.
    return SizedBox(
      key: const ValueKey('progress'),
      width: BoardScreen.progressSize.width,
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: SizedBox(
          width: BoardScreen.progressSize.width,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              FittedBox(
                fit: BoxFit.scaleDown,
                // On the room code's cream pill: the picture behind is busy.
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 1,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.brandCream,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    // Nothing played yet reads as a start, not "question zero".
                    // A comma, not "·": next to "٣٦" a dot reads as the digit ٠.
                    done == 0
                        ? lang.t(
                            'لسه ما بدأناش، ${lang.toAr(total)} سؤال',
                            'Lessa ma bada2nash, $total so2al',
                          )
                        : lang.t(
                            'سؤال ${lang.toAr(done)} من ${lang.toAr(total)}',
                            'So2al $done men $total',
                          ),
                    maxLines: 1,
                    style: AppText.sans(
                      14,
                      weight: FontWeight.w800,
                      color: AppColors.ink,
                    ),
                  ),
                ),
              ),
              // The fix-score pill's tap area already spaces it.
              SizedBox(height: host && !game.finished ? 0 : 4),
              if (!host || game.finished)
                bar
              else
                // The pill's 48px tap area reaches up over the bar (which isn't
                // a control) rather than making the column taller.
                Stack(
                  children: [
                    Column(children: [bar, const SizedBox(height: 40)]),
                    Positioned(
                      left: 0,
                      right: 0,
                      bottom: 0,
                      child: Center(
                        child: Pressable(
                          key: const ValueKey('fix-score'),
                          semanticLabel: lang.t(
                            'صحصح النتيجة',
                            'Sa7Sa7 el nateega',
                          ),
                          onTap: onFix,
                          child: SizedBox(
                            height: 48,
                            child: Align(
                              alignment: Alignment.bottomCenter,
                              widthFactor: 1,
                              child: Container(
                                height: 30,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    const Icon(
                                      LucideIcons.pencil,
                                      size: 14,
                                      color: AppColors.ink,
                                    ),
                                    const SizedBox(width: 6),
                                    Flexible(
                                      child: FittedBox(
                                        fit: BoxFit.scaleDown,
                                        child: Text(
                                          lang.t(
                                            'صحصح النتيجة',
                                            'Sa7Sa7 el nateega',
                                          ),
                                          style: AppText.sans(
                                            13,
                                            weight: FontWeight.w800,
                                            color: AppColors.ink,
                                            height: 1.1,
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
                      ),
                    ),
                  ],
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A team's name and score; tap to correct the total. When the score goes
/// up the pill pops and the points gained drop out under it.
class TeamScore extends StatefulWidget {
  const TeamScore({
    super.key,
    required this.game,
    required this.team,
    this.compact = false,
  });

  final Game game;
  final int team;
  final bool compact;

  @override
  State<TeamScore> createState() => _TeamScoreState();
}

class _TeamScoreState extends State<TeamScore>
    with SingleTickerProviderStateMixin {
  late final AnimationController _pop = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1500),
  );
  // The "+400" chip is drawn in the overlay so it sits on top of whatever
  // is under the pill.
  final _link = LayerLink();
  final _portal = OverlayPortalController();
  late int _seen;
  int _gain = 0;

  @override
  void initState() {
    super.initState();
    _seen = widget.game.scores[widget.team];
    _portal.show();
  }

  /// The game object is the same one each rebuild, so the last score is
  /// remembered here to notice a rise. A pill covered by another screen
  /// waits: when its screen is back it shows everything gained meanwhile.
  void _check() {
    if (!TickerMode.of(context)) return;
    final now = widget.game.scores[widget.team];
    if (now > _seen) {
      _gain = now - _seen;
      _pop.forward(from: 0);
    }
    _seen = now;
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _check();
  }

  @override
  void didUpdateWidget(TeamScore old) {
    super.didUpdateWidget(old);
    _check();
  }

  @override
  void dispose() {
    _pop.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final game = widget.game;
    final team = widget.team;
    final compact = widget.compact;
    final color = teamColors[team];
    const ink = AppColors.ink;
    final leading = game.leader == team;
    // Said the way the card shows it: «٢٠٠», «صفر».
    final score = lang.count(game.scores[team]);
    final pill = Pressable(
      semanticLabel: context.game.isHost
          ? lang.t(
              '${game.teamNames[team]}: $score نقطة، عدّل النقط',
              '${game.teamNames[team]}: $score no2ta, 3addel el no2at',
            )
          : lang.t(
              '${game.teamNames[team]}: $score نقطة',
              '${game.teamNames[team]}: $score no2ta',
            ),
      // Only the host corrects a score.
      onTap: game.finished || !context.game.isHost
          ? null
          : () => _editScore(context, game, team),
      child: AnimatedContainer(
        duration: motionFor(context, const Duration(milliseconds: 200)),
        // Full height on the board's score row; slim elsewhere.
        height: compact ? 44 : null,
        padding: const EdgeInsetsDirectional.fromSTEB(5, 0, 10, 0),
        // The website's score card: cream with an ink edge, the team name
        // on a ribbon of its colour and a big ink score. The leader gets
        // the crown and a deeper drop.
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(16),
          color: AppColors.paper,
          border: Border.all(color: AppColors.ink, width: 3),
          boxShadow: [inkDrop(leading ? 6 : 4)],
        ),
        child: Row(
          children: [
            if (leading) ...[
              Icon(LucideIcons600.crown, size: 16, color: ink),
              const SizedBox(width: 6),
            ],
            // Name at the start, a big score at the end: readable from
            // across the room.
            Expanded(
              child: WholeName(
                name: game.teamNames[team],
                color: color,
                style: AppText.display(
                  compact ? 16 : 20,
                  height: 1.2,
                  color: AppColors.ink,
                ),
              ),
            ),
            const SizedBox(width: 8),
            // The unit sits under the score so it takes no width from the
            // name; with big system text the pair shrinks to the pill.
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 96),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    TweenAnimationBuilder<double>(
                      tween: Tween(end: game.scores[team].toDouble()),
                      duration: motionFor(
                        context,
                        const Duration(milliseconds: 600),
                      ),
                      curve: Curves.easeOutCubic,
                      builder: (context, v, _) => Text(
                        lang.count(v.round()),
                        textDirection: TextDirection.ltr,
                        // The word is wider and has a tail, so it's set smaller.
                        style: AppText.num(
                          v.round() == 0 && lang.ar
                              ? (compact ? 16 : 21)
                              : (compact ? 20 : 26),
                          color: ink,
                          height: 1.05,
                        ),
                      ),
                    ),
                    Text(
                      lang.t('نقطة', 'no2ta'),
                      style: AppText.sans(
                        AppText.caption,
                        weight: FontWeight.w700,
                        color: AppColors.inkMuted,
                        height: 1.1,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );

    // The design's red "your turn" tag on the team that picks next.
    final yours = !compact && !game.finished && game.turn == team;
    final card = !yours
        ? pill
        : Stack(
            clipBehavior: Clip.none,
            children: [
              // The card sizes the stack; the tag hangs over its edge.
              pill,
              // On the name's side, clear of the score.
              PositionedDirectional(
                top: -15,
                start: 14,
                // Pops in, tilted like the design's tag, each time the turn
                // passes to this team (keyed by turn: a new turn replays it).
                child: TweenAnimationBuilder<double>(
                  key: ValueKey('turn-${game.resolvedCount}'),
                  tween: Tween(begin: 0, end: 1),
                  duration: motionFor(
                    context,
                    const Duration(milliseconds: 420),
                  ),
                  curve: Curves.easeOutCubic,
                  builder: (context, v, child) => Opacity(
                    opacity: v.clamp(0, 1),
                    child: Transform.rotate(
                      angle: -0.06 * v,
                      child: Transform.scale(
                        scale: 0.6 + 0.4 * v,
                        child: child,
                      ),
                    ),
                  ),
                  child: ExcludeSemantics(
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.press,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: AppColors.ink, width: 3),
                      ),
                      // A label on the card's edge: it stays its size, or
                      // big text would push it over the score.
                      child: Text(
                        lang.t('دوركم', 'Dorkom'),
                        textScaler: TextScaler.noScaling,
                        style: AppText.sans(
                          13,
                          weight: FontWeight.w800,
                          color: Colors.white,
                          height: 1.2,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          );

    final chip = Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      decoration: BoxDecoration(
        color: AppColors.gold,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppColors.ink, width: 3),
        boxShadow: [inkDrop(3)],
      ),
      child: Text(
        '+${lang.toAr(_gain)}',
        textDirection: TextDirection.ltr,
        style: AppText.num(17, color: AppColors.ink, height: 1.1),
      ),
    );

    return OverlayPortal(
      controller: _portal,
      // "+400" rises from the top edge of the pill over the score (the foot
      // of the screen is clipped; the turn's tag is on the name's side),
      // holds, then fades.
      overlayChildBuilder: (context) => Positioned(
        left: 0,
        top: 0,
        child: CompositedTransformFollower(
          link: _link,
          showWhenUnlinked: false,
          targetAnchor: const AlignmentDirectional(
            0.6,
            -1,
          ).resolve(Directionality.of(context)),
          followerAnchor: Alignment.bottomCenter,
          offset: const Offset(0, 8),
          child: IgnorePointer(
            // With animations off the chip just shows while the pop
            // runs, then goes: no drop, no fade.
            child: MediaQuery.disableAnimationsOf(context)
                ? AnimatedBuilder(
                    animation: _pop,
                    child: chip,
                    builder: (_, chip) =>
                        Visibility(visible: _pop.isAnimating, child: chip!),
                  )
                : FadeTransition(
                    opacity: TweenSequence<double>([
                      TweenSequenceItem(
                        tween: Tween(begin: 0.0, end: 1.0),
                        weight: 10,
                      ),
                      TweenSequenceItem(tween: ConstantTween(1.0), weight: 65),
                      TweenSequenceItem(
                        tween: Tween(begin: 1.0, end: 0.0),
                        weight: 25,
                      ),
                    ]).animate(_pop),
                    child: SlideTransition(
                      position:
                          Tween(
                            begin: const Offset(0, 0.6),
                            end: Offset.zero,
                          ).animate(
                            CurvedAnimation(
                              parent: _pop,
                              curve: const Interval(
                                0,
                                0.25,
                                curve: Curves.easeOutBack,
                              ),
                            ),
                          ),
                      child: chip,
                    ),
                  ),
          ),
        ),
      ),
      child: CompositedTransformTarget(
        link: _link,
        // A quick swell as the points land (not with animations off).
        child: MediaQuery.disableAnimationsOf(context)
            ? card
            : ScaleTransition(
                scale: TweenSequence<double>([
                  TweenSequenceItem(
                    tween: Tween(
                      begin: 1.0,
                      end: 1.08,
                    ).chain(CurveTween(curve: Curves.easeOut)),
                    weight: 12,
                  ),
                  TweenSequenceItem(
                    tween: Tween(
                      begin: 1.08,
                      end: 1.0,
                    ).chain(CurveTween(curve: Curves.easeIn)),
                    weight: 18,
                  ),
                  TweenSequenceItem(tween: ConstantTween(1.0), weight: 70),
                ]).animate(_pop),
                child: card,
              ),
      ),
    );
  }
}

/// Whose turn it is to pick a question, with an arrow towards that team's
/// score. The turn passes by itself after every settled question; tapping
/// hands it to the other team.
class TurnChip extends StatelessWidget {
  const TurnChip({super.key, required this.game});

  final Game game;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final controller = context.game;
    final team = game.turn;
    final color = teamColors[team];
    final name = game.teamNames[team];
    // Team 0's score sits at the start of the bar, team 1's at the end.
    final rtl = Directionality.of(context) == TextDirection.rtl;
    final arrow = Icon(
      (team == 0) == rtl ? LucideIcons.chevronsRight : LucideIcons.chevronsLeft,
      size: 18,
      color: AppColors.ink,
    );

    return Pressable(
      semanticLabel: lang.t(
        'الدور على $name، اضغط عشان تبدّل الدور',
        'El door 3ala $name, edghat 3ashan tebaddel el door',
      ),
      key: const ValueKey('turn-chip'),
      onTap: game.finished ? null : controller.switchTurn,
      // The design's turn banner: tilted, in the team's colour, in a 48px
      // tap area.
      child: SizedBox(
        height: 48,
        child: Center(
          widthFactor: 1,
          child: Transform.rotate(
            angle: -0.03,
            child: AnimatedContainer(
              duration: motionFor(context, const Duration(milliseconds: 220)),
              height: 40,
              constraints: const BoxConstraints(maxWidth: 360),
              padding: const EdgeInsets.symmetric(horizontal: 14),
              decoration: BoxDecoration(
                color: color,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: AppColors.ink, width: 3),
                boxShadow: [inkDrop(4)],
              ),
              child: LayoutBuilder(
                builder: (context, box) {
                  final style = AppText.sans(
                    15,
                    weight: FontWeight.w800,
                    color: AppColors.ink,
                    height: 1.1,
                  );
                  final full = lang.t(
                    'الدور على $name: اختاروا فئة',
                    'Dor $name: ekhtaro fe2a',
                  );
                  // The sentence when it fits; else the team's name with the
                  // arrow, shrunk rather than cut. The whole sentence is
                  // still read out.
                  final painter = TextPainter(
                    text: TextSpan(text: full, style: style),
                    textDirection: Directionality.of(context),
                    textScaler: MediaQuery.textScalerOf(context),
                    maxLines: 1,
                  )..layout();
                  final fits = painter.width <= box.maxWidth - 22;
                  painter.dispose();
                  return Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (team == 0) ...[arrow, const SizedBox(width: 4)],
                      Flexible(
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Text(
                            fits ? full : name,
                            maxLines: 1,
                            style: style,
                          ),
                        ),
                      ),
                      if (team == 1) ...[const SizedBox(width: 4), arrow],
                    ],
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Host enters a new nonnegative total (Q55).
Future<void> _editScore(BuildContext context, Game game, int team) async {
  final controller = context.game;
  final saved = await showPaperSheet<int>(
    context: context,
    builder: (_) => _ScoreSheet(game: game, team: team),
  );
  if (saved != null) controller.setScore(team, saved);
}

/// The new total, with −100 and +100 beside it. It owns its field, so the
/// field lives as long as the sheet, closing animation included.
class _ScoreSheet extends StatefulWidget {
  const _ScoreSheet({required this.game, required this.team});

  final Game game;
  final int team;

  @override
  State<_ScoreSheet> createState() => _ScoreSheetState();
}

class _ScoreSheetState extends State<_ScoreSheet> {
  late int value = widget.game.scores[widget.team];
  late final field = TextEditingController(text: '$value');

  @override
  void dispose() {
    field.dispose();
    super.dispose();
  }

  void set(int v) => setState(() {
    value = v < 0 ? 0 : v;
    field.text = '$value';
  });

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final game = widget.game;
    final team = widget.team;
    final color = teamColors[team];
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            lang.t('تعديل نقط الفريق', 'Ta3deel no2at el fare2'),
            style: AppText.display(26, height: 1.2, color: AppColors.ink),
          ),
        ),
        const SizedBox(height: AppSpace.xs),
        // The team in its colour, its name in ink (yellow words on white
        // don't read).
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: Container(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpace.md,
              vertical: 2,
            ),
            decoration: BoxDecoration(
              color: color,
              borderRadius: BorderRadius.circular(AppRadius.pill),
              border: Border.all(color: AppColors.ink, width: 2),
            ),
            child: Text(
              game.teamNames[team],
              style: AppText.sans(
                15,
                weight: FontWeight.w800,
                color: AppColors.ink,
              ),
            ),
          ),
        ),
        const SizedBox(height: 18),
        Directionality(
          textDirection: TextDirection.ltr,
          child: Row(
            children: [
              _Step(label: '−100', onTap: () => set(value - 100)),
              const SizedBox(width: 10),
              Expanded(
                child: TextField(
                  key: const ValueKey('score-field'),
                  controller: field,
                  keyboardType: TextInputType.number,
                  textAlign: TextAlign.center,
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(6),
                  ],
                  onChanged: (t) => value = int.tryParse(t) ?? 0,
                  style: AppText.num(34, color: AppColors.ink),
                  decoration: InputDecoration(
                    filled: true,
                    fillColor: AppColors.brandCream,
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(16),
                      borderSide: const BorderSide(
                        color: AppColors.ink,
                        width: 3,
                      ),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(16),
                      borderSide: const BorderSide(
                        color: AppColors.cyan,
                        width: 3,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              _Step(label: '+100', onTap: () => set(value + 100)),
            ],
          ),
        ),
        const SizedBox(height: 18),
        GoldButton(
          label: lang.t('احفظ', 'E7faz'),
          icon: LucideIcons600.check,
          onTap: () => Navigator.of(context).pop(value),
        ),
      ],
    );
  }
}

class _Step extends StatelessWidget {
  const _Step({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => GameButton(
    width: 72,
    height: 56,
    radius: 16,
    depth: 4,
    color: Colors.white,
    semanticLabel: label,
    onTap: onTap,
    child: Text(label, style: AppText.num(16, color: AppColors.ink)),
  );
}

/// The board's panel: cream, in a thick cyan frame, as the design draws
/// the stage the categories stand on.
class BoardPanel extends StatelessWidget {
  const BoardPanel({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => Container(
    decoration: BoxDecoration(
      color: AppColors.brandCream,
      borderRadius: BorderRadius.circular(24),
      border: Border.all(color: AppColors.cyan, width: 6),
    ),
    padding: const EdgeInsets.fromLTRB(10, 10, 10, 6),
    child: DefaultTextStyle.merge(
      style: const TextStyle(color: AppColors.ink),
      child: child,
    ),
  );
}

/// The six categories side by side, each a poster with how many questions
/// are left and a dot per question below it: green, yellow and red for 200,
/// 400 and 600, hollow once played. With no [onOpen] (a player's phone)
/// the board is only shown.
class BoardGrid extends StatelessWidget {
  const BoardGrid({
    super.key,
    required this.game,
    this.onOpen,
    this.picked,
    this.onPick,
    this.pickLabel,
    this.onPickGo,
  });

  final Game game;

  /// Opens one question.
  final ValueChanged<String>? onOpen;

  /// The category picked on the board, its "pick this" button and what it
  /// does (its cheapest open question).
  final String? picked;
  final ValueChanged<String?>? onPick;
  final String? pickLabel;
  final VoidCallback? onPickGo;

  /// A poster is never taller than this times its width (a tablet would
  /// stretch it into a strip); the row is then centred.
  static const posterShape = 1.6;

  /// Under each poster: the 6 gap and the 30-tall row of dots.
  static const _dots = 36.0;

  @override
  Widget build(BuildContext context) =>
      LayoutBuilder(builder: (context, box) => _row(box));

  Widget _row(BoxConstraints box) {
    final n = game.categoryIds.length;
    final width = (box.maxWidth - 10 * (n - 1)) / n;
    final tallest = width * posterShape + _dots;
    final row = Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (i, id) in game.categoryIds.indexed) ...[
          if (i > 0) const SizedBox(width: 10),
          Expanded(
            // The packs rise onto the board one after another.
            child: Rise(
              delay: Rise.step(i, ms: 70),
              child: _CategoryColumn(
                categoryId: id,
                game: game,
                onOpen: onOpen,
                picked: picked == id,
                onPick: onPick,
                pickLabel: picked == id ? pickLabel : null,
                onPickGo: picked == id ? onPickGo : null,
              ),
            ),
          ),
        ],
      ],
    );
    if (n == 0 || box.maxHeight <= tallest) return row;
    return Center(
      child: SizedBox(height: tallest, child: row),
    );
  }
}

/// A category on the board: its poster (lit when picked, stamped when
/// done) over a row of dots, one per question.
class _CategoryColumn extends StatelessWidget {
  const _CategoryColumn({
    required this.categoryId,
    required this.game,
    required this.onOpen,
    required this.picked,
    required this.onPick,
    required this.pickLabel,
    required this.onPickGo,
  });

  final String categoryId;
  final Game game;
  final ValueChanged<String>? onOpen;
  final bool picked;
  final ValueChanged<String?>? onPick;
  final String? pickLabel;
  final VoidCallback? onPickGo;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final slot = game.categoryIds.indexOf(categoryId);
    final ids = [for (var r = 0; r < tilePoints.length; r++) '$categoryId-$r'];
    final left = ids.where((id) => !game.results.containsKey(id)).length;
    final done = left == 0;
    final name = game.nameOf(categoryId);
    final go = pickLabel;

    final poster = Container(
      decoration: BoxDecoration(
        color: AppColors.paper,
        border: Border.all(color: AppColors.ink, width: 4),
        boxShadow: [
          if (picked)
            const BoxShadow(color: AppColors.cyan, spreadRadius: 5)
          else
            inkDrop(4),
        ],
      ),
      child: Stack(
        fit: StackFit.expand,
        children: [
          Opacity(
            opacity: done ? 0.5 : 1,
            child: ColorFiltered(
              colorFilter: done
                  ? const ColorFilter.matrix([
                      0.2126, 0.7152, 0.0722, 0, 0, //
                      0.2126, 0.7152, 0.0722, 0, 0, //
                      0.2126, 0.7152, 0.0722, 0, 0, //
                      0, 0, 0, 1, 0, //
                    ])
                  : const ColorFilter.mode(Colors.transparent, BlendMode.dst),
              child: CategoryCover(
                image: coverOf(context.catalog.byId(categoryId)),
                name: name,
                tone: slot,
                nameOnTop: true,
                // The count at the foot: its line, border and padding, its
                // 6 off the bottom, and a gap.
                footInset:
                    MediaQuery.textScalerOf(context).scale(AppText.caption) *
                        1.2 +
                    6 +
                    6 +
                    4,
              ),
            ),
          ),
          // At the foot: the title sits on the poster's top strip.
          Positioned(
            bottom: 6,
            left: 0,
            right: 0,
            child: Center(
              child: _Left(
                text: lang.t(
                  'فاضل ${lang.toAr(left)}/${lang.toAr(ids.length)}',
                  'Fadel $left/${ids.length}',
                ),
                done: done,
              ),
            ),
          ),
          if (done)
            Center(
              child: Transform.rotate(
                angle: -14 * 3.14159 / 180,
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 2,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.unclaimed,
                    border: Border.all(color: AppColors.ink, width: 3),
                  ),
                  child: Text(
                    lang.t('خلصت', 'Khelset'),
                    style: AppText.display(20, color: AppColors.ink),
                  ),
                ),
              ),
            ),
        ],
      ),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          // The close and "pick this" buttons sit beside the poster's own
          // button, not in it, so each is its own stop for screen readers.
          child: Stack(
            fit: StackFit.expand,
            children: [
              Pressable(
                semanticLabel: done
                    ? lang.t('$name، خلصت', '$name, khelset')
                    : lang.t(
                        '$name، باقي ${questionCount(lang, left)}',
                        '$name, ba2y ${questionCount(lang, left)}',
                      ),
                selected: picked,
                scale: 0.97,
                onTap: done || onPick == null
                    ? null
                    : () => onPick!(picked ? null : categoryId),
                child: poster,
              ),
              if (picked && onPick != null)
                // Just above halfway down the edge, between the name at the
                // top and "pick this" at the foot.
                Align(
                  alignment: const AlignmentDirectional(1, -0.2),
                  child: Pressable(
                    key: const ValueKey('unpick'),
                    semanticLabel: lang.t('رجوع للوحة', 'Rogoo3 lel lo7a'),
                    onTap: () => onPick!(null),
                    // A 48px target around the 30px mark.
                    child: Container(
                      width: 48,
                      height: 48,
                      alignment: AlignmentDirectional.bottomEnd,
                      padding: const EdgeInsetsDirectional.only(
                        end: 8,
                        bottom: 2,
                      ),
                      child: Container(
                        width: 30,
                        height: 30,
                        decoration: BoxDecoration(
                          color: AppColors.ink,
                          shape: BoxShape.circle,
                          border: Border.all(
                            color: AppColors.brandCream,
                            width: 2,
                          ),
                        ),
                        child: const Icon(
                          LucideIcons.x,
                          size: 16,
                          color: AppColors.brandCream,
                        ),
                      ),
                    ),
                  ),
                ),
              if (go != null)
                PositionedDirectional(
                  // The 36px face stays 8 above the card's foot; its tap
                  // area is 48 tall.
                  bottom: 2,
                  start: 6,
                  end: 6,
                  child: GameButton(
                    key: ValueKey('pick-$categoryId'),
                    height: 36,
                    tapHeight: 48,
                    radius: 999,
                    depth: 3,
                    color: AppColors.sun,
                    semanticLabel: go,
                    onTap: onPickGo,
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        go,
                        style: AppText.sans(
                          14,
                          weight: FontWeight.w800,
                          color: AppColors.ink,
                          height: 1,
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
            for (final (r, id) in ids.indexed)
              Expanded(
                child: _Dot(
                  id: id,
                  number: r + 1,
                  game: game,
                  // Only the picked category's dots open questions; a dot
                  // elsewhere picks its category first.
                  active: picked,
                  onOpen: onOpen,
                  onPick: done || onPick == null
                      ? null
                      : () => onPick!(categoryId),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

/// "Questions left" on a poster's corner.
class _Left extends StatelessWidget {
  const _Left({required this.text, required this.done});

  final String text;
  final bool done;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1),
    decoration: BoxDecoration(
      color: done ? AppColors.unclaimed : AppColors.brandCream,
      borderRadius: BorderRadius.circular(999),
      border: Border.all(color: AppColors.ink, width: 2),
    ),
    // One line on the narrowest posters too.
    child: FittedBox(
      fit: BoxFit.scaleDown,
      child: Text(
        text,
        style: AppText.sans(
          AppText.caption,
          weight: FontWeight.w800,
          color: AppColors.ink,
          height: 1.2,
        ),
      ),
    ),
  );
}

/// One question as a dot under its poster: green, yellow or red for 200,
/// 400 or 600; a ring while it's open; hollow once played (in the
/// winning team's colour). On the host's phone it opens the question.
class _Dot extends StatelessWidget {
  const _Dot({
    required this.id,
    required this.number,
    required this.game,
    required this.active,
    required this.onOpen,
    required this.onPick,
  });

  final String id;
  final int number;
  final Game game;

  /// Its category is picked: the dot opens its question.
  final bool active;
  final ValueChanged<String>? onOpen;

  /// Picks its category (a dot of a category not picked yet).
  final VoidCallback? onPick;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final q = context.game.question(id);
    final result = game.results[id];
    final started = game.opened.contains(id);
    final tier = q.points <= 200
        ? AppColors.green
        : q.points <= 400
        ? AppColors.sun
        : AppColors.press;
    final team = result?.team;
    final label = result == null
        ? lang.t(
            'سؤال ${lang.toAr(number)}، ${lang.toAr(q.points)} نقطة${started ? '، مفتوح' : ''}',
            'So2al $number, ${q.points} no2ta${started ? ', maftoo7' : ''}',
          )
        : team == null
        ? lang.t(
            'سؤال ${lang.toAr(number)}، محدش كسبه',
            'So2al $number, ma7adsh kasabo',
          )
        : lang.t(
            'سؤال ${lang.toAr(number)}، كسبه ${game.teamNames[team]}',
            'So2al $number, kasabo ${game.teamNames[team]}',
          );
    final dot = LayoutBuilder(
      builder: (context, box) {
        final size = (box.maxWidth - 4).clamp(10.0, 20.0);
        return Center(
          child: Container(
            width: size,
            height: size,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: result == null ? tier : Colors.transparent,
              border: Border.all(
                color: result == null
                    ? AppColors.ink
                    : team == null
                    ? AppColors.unclaimed
                    : teamColors[team],
                width: started || result != null ? 3 : 2,
              ),
            ),
          ),
        );
      },
    );
    final box = SizedBox(height: 30, child: dot);
    // Until its category is picked a dot is shown, not read out: the
    // poster is the way in, and every category has a "question 5".
    if (!active || onOpen == null) {
      // A finger's shortcut to the poster, not a control of its own: out
      // of the semantics tree entirely, tap included.
      return ExcludeSemantics(
        child: GestureDetector(
          key: ValueKey('question-$id'),
          behavior: HitTestBehavior.opaque,
          onTap: onPick,
          child: box,
        ),
      );
    }
    return Pressable(
      key: ValueKey('question-$id'),
      semanticLabel: label,
      onTap: result != null ? null : () => onOpen!(id),
      child: box,
    );
  }
}

/// No game to show: still loading it, or the room is gone (closed or
/// expired on the server).
class _Gone extends StatelessWidget {
  const _Gone({required this.loading});

  final bool loading;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (loading) ...[
            const SizedBox(
              width: 30,
              height: 30,
              child: CircularProgressIndicator(
                strokeWidth: 3,
                color: AppColors.gold,
              ),
            ),
            const SizedBox(height: 14),
            Text(
              lang.t('بنفتح اللعبة…', 'Benfta7 el le3ba…'),
              style: AppText.display(22),
            ),
            const HomeAfterWait(),
          ] else ...[
            Text(
              lang.t('اللعبة دي خلصت', 'El le3ba di khelset'),
              style: AppText.display(26),
            ),
            const SizedBox(height: 6),
            Text(
              lang.t(
                'الغرفة اتقفلت أو انتهت على السيرفر.',
                'El oda et2afalet aw entahet 3al server.',
              ),
              style: AppText.sans(
                15,
                color: AppColors.ivory.withValues(alpha: 0.75),
              ),
            ),
            const SizedBox(height: 18),
            SizedBox(
              width: 220,
              child: GoldButton(
                label: lang.t('الرئيسية', 'El re2eseya'),
                icon: LucideIcons600.house,
                onTap: () => Navigator.of(context).popUntil((r) => r.isFirst),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// The room is being run from another device (the website, another phone).
class _ControlLost extends StatelessWidget {
  const _ControlLost();

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final game = context.game;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              lang.t('جهاز تاني خد التحكم', 'Gehaz tany khad el ta7akkom'),
              style: AppText.display(26),
            ),
            const SizedBox(height: 6),
            Text(
              lang.t(
                'اللعبة بتتدار من جهاز تاني دلوقتي. تقدر تاخدها هنا تاني.',
                'El le3ba betetdar men gehaz tany delwa2ty. Te2dar takhodha hena tany.',
              ),
              textAlign: TextAlign.center,
              style: AppText.sans(
                15,
                color: AppColors.ivory.withValues(alpha: 0.75),
              ),
            ),
            const SizedBox(height: 18),
            SizedBox(
              width: 260,
              child: GoldButton(
                label: lang.t('كمّل من هنا', 'Kammel men hena'),
                icon: LucideIcons600.smartphone,
                onTap: game.busy ? null : game.takeControl,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
