import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../../core/i18n/lang.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/ui/backdrops.dart';
import '../../../core/ui/brand_background.dart';
import '../../shell/app_route.dart';
import '../../../core/ui/game_button.dart';
import '../../../core/ui/pressable.dart';
import '../game_controller.dart';
import '../sign_in_sheet.dart';
import 'fit_text.dart';

/// Team colours from the website (`teamTone` in components/brand/tones.ts):
/// cyan for the first team, yellow for the second. Red is the main button
/// and the alarm, never a team. Text on either fill is ink.
const teamColors = [AppColors.cyan, AppColors.sun];

/// Full-screen frame for game screens: the poster wall, safe area, no
/// bottom bar.
class GameScaffold extends StatelessWidget {
  const GameScaffold({
    super.key,
    required this.child,
    this.bottom,
    this.wide = false,
    this.backdrop,
    this.noteAt = 0,
  });

  final Widget child;

  /// Where a problem message sits, as for [showGameNote]'s `at`: at the top
  /// unless the screen has a better place for it.
  final double noteAt;

  /// The screen's sketched scene; a cream one also turns the default text
  /// navy.
  final Backdrop? backdrop;

  /// [child] runs to the screen's sides, and keeps its own content clear of
  /// the camera cutout.
  final bool wide;

  /// Pinned action area above the system bar.
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    return _ProblemNotes(at: noteAt, child: _frame(context));
  }

  Widget _frame(BuildContext context) {
    final cream = backdrop?.cream ?? false;
    Widget body = SafeArea(
      left: !wide,
      right: !wide,
      bottom: bottom == null,
      child: child,
    );
    if (cream) {
      body = DefaultTextStyle.merge(
        style: const TextStyle(color: AppColors.ink),
        child: IconTheme.merge(
          data: const IconThemeData(color: AppColors.ink),
          child: body,
        ),
      );
    }
    return Scaffold(
      backgroundColor: AppColors.deep,
      resizeToAvoidBottomInset: true,
      body: Stack(
        children: [
          Positioned.fill(
            child: BrandBackground(decorated: false, backdrop: backdrop),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(child: body),
              // The bar's background runs edge to edge; its content stays
              // clear of camera cutouts and the system bar.
              if (bottom != null)
                ClipRect(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: AppColors.forest.withValues(alpha: 0.94),
                      border: const Border(
                        top: BorderSide(color: AppColors.ink, width: 3),
                      ),
                    ),
                    child: SafeArea(
                      top: false,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                        child: bottom,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// The final design's round button (back, close, end…): navy with a cream
/// mark on light surfaces, white with a navy mark on dark ones.
/// A dashed pill outline: a place waiting to be filled, or a choice not
/// taken yet.
class DashedOutline extends CustomPainter {
  const DashedOutline({required this.color, this.width = 2.5});

  final Color color;
  final double width;

  @override
  void paint(Canvas canvas, Size size) {
    final r = RRect.fromRectAndRadius(
      (Offset.zero & size).deflate(width / 2 + 0.5),
      Radius.circular(size.height / 2),
    );
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = width;
    for (final metric in (Path()..addRRect(r)).computeMetrics()) {
      for (var d = 0.0; d < metric.length; d += 9) {
        canvas.drawPath(metric.extractPath(d, d + 5), paint);
      }
    }
  }

  @override
  bool shouldRepaint(DashedOutline old) =>
      old.color != color || old.width != width;
}

class RoundIconButton extends StatelessWidget {
  const RoundIconButton({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.size = 44,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Pressable(
      semanticLabel: label,
      onTap: onTap,
      // At least a 48px target around the circle.
      child: SizedBox.square(
        dimension: math.max(size, 48),
        child: Center(
          child: Container(
            width: size,
            height: size,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: context.onPaper ? AppColors.ink : Colors.white,
              border: Border.all(color: AppColors.ink, width: 3),
            ),
            child: Icon(
              icon,
              size: size * 0.45,
              color: context.onPaper ? AppColors.brandCream : AppColors.ink,
            ),
          ),
        ),
      ),
    );
  }
}

/// Branded yes/no dialog on paper, like the question's leave dialog.
/// Returns true when confirmed.
///
/// A [destructive] one leads with the safe choice: [cancel] ("keep
/// playing") is the yellow button, and the confirm is an outline with red
/// words, so the inviting button never ends anything.
Future<bool> confirmDialog(
  BuildContext context, {
  required String title,
  required String message,
  required String confirm,
  String? cancel,
  bool destructive = false,
}) async {
  final lang = context.lang;
  final cancelLabel = cancel ?? lang.t('لأ', 'La2');
  final result = await showDialog<bool>(
    context: context,
    barrierColor: Colors.black.withValues(alpha: 0.6),
    builder: (dialogContext) {
      final nav = Navigator.of(dialogContext);
      final Widget no = destructive
          ? GoldButton(
              key: const ValueKey('confirm-cancel'),
              label: cancelLabel,
              onTap: () => nav.pop(false),
            )
          : GlassButton(
              key: const ValueKey('confirm-cancel'),
              label: cancelLabel,
              onTap: () => nav.pop(false),
            );
      final Widget yes = destructive
          ? GameButton(
              key: const ValueKey('confirm-ok'),
              height: 52,
              color: AppColors.paper,
              borderColor: AppColors.pressDeep,
              semanticLabel: confirm,
              onTap: () => nav.pop(true),
              child: Text(
                confirm,
                style: AppText.sans(
                  16,
                  weight: FontWeight.w700,
                  color: AppColors.pressDeep,
                ),
              ),
            )
          : GoldButton(
              key: const ValueKey('confirm-ok'),
              label: confirm,
              onTap: () => nav.pop(true),
            );
      return Dialog(
        backgroundColor: AppColors.paper,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(24),
          side: const BorderSide(color: AppColors.ink, width: 4),
        ),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 520),
          // Scrolls when large system text makes it taller than the phone.
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(22),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Semantics(
                  header: true,
                  child: Text(
                    title,
                    style: AppText.display(
                      26,
                      height: 1.2,
                      color: AppColors.ink,
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  message,
                  style: AppText.sans(
                    15,
                    height: 1.6,
                    color: AppColors.inkMuted,
                  ),
                ),
                const SizedBox(height: 20),
                Row(
                  children: [
                    Expanded(child: no),
                    const SizedBox(width: 10),
                    Expanded(child: yes),
                  ],
                ),
              ],
            ),
          ),
        ),
      );
    },
  );
  return result ?? false;
}

/// Solid gold action (secondary to the red play button).
class GoldButton extends StatelessWidget {
  const GoldButton({
    super.key,
    required this.label,
    required this.onTap,
    this.icon,
    this.height = 52,
  });

  final String label;
  final VoidCallback? onTap;
  final IconData? icon;
  final double height;

  @override
  Widget build(BuildContext context) {
    // The website's yellow chunk: ink outline, ink lip.
    return GameButton(
      height: height,
      radius: 16,
      depth: 4,
      color: AppColors.gold,
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14),
        child: _Label(icon: icon, label: label, color: AppColors.ink),
      ),
    );
  }
}

