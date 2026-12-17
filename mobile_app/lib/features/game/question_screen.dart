import 'dart:async';
import 'dart:math' as math;

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/api/game_wire.dart' show MediaRef;
import '../../core/audio/sound.dart';
import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/game_button.dart';
import '../../core/ui/play_button.dart';
import '../../core/ui/pressable.dart';
import '../../core/ui/backdrops.dart';
import '../../core/ui/scan_code.dart';
import '../../core/ui/surfaces.dart';
import '../../core/ui/whole_name.dart';
import 'board_screen.dart' show BoardScreen, TeamScore;
import 'game_controller.dart';
import 'model/question.dart';
import 'ui/fit_text.dart';
import 'ui/game_ui.dart';
import 'ui/photo_viewer.dart';
import '../../core/ui/motion.dart';

part 'question_bars.dart';
part 'question_leave_dialog.dart';
part 'question_media.dart';

/// Arabic "for [team]": ل + ال joins as لل (للفراعنة), otherwise لـ.
String _forTeam(String name) =>
    name.startsWith('ال') ? 'لل${name.substring(2)}' : 'لـ$name';

/// Opens question [id] and waits until the host leaves it. Leaving without
/// a decision keeps its time, stage and reveal for later (Q54).
Future<void> playQuestion(BuildContext context, String id) =>
    playQuestionOn(Navigator.of(context), context.game, id);

/// [playQuestion] without a context.
Future<void> playQuestionOn(
  NavigatorState navigator,
  GameController game,
  String id,
) async {
  game.open(id);
  await navigator.push(
    PageRouteBuilder<void>(
      transitionDuration: const Duration(milliseconds: 260),
      reverseTransitionDuration: const Duration(milliseconds: 200),
      pageBuilder: (_, _, _) => QuestionScreen(questionId: id),
      transitionsBuilder: (context, animation, _, child) =>
          MediaQuery.disableAnimationsOf(context)
          ? child
          : FadeTransition(
              opacity: animation,
              child: ScaleTransition(
                scale: Tween(begin: 0.96, end: 1.0).animate(
                  CurvedAnimation(
                    parent: animation,
                    curve: Curves.easeOutCubic,
                  ),
                ),
                child: child,
              ),
            ),
    ),
  );
  if (game.game?.activeId == id) game.leave();
}

/// One question, laid out like the user-journey templates:
/// 6A normal question with a timer, 6B acting (QR), 6C points question
/// (a picture that gets clearer), then 7A answer and award.
class QuestionScreen extends StatefulWidget {
  const QuestionScreen({super.key, required this.questionId});

  final String questionId;

  @override
  State<QuestionScreen> createState() => _QuestionScreenState();
}

class _QuestionScreenState extends State<QuestionScreen> {
  Timer? _tick;
  int _lastSecond = -1;

  /// The clock's second: only the timer ring listens, so the question
  /// isn't redrawn once a second.
  final _second = ValueNotifier<int>(-1);
  TimerStatus? _lastStatus;

  /// After the reveal, the host can look at the question again (7A).
  bool _showQuestion = false;

