import 'dart:math' as math;

import 'package:flutter/material.dart';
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
import '../game/room_route.dart';
import '../game/game_controller.dart';
import '../game/ui/game_ui.dart';
import '../shell/app_route.dart';
import '../shell/header.dart';
import '../shell/link_opener.dart';
import 'promo_banner.dart';
import '../../core/ui/motion.dart';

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
    final active = context.game.hasActiveGame ? context.game.game : null;
    // Always landscape: held upright, [TabletScale] shows this in a band.
    return _Reveal(child: _Lobby(active: active));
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