/// Secondary action: the website's dark button.
class GlassButton extends StatelessWidget {
  const GlassButton({
    super.key,
    required this.label,
    required this.onTap,
    this.icon,
    this.height = 52,
  });

  final String label;
  final VoidCallback? onTap;
  final IconData? icon;
  final double height;

  @override
  Widget build(BuildContext context) {
    // The website's dark button: ink face with a cyan ring.
    return GameButton(
      height: height,
      radius: 16,
      depth: 4,
      color: AppColors.ink,
      borderColor: AppColors.cyan.withValues(alpha: 0.7),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14),
        child: _Label(icon: icon, label: label, color: AppColors.ivory),
      ),
    );
  }
}

class _Label extends StatelessWidget {
  const _Label({required this.label, required this.color, this.icon});

  final String label;
  final Color color;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (icon != null) ...[
          Icon(icon, size: 19, color: color),
          const SizedBox(width: 8),
        ],
        Flexible(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppText.sans(16, weight: FontWeight.w700, color: color),
          ),
        ),
      ],
    );
  }
}

/// Shows what went wrong with a game command, once, as a message on the
/// screen in front (a game played on the server can refuse or fail).
class _ProblemNotes extends StatefulWidget {
  const _ProblemNotes({required this.at, required this.child});

  final double at;
  final Widget child;