  @override
  void initState() {
    super.initState();
    // The room hears a question open (not one coming back answered).
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final game = context.game;
      if (!game.progressOf(widget.questionId).revealed) {
        context.sound.play(Sfx.open);
      }
    });
    // Repaint the countdown; the controller holds the real deadline.
    _tick = Timer.periodic(const Duration(milliseconds: 200), (_) {
      if (!mounted) return;
      final game = context.game;
      final p = game.progressOf(widget.questionId);
      final secs = (game.remainingMs(p) / 1000).ceil();
      final status = game.timerStatus(p);
      if (secs == _lastSecond && status == _lastStatus) return;
      final sound = context.sound;
      if (status == TimerStatus.running && secs != _lastSecond) {
        // The last ten seconds tick out loud.
        if (secs == 10) HapticFeedback.heavyImpact();
        final tick = SoundController.forSecond(secs);
        if (tick != null) sound.play(tick);
      }
      // The clock ran out just now (not: a question reopened after its
      // time was already up).
      if (status == TimerStatus.elapsed && _lastStatus == TimerStatus.running) {
        HapticFeedback.heavyImpact();
        sound.play(Sfx.timeUp);
      }
      _lastSecond = secs;
      _second.value = secs;
      // A new state (running, paused, up) changes more than the ring.
      if (status != _lastStatus) setState(() => _lastStatus = status);
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    _second.dispose();
    super.dispose();
  }

  /// Back (button or gesture): the question can't be left open, so the
  /// host decides who took the points — or keeps playing.
  Future<void> _leave() async {
    final game = context.game;
    final id = widget.questionId;
    // The clock waits while the host decides, and goes on if they play on.
    TimerStatus status() => game.timerStatus(game.progressOf(id));
    final paused =
        status() == TimerStatus.running && game.can(id, 'pause_timer');
    // One command at a time: what the host picks waits for the pause.
    final pausing = paused ? game.toggleTimer(id) : Future<void>.value();
    final choice = await showDialog<int>(
      context: context,
      barrierColor: Colors.black.withValues(alpha: 0.6),
      builder: (_) => _LeaveDialog(
        questionId: id,
        teamNames: game.game!.teamNames,
        points: game.availablePoints(id),
        onReveal: () async {
          context.sound.play(Sfx.reveal);
          await pausing;
          game.reveal(id);
        },
      ),
    );
    await pausing;
    if (!mounted) return;
    if (choice == null) {
      if (paused && status() == TimerStatus.paused) game.toggleTimer(id);
      return;
    }
    _award(choice == _LeaveDialog.nobody ? null : choice);
  }

  void _award(int? team) {
    final game = context.game;
    final lang = context.lang;
    final points = game.availablePoints(widget.questionId);
    HapticFeedback.mediumImpact();
    context.sound.play(team == null ? Sfx.nobody : Sfx.correct);
    game.award(widget.questionId, team);
    final names = game.game!.teamNames;
    final message = team == null
        ? lang.t('محدش كسب السؤال ده', 'Ma7adsh kesb el so2al da')
        : lang.t(
            '${lang.toAr(points)} نقطة محسومة ${_forTeam(names[team])}',
            '$points no2ta ma7sooma le ${names[team]}',
          );
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    final ink = team == null
        ? AppColors.ivory
        : AppColors.inkOn(teamColors[team]);
    // Over the board's progress box, between the scores: clear of the turn,
    // the questions, the scores and their "+points" tag.
    // Measured against the app's own overlay, the space the snack bar is
    // laid out in (on a tablet the app is scaled, so screen pixels differ).
    final root = Overlay.of(context).context.findRenderObject();
    final width = root is RenderBox
        ? root.size.width
        : MediaQuery.sizeOf(context).width;
    const box = BoardScreen.progressSize;
    // The snack bar keeps clear of the notch by itself.
    final side =
        (width - MediaQuery.paddingOf(context).horizontal - box.width) / 2;
    navigator.pop();
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          margin: EdgeInsets.fromLTRB(side, 0, side, BoardScreen.footGap),
          persist: false,
          duration: const Duration(seconds: 2),
          backgroundColor: team == null ? AppColors.ui : teamColors[team],
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: const BorderSide(color: AppColors.ink, width: 3),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          // Wraps in the box's width, then shrinks to its height.
          content: SizedBox(
            height: box.height - 8,
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: ConstrainedBox(
                constraints: BoxConstraints(maxWidth: box.width - 20),
                child: Text(
                  message,
                  textAlign: TextAlign.center,
                  style: AppText.sans(
                    15,
                    weight: FontWeight.w700,
                    color: ink,
                    height: 1.3,
                  ),
                ),
              ),
            ),
          ),
        ),
      );
  }

  /// The host's pick in the award bar: a team, [_nobody], or none yet.
  int? _choice;
  static const _nobody = -1;

  @override
  Widget build(BuildContext context) {
    final controller = context.game;
    final game = controller.game;
    if (game == null || game.results.containsKey(widget.questionId)) {
      return const GameScaffold(backdrop: Backdrop.question, child: SizedBox());
    }
    final lang = context.lang;
    final id = widget.questionId;
    // Opening on the server, or it couldn't be opened.
    if (controller.viewOf(id) == null) {
      return GameScaffold(
        backdrop: Backdrop.question,
        child: _Opening(
          busy: controller.busy,
          why: controller.openProblem?.message(lang),
          onRetry: () => controller.open(id),
        ),
      );
    }
    final q = controller.question(id);
    final p = controller.progressOf(id);
    final categoryName = game.nameOf(q.categoryId);
    final points = controller.availablePoints(id);
    final host = !controller.isGuest;

    // The clock waits on the memory picture and the acting rules, and
    // stops with the reveal.
    final timerOff =
        p.revealed ||
        (q.kind == QuestionKind.memory && !p.memoryAsked) ||
        (q.kind == QuestionKind.acting && !controller.actorReady(id));
    final timer = ListenableBuilder(
      listenable: _second,
      builder: (context, _) => _TimerRing(questionId: id, disabled: timerOff),
    );

    final Widget content = p.revealed && !_showQuestion
        ? _AnswerView(
            question: q,
            onBackToQuestion: () => setState(() => _showQuestion = true),
          )
        : _QuestionView(
            question: q,
            progress: p,
            questionId: id,
            timer: timer,
            onBackToAnswer: p.revealed
                ? () => setState(() => _showQuestion = false)
                : null,
          );

    final choice = _choice;
    final page = GameScaffold(
      backdrop: Backdrop.question,
      wide: true,
      child: _Stage(
        // The host says who took it once the answer is out; a player's
        // phone keeps the scores up.
        open: !host || p.revealed,
        barHeight: host ? _AwardBar.height : _ScoreBar.height,
        card: _HeaderData(
          category: categoryName,
          points: q.kind == QuestionKind.staged
              ? null
              : lang.t('${lang.toAr(points)} نقطة', '$points no2ta'),
          onBack: host ? _leave : null,
          child: content,
        ),
        bar: (entrance, clear) => host
            ? _AwardBar(
                key: const ValueKey('award-bar'),
                game: game,
                points: points,
                choice: choice,
                entrance: entrance,
                clear: clear,
                onChoose: (c) => setState(() => _choice = c),
                onConfirm: choice == null
                    ? null
                    : () => _award(choice == _nobody ? null : choice),
              )
            : Padding(
                padding: clear,
                child: _ScoreBar(game: game),
              ),
      ),
    );
    // A player's room screen handles back itself.
    if (!host) return page;
    // Back (button or gesture) asks who took the points first.
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _leave();
      },
      child: page,
    );
  }
}

/// Width / height of a question's picture, so its frame can hug it.
double _photoAspect(Question q) => switch (q.kind) {
  QuestionKind.staged => 1,
  QuestionKind.standard => 4 / 5,
  _ => 4 / 3,
};

