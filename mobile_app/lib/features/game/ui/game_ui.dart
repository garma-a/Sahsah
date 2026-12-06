import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../../core/i18n/lang.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/ui/backdrops.dart';
import '../../../core/ui/brand_background.dart';
import '../../shell/app_route.dart';
import '../../shell/ticker.dart';
import '../../../core/ui/game_button.dart';
import '../../../core/ui/pressable.dart';
import '../game_controller.dart';
import '../sign_in_sheet.dart';

/// Team colours from the website (`teamTone` in components/brand/tones.ts):
/// cyan for the first team, yellow for the second. Red is the main button
/// and the alarm, never a team. Text on either fill is ink.
const teamColors = [AppColors.cyan, AppColors.sun];

/// Full-screen frame for game screens: the poster wall, safe area, no
/// bottom bar. With [tv] the screen is played on the retro TV, as the
/// website stages its board, questions and result.
class GameScaffold extends StatelessWidget {
  const GameScaffold({
    super.key,
    required this.child,
    this.bottom,
    this.tv = false,
    this.backdrop,
    this.ticker = false,
  });

  final Widget child;

  /// The screen's sketched scene; a cream one also turns the default text
  /// navy.
  final Backdrop? backdrop;

  /// The design's news strip across the top (setup, as on the menus).
  final bool ticker;

  /// Stage [child] on the retro TV.
  final bool tv;

  /// Pinned action area above the system bar.
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    return _ProblemNotes(child: _frame(context));
  }

  Widget _frame(BuildContext context) {
    final cream = backdrop?.cream ?? false;
    Widget body = SafeArea(
      top: !ticker,
      bottom: bottom == null,
      child: tv
          ? Padding(
              padding: const EdgeInsets.fromLTRB(8, 6, 8, 12),
              child: RetroScreen(child: child),
            )
          : child,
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
              if (ticker)
                Padding(
                  padding: EdgeInsets.only(
                    top: MediaQuery.paddingOf(context).top,
                  ),
                  child: const NewsTicker(),
                ),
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
                Text(
                  title,
                  style: AppText.display(26, height: 1.2, color: AppColors.ink),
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
  const _ProblemNotes({required this.child});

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
    final lang = context.lang;
    final text = Text(
      problem.message(context.lang),
      style: AppText.sans(
        15,
        weight: broke ? FontWeight.w700 : FontWeight.w600,
        color: broke ? Colors.white : null,
      ),
    );
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          width: broke || signIn ? 560 : 460,
          duration: Duration(seconds: broke || signIn ? 8 : 4),
          backgroundColor: broke ? AppColors.darkRed : AppColors.ui,
          shape: broke
              ? RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                  side: const BorderSide(color: AppColors.sun, width: 3),
                )
              : null,
          content: broke
              // The whole note is the way to the token shop: the room stays
              // open behind it ("ارجع للغرفة" on home).
              ? Semantics(
                  button: true,
                  child: GestureDetector(
                    key: const ValueKey('low-balance-to-shop'),
                    behavior: HitTestBehavior.opaque,
                    onTap: () {
                      ScaffoldMessenger.of(context).hideCurrentSnackBar();
                      Navigator.of(context).popUntil((r) => r.isFirst);
                      shellRequest.value = AppRoute.shop;
                    },
                    child: Row(
                      children: [
                        Container(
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
                        const SizedBox(width: 12),
                        Expanded(child: text),
                        const SizedBox(width: 12),
                        // Says it can be pressed, and where it goes.
                        Container(
                          height: 36,
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                          decoration: BoxDecoration(
                            color: AppColors.sun,
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(color: AppColors.ink, width: 2),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                lang.t('التوكنز', 'El tokens'),
                                style: AppText.sans(
                                  14,
                                  weight: FontWeight.w800,
                                  color: AppColors.ink,
                                  height: 1,
                                ),
                              ),
                              const SizedBox(width: 4),
                              Icon(
                                lang.ar
                                    ? LucideIcons600.chevronLeft
                                    : LucideIcons600.chevronRight,
                                size: 16,
                                color: AppColors.ink,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                )
              : signIn
              ? Semantics(
                  button: true,
                  child: GestureDetector(
                    key: const ValueKey('sign-in-again'),
                    behavior: HitTestBehavior.opaque,
                    onTap: () {
                      ScaffoldMessenger.of(context).hideCurrentSnackBar();
                      showSignInSheet(context, game.session);
                    },
                    child: Row(
                      children: [
                        Expanded(child: text),
                        const SizedBox(width: 12),
                        Container(
                          height: 36,
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: AppColors.sun,
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(color: AppColors.ink, width: 2),
                          ),
                          child: Text(
                            lang.t('سجّل دخولك', 'Sagel dokhoolak'),
                            style: AppText.sans(
                              14,
                              weight: FontWeight.w800,
                              color: AppColors.ink,
                              height: 1,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                )
              : text,
        ),
      );
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