  @override
  State<_ProblemNotes> createState() => _ProblemNotesState();
}

class _ProblemNotesState extends State<_ProblemNotes> {
  GameController? _game;
  int _seen = 0;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final game = context
        .dependOnInheritedWidgetOfExactType<GameScope>()
        ?.notifier;
    if (game == _game) return;
    _game?.removeListener(_check);
    _game = game;
    _seen = game?.problemCount ?? 0;
    game?.addListener(_check);
  }

  @override
  void dispose() {
    _game?.removeListener(_check);
    super.dispose();
  }

  void _check() {
    final game = _game;
    if (game == null || game.problemCount == _seen) return;
    _seen = game.problemCount;
    final problem = game.problem;
    // Only the screen in front speaks; the ones under it stay quiet.
    if (problem == null || !(ModalRoute.of(context)?.isCurrent ?? true)) {
      return;
    }
    // Not enough tokens is its own case: a coin on dark red, framed in
    // the coin's yellow, and long enough to read.
    final broke = problem.code == 'INSUFFICIENT_TOKENS';
    // The sign-in ran out and couldn't be renewed: the note opens sign-in,
    // and the room comes back once it's done.
    final signIn = problem.code == 'SIGN_IN_AGAIN';
    Widget pill(String label, {IconData? icon}) => Container(
      height: 36,
      padding: const EdgeInsets.symmetric(horizontal: 12),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: AppColors.sun,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppColors.ink, width: 2),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            style: AppText.sans(
              14,
              weight: FontWeight.w800,
              color: AppColors.ink,
              height: 1,
            ),
          ),
          if (icon != null) ...[
            const SizedBox(width: 4),
            Icon(icon, size: 16, color: AppColors.ink),
          ],
        ],
      ),
    );
    final lang = context.lang;
    final text = problem.message(lang);
    if (broke) {
      showGameNote(
        context,
        text,
        at: widget.at,
        wide: true,
        duration: const Duration(seconds: 8),
        color: AppColors.darkRed,
        textColor: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: const BorderSide(color: AppColors.sun, width: 3),
        ),
        leading: Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(
            color: AppColors.sun,
            shape: BoxShape.circle,
            border: Border.all(color: AppColors.ink, width: 2),
          ),
          child: const Icon(
            LucideIcons600.coins,
            size: 18,
            color: AppColors.ink,
          ),
        ),
        // Says it can be pressed, and where it goes.
        action: pill(
          lang.t('التوكنز', 'El tokens'),
          icon: lang.ar
              ? LucideIcons600.chevronLeft
              : LucideIcons600.chevronRight,
        ),
        // The whole note is the way to the token shop: the room stays
        // open behind it ("ارجع للغرفة" on home).
        tapKey: const ValueKey('low-balance-to-shop'),
        onTap: () {
          Navigator.of(context).popUntil((r) => r.isFirst);
          shellRequest.value = AppRoute.shop;
        },
      );
    } else if (signIn) {
      showGameNote(
        context,
        text,
        at: widget.at,
        wide: true,
        duration: const Duration(seconds: 8),
        action: pill(lang.t('سجّل دخولك', 'Sagel dokhoolak')),
        tapKey: const ValueKey('sign-in-again'),
        onTap: () => showSignInSheet(context, game.session),
      );
    } else {
      showGameNote(context, text, at: widget.at);
    }
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