/// A picture beside its controls. With room (landscape) the picture takes
/// the card's full height and [top] / [bottom] stack next to it; otherwise
/// everything stacks.
class _MediaLayout extends StatelessWidget {
  const _MediaLayout({
    required this.aspect,
    required this.media,
    required this.top,
    required this.bottom,
    this.headerEnd,
  });

  /// Width / height of the picture.
  final double aspect;
  final Widget media;

  /// The question or the answer; takes the space that's left.
  final Widget top;

  /// Buttons; as tall as they need. Null where there's no room for them.
  final Widget? bottom;

  /// See [_Header.end].
  final Widget? headerEnd;

  /// What the timer and its button, or the three picture steps, need.
  static const _words = 330.0;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, box) {
        if (box.maxWidth > box.maxHeight * 1.3) {
          // The picture is as big as it can be while the words and buttons
          // beside it keep their width; it never gets smaller than 36%.
          final words = MediaQuery.textScalerOf(context).scale(_words);
          final width = math.min(
            math.min(box.maxWidth * 0.48, box.maxHeight * aspect),
            math.max(box.maxWidth * 0.36, box.maxWidth - 14 - words),
          );
          return Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _Header(end: headerEnd),
                    const SizedBox(height: 12),
                    Expanded(child: top),
                    if (bottom case final bottom?) ...[
                      const SizedBox(height: 12),
                      bottom,
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 14),
              SizedBox(width: width, child: media),
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _Header(end: headerEnd),
            const SizedBox(height: 12),
            Expanded(flex: 2, child: top),
            const SizedBox(height: 8),
            Expanded(flex: 3, child: media),
            if (bottom case final bottom?) ...[
              const SizedBox(height: 12),
              bottom,
            ],
          ],
        );
      },
    );
  }
}

/// The question's white card over the whole screen, and the bar that comes
/// in under it: when [open] turns true the card's lower edge lifts and the
/// bar rises into the room it leaves. Only the card's paper moves; what is
/// on it is laid out once, at its final size, so no text jumps on the way.
class _Stage extends StatelessWidget {
  const _Stage({
    required this.open,
    required this.barHeight,
    required this.card,
    required this.bar,
  });

  final bool open;
  final double barHeight;
  final Widget card;

  /// The bar, at a point of its entrance (0 to 1), with the space its
  /// content leaves for the camera cutout.
  final Widget Function(double entrance, EdgeInsets clear) bar;

  /// The scene left showing around the card, and between it and the bar.
  static const _edge = 8.0;
  static const _foot = 10.0;
  static const _gap = 10.0;

  /// From [entrance]'s start: the bar is in place by here, and its team
  /// buttons land after.
  static const _lift = Interval(0, 0.72, curve: Rise.curve);

  @override
  Widget build(BuildContext context) {
    // The paper runs under the camera cutout; what's on it doesn't.
    final cutout = MediaQuery.paddingOf(context);
    final inner = EdgeInsets.only(
      left: math.max(0, cutout.left - _edge - 8),
      right: math.max(0, cutout.right - _edge - 8),
    );
    final room = barHeight + _gap;
    return TweenAnimationBuilder<double>(
      // Starts where it is: a question reopened after its answer has its
      // bar from the first frame.
      tween: Tween(end: open ? 1 : 0),
      duration: motionFor(context, const Duration(milliseconds: 620)),
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          _edge + 5 + 16 + inner.left,
          _edge + 5 + 12,
          _edge + 5 + 16 + inner.right,
          _foot + 5 + 14 + (open ? room : 0),
        ),
        child: DefaultTextStyle.merge(
          style: const TextStyle(color: AppColors.ink),
          child: IconTheme.merge(
            data: const IconThemeData(color: AppColors.ink),
            child: card,
          ),
        ),
      ),
      builder: (context, t, content) {
        final lift = _lift.transform(t);
        return Stack(
          fit: StackFit.expand,
          children: [
            Positioned(
              left: _edge,
              right: _edge,
              top: _edge,
              bottom: _foot + room * lift,
              child: DecoratedBox(
                key: const ValueKey('question-card'),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(color: AppColors.ink, width: 5),
                  boxShadow: [inkDrop(5)],
                ),
              ),
            ),
            content!,
            if (open)
              Positioned(
                left: _edge,
                right: _edge,
                bottom: _foot,
                height: barHeight,
                child: Transform.translate(
                  offset: Offset(0, (room + _foot) * (1 - lift)),
                  child: bar(t, inner),
                ),
              ),
          ],
        );
      },
    );
  }
}

/// What the card's header shows, for [_Header] wherever the layout puts
/// it.
class _HeaderData extends InheritedWidget {
  const _HeaderData({
    required this.category,
    required this.points,
    required this.onBack,
    required super.child,
  });

  final String category;

  /// Null where the stage boxes already show the points.
  final String? points;
  final VoidCallback? onBack;

  @override
  bool updateShouldNotify(_HeaderData old) =>
      old.category != category || old.points != points || old.onBack != onBack;
}

/// The card's header: back, the category's yellow tag and what the
/// question is worth. No language button mid-game, as on the board. Beside a picture it tops the question's
/// side only, so the picture can take the card's full height.
class _Header extends StatelessWidget {
  const _Header({this.end});

  /// A round button at the header's far end, on a short card. It takes the
  /// points' place there: the bar below already shows them.
  final Widget? end;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final data = context.dependOnInheritedWidgetOfExactType<_HeaderData>()!;
    final back = data.onBack;
    final category = data.category;
    final points = end == null ? data.points : null;
    final row = Row(
      children: [
        if (back != null) ...[
          RoundIconButton(
            icon: lang.ar ? LucideIcons.arrowRight : LucideIcons.arrowLeft,
            label: lang.t('رجوع', 'Rogoo3'),
            onTap: back,
          ),
          const SizedBox(width: 8),
        ],
        Flexible(
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            decoration: BoxDecoration(
              color: AppColors.sun,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.ink, width: 3),
              boxShadow: [inkDrop(4)],
            ),
            // As wide as the name, as tall as the header. A long name
            // shrinks to its line; it's never cut.
            child: Align(
              widthFactor: 1,
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  category,
                  maxLines: 1,
                  style: AppText.display(20, height: 1.1, color: AppColors.ink),
                ),
              ),
            ),
          ),
        ),
        if (points != null) ...[
          const SizedBox(width: 8),
          Container(
            height: 36,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: AppColors.ink, width: 3),
            ),
            child: Text(
              points,
              maxLines: 1,
              style: AppText.sans(
                16,
                weight: FontWeight.w800,
                color: AppColors.ink,
                height: 1.1,
              ),
            ),
          ),
        ],
      ],
    );
    return SizedBox(
      // Room for the buttons' 48px tap areas.
      height: 48,
      child: end == null
          ? row
          : Row(
              children: [
                Expanded(child: row),
                const SizedBox(width: 8),
                end!,
              ],
            ),
    );
  }
}

// ---- Question (6A / 6B / 6C) -----------------------------------------------

class _QuestionView extends StatelessWidget {
  const _QuestionView({
    required this.question,
    required this.progress,
    required this.questionId,
    required this.timer,
    this.onBackToAnswer,
  });

  final Question question;
  final QuestionProgress progress;
  final String questionId;

  /// Set when the answer is already revealed (7A "back to the question").
  final VoidCallback? onBackToAnswer;

  /// The answering clock.
  final Widget timer;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final game = context.game;
    final q = question;
    final p = progress;
    final memoryWaiting = q.kind == QuestionKind.memory && !p.memoryAsked;
    // 6B: before Ready the screen shows the rules; the timer waits.
    final actingRules =
        q.kind == QuestionKind.acting &&
        !game.actorReady(questionId) &&
        !p.revealed;
    final canClarify = game.can(questionId, 'advance_hint');

    // With no picture the question has the whole card, so it can be bigger.
    final textOnly = q.kind == QuestionKind.standard && q.image == null;
    final words = memoryWaiting && q.prompt.isEmpty
        ? lang.t(
            'ركّزوا في الصورة… السؤال جاي بعد ما تختفي',
            'Rakkezo fel soora… el so2al gay ba3d ma tekhtefy',
          )
        : q.prompt;
    final prompt = FitText(
      words,
      textDirection: scriptDirection(words),
      max: textOnly ? 58 : 38,
      min: 16,
      // Acting centres it under its icon.
      textAlign: q.kind == QuestionKind.acting
          ? TextAlign.center
          : TextAlign.start,
      style: (size) => AppText.display(
        size,
        height: 1.35,
        // An instruction, not a disabled line: full ink.
        color: context.textColor,
      ),
    );

    // The picture, when the question has one.
    final Widget? media = switch (q.kind) {
      QuestionKind.acting =>
        actingRules
            ? ScanCode(
                data: q.cardUrl,
                codeKey: const ValueKey('card-qr'),
                semanticLabel: lang.t(
                  'كود الممثل: امسحه من موبايله',
                  'Code el momasel: emsa7o men mobailo',
                ),
              )
            : null,
      QuestionKind.audio => _ClipCard(clip: q.audio, hint: q.hint),
      QuestionKind.memory => _MemoryMedia(
        question: q,
        progress: p,
        questionId: questionId,
      ),
      QuestionKind.staged when q.clue != null => _WithClue(question: q),
      _ when q.image != null => _Photo(question: q, image: q.image!),
      _ => null,
    };

    final Widget primary;
    if (onBackToAnswer != null) {
      primary = _MainButton(
        icon: LucideIcons600.eye,
        label: lang.t('رجوع للإجابة', 'Rogoo3 lel egaba'),
        onTap: onBackToAnswer!,
      );
    } else if (actingRules) {
      primary = _MainButton(
        icon: LucideIcons600.play,
        label: lang.t('جاهز', 'Gahez'),
        onTap: () => game.startActing(questionId),
      );
    } else if (memoryWaiting) {
      // Nothing to reveal yet: say when the answer comes, rather than show
      // a faded button with no reason.
      primary = _Hint(
        icon: LucideIcons600.eyeOff,
        label: lang.t(
          'الإجابة بتظهر بعد السؤال',
          'El egaba btezhar ba3d el so2al',
        ),
      );
    } else {
      primary = _MainButton(
        icon: LucideIcons600.eye,
        label: lang.t('إظهار الإجابة', 'Ezhar el egaba'),
        onTap: game.can(questionId, 'reveal_answer')
            ? () {
                context.sound.play(Sfx.reveal);
                game.reveal(questionId);
              }
            : null,
      );
    }