/// A short message over a game screen, for a few seconds. It sits [at] a
/// share of the screen's free height (0: just under the top edge), at a
/// place the screen leaves free, so it never covers a score or a button.
/// Its height is known before it shows: the words take one or two lines,
/// and shrink rather than spill.
///
/// [action] and [leading] sit beside the words; with [onTap] the whole
/// note is a button.
void showGameNote(
  BuildContext context,
  String text, {
  double at = 0,
  bool wide = false,
  Duration duration = const Duration(seconds: 4),
  Color? color,
  Color? textColor,
  ShapeBorder? shape,
  Widget? leading,
  Widget? action,
  Key? tapKey,
  VoidCallback? onTap,
}) {
  // The space the snack bar is laid out in: on a tablet the app is
  // scaled, so screen pixels differ.
  final overlay = Overlay.of(context).context;
  final root = overlay.findRenderObject();
  final screen = root is RenderBox ? root.size : MediaQuery.sizeOf(context);
  final media = MediaQuery.of(overlay);
  // Clear of the round buttons screens keep in their corners.
  final width = math.min(
    wide ? 560.0 : 460.0,
    screen.width - media.padding.horizontal - 2 * 84,
  );
  final style = AppText.sans(
    15,
    weight: textColor == null ? FontWeight.w600 : FontWeight.w700,
    color: textColor,
    height: 1.25,
  );
  final painter =
      TextPainter(
        text: TextSpan(text: text, style: style),
        textDirection: Directionality.of(context),
        textScaler: media.textScaler,
        maxLines: 2,
      )..layout(
        maxWidth: math.max(
          60,
          width - 32 - (leading == null ? 0 : 48) - (action == null ? 0 : 140),
        ),
      );
  final words = painter.height;
  painter.dispose();
  final height = math.max(words, action == null ? 0.0 : 36.0) + 12;

  // Measured from the bottom, as the snack bar is placed: above the
  // keyboard and the system bar.
  final floor = math.max(media.viewInsets.bottom, media.viewPadding.bottom);
  final room = screen.height - floor - media.padding.top - height - 12;
  final top = media.padding.top + 6 + math.max(0.0, room) * at;
  final side = (screen.width - media.padding.horizontal - width) / 2;

  Widget content = SizedBox(
    height: height - 12,
    child: Row(
      children: [
        if (leading != null) ...[leading, const SizedBox(width: 12)],
        Expanded(
          child: FitText(
            text,
            max: 15,
            min: 12,
            style: (size) => style.copyWith(fontSize: size),
          ),
        ),
        if (action != null) ...[const SizedBox(width: 12), action],
      ],
    ),
  );
  final messenger = ScaffoldMessenger.of(context);
  if (onTap != null) {
    content = Semantics(
      button: true,
      child: GestureDetector(
        key: tapKey,
        behavior: HitTestBehavior.opaque,
        onTap: () {
          messenger.hideCurrentSnackBar();
          onTap();
        },
        child: content,
      ),
    );
  }
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        margin: EdgeInsets.fromLTRB(
          side,
          0,
          side,
          math.max(8, screen.height - floor - top - height),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        duration: duration,
        backgroundColor: color ?? AppColors.ui,
        shape: shape,
        content: content,
      ),
    );
}

/// Under a "we're opening it…" spinner: after [delay] with no answer, a
/// way home, so a stuck wait is never a dead end.
class HomeAfterWait extends StatefulWidget {
  const HomeAfterWait({super.key});

  static const delay = Duration(seconds: 8);

  @override
  State<HomeAfterWait> createState() => _HomeAfterWaitState();
}

class _HomeAfterWaitState extends State<HomeAfterWait> {
  late final Timer _timer;
  bool _late = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer(HomeAfterWait.delay, () {
      if (mounted) setState(() => _late = true);
    });
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_late) return const SizedBox.shrink();
    final lang = context.lang;
    return Padding(
      padding: const EdgeInsets.only(top: 18),
      child: SizedBox(
        width: 220,
        child: GoldButton(
          label: lang.t('الرئيسية', 'El re2eseya'),
          icon: LucideIcons600.house,
          onTap: () => Navigator.of(context).popUntil((r) => r.isFirst),
        ),
      ),
    );
  }
}