    // The button says what a clearer picture costs. At the last picture a
    // note keeps its place, so nothing on the screen moves between stages.
    final staged = q.kind == QuestionKind.staged && !p.revealed;
    final Widget? clarify = canClarify
        ? GoldButton(
            height: 50,
            icon: LucideIcons600.zoomIn,
            label: switch (q.pointStages.elementAtOrNull(p.stage + 1)) {
              final next? => lang.t(
                'وضّح بـ ${lang.toAr(next)} نقطة',
                'Wada7 b $next no2ta',
              ),
              null => lang.t('وضّح الصورة', 'Wada7 el soora'),
            },
            onTap: () => game.advanceStage(questionId),
          )
        : staged
        ? _Hint(
            icon: LucideIcons.check,
            label: lang.t('دي آخر صورة', 'Di akher soora'),
          )
        : null;

    // Back at the start, the main buttons at the end. Beside a picture
    // the row is narrow, so "clarify" (its cost and all) takes a row of
    // its own there.
    final actions = LayoutBuilder(
      builder: (context, box) {
        final own = clarify != null && box.maxWidth < 640 ? clarify : null;
        final inline = own == null ? clarify : null;
        final row = Row(
          children: [
            timer,
            const SizedBox(width: 12),
            Expanded(
              child: Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  if (inline != null) ...[
                    Flexible(
                      flex: 5,
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 200),
                        child: inline,
                      ),
                    ),
                    const SizedBox(width: 12),
                  ],
                  Flexible(
                    flex: 6,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(
                        maxWidth: own == null ? 240 : double.infinity,
                      ),
                      child: primary,
                    ),
                  ),
                ],
              ),
            ),
          ],
        );
        if (own == null) return row;
        return Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [own, const SizedBox(height: 10), row],
        );
      },
    );

    final bottom = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (q.kind == QuestionKind.staged) ...[
          _StageLadder(stages: q.pointStages, stage: p.stage),
          const SizedBox(height: 12),
        ],
        // A player watches; the host's phone runs the question.
        if (game.isGuest)
          Row(
            children: [
              timer,
              const SizedBox(width: 12),
              Expanded(
                child: _Hint(
                  icon: LucideIcons600.tv,
                  label: lang.t(
                    'المضيف بيدير السؤال من موبايله',
                    'El host beyedeer el so2al men mobailo',
                  ),
                ),
              ),
            ],
          )
        else
          actions,
      ],
    );

    if (media == null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const _Header(),
          const SizedBox(height: 12),
          Expanded(
            child: q.kind != QuestionKind.acting
                ? Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: prompt,
                  )
                : _ActingLive(prompt: prompt),
          ),
          const SizedBox(height: 12),
          bottom,
        ],
      );
    }
    Widget layout(double aspect) => _MediaLayout(
      aspect: aspect,
      media: media is _Photo
          ? _Photo(question: q, image: q.image!, aspect: aspect)
          : media,
      top: actingRules
          ? const _ActingRules()
          : Align(alignment: AlignmentDirectional.centerStart, child: prompt),
      bottom: bottom,
    );
    final fallback = actingRules ? 1.0 : _photoAspect(q);
    // A single picture gets a frame of its own shape: no dark bars, and the
    // room it doesn't need goes to the question.
    final provider = media is _Photo ? game.image(q.image!) : null;
    if (provider == null) return layout(fallback);
    return _ImageAspect(image: provider, fallback: fallback, builder: layout);
  }
}

/// Builds with the [image]'s width / height once it's known, [fallback]
/// until then. Kept between pictures, so a new stage doesn't jump.
class _ImageAspect extends StatefulWidget {
  const _ImageAspect({
    required this.image,
    required this.fallback,
    required this.builder,
  });

  final ImageProvider<Object> image;
  final double fallback;
  final Widget Function(double aspect) builder;

  @override
  State<_ImageAspect> createState() => _ImageAspectState();
}

class _ImageAspectState extends State<_ImageAspect> {
  ImageStream? _stream;
  double? _aspect;
  late final _listener = ImageStreamListener((info, _) {
    // Frames take the picture's own shape, so it shows without dark bars;
    // only extreme panoramas or strips are capped.
    final aspect = (info.image.width / info.image.height).clamp(0.4, 3.0);
    info.dispose();
    if (mounted && aspect != _aspect) setState(() => _aspect = aspect);
  }, onError: (_, _) {});

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _resolve();
  }

  @override
  void didUpdateWidget(_ImageAspect old) {
    super.didUpdateWidget(old);
    if (old.image != widget.image) _resolve();
  }

  void _resolve() {
    final stream = widget.image.resolve(createLocalImageConfiguration(context));
    if (stream.key == _stream?.key) return;
    _stream?.removeListener(_listener);
    _stream = stream..addListener(_listener);
  }

  @override
  void dispose() {
    _stream?.removeListener(_listener);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) =>
      widget.builder(_aspect ?? widget.fallback);
}

class _MainButton extends StatelessWidget {
  const _MainButton({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return GameButton(
      height: 50,
      radius: 16,
      depth: 5,
      color: AppColors.press,
      onTap: onTap,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 19, color: Colors.white),
          const SizedBox(width: 8),
          Flexible(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                label,
                maxLines: 1,
                style: AppText.sans(
                  17,
                  weight: FontWeight.w700,
                  color: Colors.white,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Dark pill: pause/continue, the time left, reset (template 6A).
/// The answering clock: play / pause, the time left, a bar that drains,
/// and reset. It turns red for the last ten seconds and says so when the
/// time is up.
/// Where a button will be once it means something: a dashed-feeling ink
/// outline with the reason, not a faded button.
class _Hint extends StatelessWidget {
  const _Hint({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 50,
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: AppColors.ink.withValues(alpha: 0.35),
          width: 2,
        ),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(icon, size: 18, color: AppColors.inkMuted),
          const SizedBox(width: 8),
          Flexible(
            child: FitText(
              label,
              max: 14,
              min: 10,
              style: (size) => AppText.sans(
                size,
                weight: FontWeight.w700,
                color: AppColors.inkMuted,
                height: 1.2,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The answering clock: a ring that drains around the seconds left, with
/// pause / continue and reset beside it. The ring is cyan, amber when
/// paused and red for the last ten seconds; when the time is up the face
/// turns red.
class _TimerRing extends StatelessWidget {
  const _TimerRing({required this.questionId, required this.disabled});

  final String questionId;
  final bool disabled;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final game = context.game;
    final p = game.progressOf(questionId);
    final status = game.timerStatus(p);
    final running = status == TimerStatus.running;
    final ms = game.remainingMs(p);
    final secs = (ms / 1000).ceil();
    final low = running && secs <= 10;
    final elapsed = status == TimerStatus.elapsed;
    final time = secs < 100
        ? '$secs'
        : '${secs ~/ 60}:${(secs % 60).toString().padLeft(2, '0')}';
    // The screen repaints once a second, so a running ring glides towards
    // where it will be at the next tick.
    final left = (running ? ms - 1000 : ms) / GameController.answerMs;
    final arc = low
        ? AppColors.press
        : running
        ? AppColors.cyan
        : AppColors.amber;

    // A 48×48 target (the platforms' minimum) around a 38px button, so a
    // hurried thumb mid-game still lands.
    Widget round(IconData icon, String label, VoidCallback? onTap) => Pressable(
      semanticLabel: label,
      onTap: disabled ? null : onTap,
      child: SizedBox(
        width: 48,
        height: 48,
        child: Center(
          child: Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              color: Colors.white,
              shape: BoxShape.circle,
              border: Border.all(color: AppColors.ink, width: 3),
            ),
            child: Icon(icon, size: 17, color: AppColors.ink),
          ),
        ),
      ),
    );

    final face = Semantics(
      label: elapsed
          ? lang.t('خلص الوقت', 'El wa2t kheles')
          : lang.t('$secs ثانية', '$secs sanya'),
      excludeSemantics: true,
      child: SizedBox(
        width: 60,
        height: 60,
        child: TweenAnimationBuilder<double>(
          tween: Tween(end: elapsed ? 0 : left.clamp(0.0, 1.0)),
          duration: Duration(milliseconds: running ? 1000 : 250),
          builder: (context, v, child) => CustomPaint(
            painter: _Ring(
              value: v,
              color: arc,
              face: elapsed ? AppColors.press : Colors.white,
            ),
            child: child,
          ),
          child: Center(
            child: elapsed
                ? const Icon(
                    LucideIcons600.alarmClockOff,
                    size: 22,
                    color: Colors.white,
                  )
                : Padding(
                    // The number alone, in the square that fits inside the
                    // ring's inner edge (radius 19: a 27px square), so it
                    // never touches the stroke; large text shrinks to fit.
                    // The countdown ring says "seconds"; a screen reader
                    // hears the unit from the label above.
                    padding: const EdgeInsets.all(_ringInset),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        lang.toAr(time),
                        textDirection: TextDirection.ltr,
                        style: AppText.num(
                          secs < 100 ? 24 : 16,
                          color: low ? AppColors.press : AppColors.ink,
                          height: 1,
                        ),
                      ),
                    ),
                  ),
          ),
        ),
      ),
    );

    return Opacity(
      opacity: disabled ? 0.55 : 1,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          face,
          const SizedBox(width: 4),
          round(
            running ? LucideIcons600.pause : LucideIcons600.play,
            running ? lang.t('وقّف', 'Wa22af') : lang.t('كمّل', 'Kammel'),
            // Only what the server allows right now.
            game.can(questionId, switch (status) {
                  TimerStatus.running => 'pause_timer',
                  TimerStatus.paused => 'resume_timer',
                  _ => 'reset_timer',
                })
                ? () => game.toggleTimer(questionId)
                : null,
          ),
          round(
            LucideIcons.rotateCcw,
            lang.t('إعادة الوقت', 'E3adet el wa2t'),
            game.can(questionId, 'reset_timer')
                ? () => game.resetTimer(questionId)
                : null,
          ),
        ],
      ),
    );
  }
}

/// The clock's face: an ink-edged disc with the time left as an arc.
/// Space from the 60px timer's edge to the square inside its ring: the
/// stroke's inner edge is 19px from the centre, and a square that fits a
/// circle of radius 19 is 27px a side.
const _ringInset = (60 - 27) / 2;

class _Ring extends CustomPainter {
  const _Ring({required this.value, required this.color, required this.face});

  final double value;
  final Color color;
  final Color face;

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.shortestSide / 2;
    canvas.drawCircle(c, r - 2, Paint()..color = face);
    final track = Rect.fromCircle(center: c, radius: r - 8);
    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 6
      ..strokeCap = StrokeCap.round;
    canvas.drawArc(
      track,
      0,
      math.pi * 2,
      false,
      stroke..color = AppColors.ink.withValues(alpha: 0.12),
    );
    if (value > 0) {
      canvas.drawArc(
        track,
        -math.pi / 2,
        math.pi * 2 * value,
        false,
        stroke..color = color,
      );
    }
    canvas.drawCircle(
      c,
      r - 2,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3.5
        ..color = AppColors.ink,
    );
  }

  @override
  bool shouldRepaint(_Ring old) =>
      old.value != value || old.color != color || old.face != face;
}

// ---- 6B acting -------------------------------------------------------------

/// Before Ready: the three rules beside the code the actor scans
/// (template 6B). The card opens on the actor's phone only (ADR 0019).
class _ActingRules extends StatelessWidget {
  const _ActingRules();

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final rules = [
      lang.t(
        'الممثل يمسح الكود من موبايله',
        'El momasel yemsa7 el code men mobailo',
      ),
      lang.t(
        'الكلمة بتظهر على موبايله هو بس',
        'El kelma btezhar 3ala mobailo howa bas',
      ),
      lang.t('اضغطوا جاهز والوقت يبدأ', 'Edghato gahez wel wa2t yebda2'),
    ];
    // The title and the rules shrink together when the card is short (a
    // phone's), rather than spill under the buttons.
    return LayoutBuilder(
      builder: (context, box) => Center(
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: SizedBox(
            width: box.maxWidth,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  lang.t(
                    'اقروا القوانين صح… وبعدها اضغطوا جاهز',
                    'E2ro el 2awaneen sa7… w ba3daha edghato gahez',
                  ),
                  style: AppText.display(24, height: 1.3),
                ),
                const SizedBox(height: 14),
                for (final (i, rule) in rules.indexed) ...[
                  if (i > 0) const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 7,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: AppColors.ink, width: 2),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 26,
                          height: 26,
                          alignment: Alignment.center,
                          decoration: const BoxDecoration(
                            color: AppColors.orange,
                            shape: BoxShape.circle,
                          ),
                          child: Text(
                            lang.toAr(i + 1),
                            style: AppText.num(
                              13,
                              color: AppColors.ink,
                              height: 1,
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            rule,
                            style: AppText.sans(15, weight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// After Ready: what kind of thing is being acted, not the answer.
class _ActingLive extends StatelessWidget {
  const _ActingLive({required this.prompt});

  final Widget prompt;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Icon(LucideIcons.drama, size: 54, color: context.accentText),
        const SizedBox(height: 10),
        Flexible(child: prompt),
        const SizedBox(height: 10),
        Text(
          lang.t(
            'من غير ولا كلمة… والباقي يخمّن',
            'Men gher wala kelma… wel ba2y ykhammen',
          ),
          style: AppText.sans(15, color: context.mutedText),
        ),
      ],
    );
  }
}

// ---- 6C staged -------------------------------------------------------------

/// Points ladder as a row of steps: done ones fade, the current one
/// glows, later ones are locked (template 6C).
class _StageLadder extends StatelessWidget {
  const _StageLadder({required this.stages, required this.stage});

  final List<int> stages;
  final int stage;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Row(
      children: [
        for (final (i, points) in stages.indexed) ...[
          if (i > 0) const SizedBox(width: 8),
          Expanded(
            child: Semantics(
              label: lang.t(
                'الصورة ${lang.toAr(i + 1)}: ${lang.toAr(points)} نقطة',
                'El soora ${i + 1}: $points no2ta',
              ),
              selected: i == stage,
              excludeSemantics: true,
              child: AnimatedContainer(
                duration: motionFor(context, const Duration(milliseconds: 220)),
                height: 42,
                padding: const EdgeInsets.symmetric(horizontal: 6),
                decoration: BoxDecoration(
                  color: i == stage
                      ? AppColors.cyan
                      : i < stage
                      ? context.faint
                      : Colors.white,
                  borderRadius: BorderRadius.circular(12),
                  // Progress, not buttons: no lip, so nobody tries to tap.
                  border: Border.all(
                    color: i < stage
                        ? AppColors.ink.withValues(alpha: 0.3)
                        : AppColors.ink,
                    width: i == stage ? 2.5 : 1.5,
                  ),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(
                      i < stage
                          ? LucideIcons.check
                          : i == stage
                          ? LucideIcons600.eye
                          : LucideIcons.lock,
                      size: 16,
                      color: i == stage
                          ? AppColors.ink
                          : AppColors.ink.withValues(alpha: 0.5),
                    ),
                    const SizedBox(width: 4),
                    Flexible(
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(
                          lang.t('صورة ${lang.toAr(i + 1)}', 'Soora ${i + 1}'),
                          maxLines: 1,
                          style: AppText.sans(
                            13,
                            weight: FontWeight.w700,
                            color: AppColors.ink.withValues(
                              alpha: i == stage ? 0.85 : 0.5,
                            ),
                            height: 1,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 4),
                    Text(
                      lang.toAr(points),
                      style:
                          AppText.num(
                            20,
                            height: 1,
                            color: AppColors.ink.withValues(
                              alpha: i < stage ? 0.4 : 1,
                            ),
                          ).copyWith(
                            decoration: i < stage
                                ? TextDecoration.lineThrough
                                : null,
                          ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

// ---- 7A answer ---------------------------------------------------------------

class _AnswerView extends StatelessWidget {
  const _AnswerView({required this.question, required this.onBackToQuestion});

  final Question question;
  final VoidCallback onBackToQuestion;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    // Under this (higher with big text) the buttons and the label left the
    // answer little or no room: the way back to the question joins the
    // header, and the label goes.
    builder: (context, box) => _card(
      context,
      box.maxHeight < 150 + MediaQuery.textScalerOf(context).scale(50),
    ),
  );

  Widget _card(BuildContext context, bool short) {
    final lang = context.lang;
    final q = question;
    // The answer's picture; a riddle's illustration may stay.
    final picture =
        q.answerImage ??
        (q.kind == QuestionKind.riddle || q.kind == QuestionKind.standard
            ? q.image
            : null);

    final label = lang.t('الإجابة الصحيحة', 'El egaba el sa7ee7a');

    // The website's answer slab: yellow, ink-edged, turning up from its
    // top edge once when it appears.
    final answer = Column(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Flexible(
          child: _RevealSlab(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // The label stays small, so large text goes to the answer.
                if (!short || q.color != null)
                  MediaQuery.withNoTextScaling(
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        if (!short)
                          Text(
                            label,
                            style: AppText.display(
                              16,
                              height: 1.4,
                              color: AppColors.ink.withValues(alpha: 0.7),
                            ),
                          ),
                        // On the label's line: under the answer it took the
                        // answer's room on a small phone.
                        if (q.color != null) ...[
                          const SizedBox(width: 10),
                          Semantics(
                            label: lang.t('اللون الأصلي', 'El loon el asly'),
                            child: Container(
                              width: 44,
                              height: 22,
                              decoration: BoxDecoration(
                                color: q.color,
                                borderRadius: BorderRadius.circular(8),
                                border: Border.all(
                                  color: AppColors.ink,
                                  width: 3,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                if (!short) const SizedBox(height: 4),
                Flexible(
                  child: Semantics(
                    label: short ? label : null,
                    child: FitText(
                      q.answer,
                      textDirection: scriptDirection(q.answer),
                      max: 40,
                      min: 18,
                      textAlign: TextAlign.center,
                      style: (size) => AppText.display(
                        size,
                        height: 1.25,
                        color: AppColors.ink,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );

    // A player sees the answer; the host says who took it in the bar
    // below, and can look at the question again.
    final back = lang.t('ارجع للسؤال', 'Erga3 lel so2al');
    final guest = context.game.isGuest;
    final headerEnd = short && !guest
        ? RoundIconButton(
            icon: LucideIcons.undo2,
            label: back,
            onTap: onBackToQuestion,
          )
        : null;
    final Widget? foot = short
        ? null
        : guest
        ? _Hint(
            icon: LucideIcons600.trophy,
            label: lang.t(
              'المضيف هيقول مين جاوب صح',
              'El host hay2ool meen gaweb sa7',
            ),
          )
        : Align(
            alignment: AlignmentDirectional.centerEnd,
            child: SizedBox(
              width: 240,
              child: _MainButton(
                icon: LucideIcons.undo2,
                label: back,
                onTap: onBackToQuestion,
              ),
            ),
          );

    final Widget? media = picture != null
        ? _Photo(question: q, image: picture)
        : q.forwardAudio != null
        ? _ClipCard(
            clip: q.forwardAudio,
            label: lang.t('اسمع المقطع صح', 'Esma3 el ma2ta3 sa7'),
          )
        : null;
    if (media == null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _Header(end: headerEnd),
          SizedBox(height: short ? 6 : 12),
          Expanded(child: answer),
          if (foot != null) ...[const SizedBox(height: 10), foot],
        ],
      );
    }
    Widget layout(double aspect) => _MediaLayout(
      aspect: aspect,
      media: media is _Photo
          ? _Photo(question: q, image: picture!, aspect: aspect)
          : media,
      top: answer,
      bottom: foot,
      headerEnd: headerEnd,
    );
    // The answer's picture gets a frame of its own shape too.
    final provider = media is _Photo ? context.game.image(picture!) : null;
    if (provider == null) return layout(_photoAspect(q));
    return _ImageAspect(
      image: provider,
      fallback: _photoAspect(q),
      builder: layout,
    );
  }
}

/// The answer slab (the website's `reveal` keyframes): it turns up from
/// its top edge, overshoots a little and settles, once.
class _RevealSlab extends StatelessWidget {
  const _RevealSlab({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final calm = MediaQuery.disableAnimationsOf(context);
    final slab = Container(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
      decoration: BoxDecoration(
        color: AppColors.sun,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: AppColors.ink, width: 4),
        boxShadow: [inkDrop(7)],
      ),
      child: child,
    );
    if (calm) return slab;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: motionFor(context, const Duration(milliseconds: 650)),
      curve: Curves.easeOut,
      child: slab,
      builder: (context, t, child) {
        // 0 → 60%: from folded back (-80°) to just past flat (8°); then
        // settle to flat.
        final angle = t < 0.6
            ? -80 + (88 * t / 0.6)
            : 8 - 8 * ((t - 0.6) / 0.4);
        final scale = t < 0.6
            ? 0.92 + 0.1 * t / 0.6
            : 1.02 - 0.02 * ((t - 0.6) / 0.4);
        return Opacity(
          opacity: (t / 0.6).clamp(0.0, 1.0),
          child: Transform(
            alignment: Alignment.topCenter,
            transform: Matrix4.identity()
              ..setEntry(3, 2, 1 / 900)
              ..rotateX(angle * math.pi / 180)
              ..scaleByDouble(scale, scale, 1, 1),
            child: child,
          ),
        );
      },
    );
  }
}
