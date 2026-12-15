import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';

import '../../core/i18n/lang.dart';
import '../game/game_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/pressable.dart';
import 'app_route.dart';

/// The final design's language pill: white, a navy outline, the other
/// language's name. A 48px target around the 36px pill.
class LangToggle extends StatelessWidget {
  const LangToggle({super.key});

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return Pressable(
      semanticLabel: lang.t('Switch to Franco', 'غيّر للعربي'),
      onTap: lang.toggle,
      child: SizedBox(
        height: 48,
        child: Center(
          widthFactor: 1,
          child: Container(
            height: 36,
            constraints: const BoxConstraints(minWidth: 48),
            padding: const EdgeInsets.symmetric(horizontal: 11),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: AppColors.ink, width: 3),
            ),
            child: Center(
              widthFactor: 1,
              child: Text(
                lang.ar ? 'Franco' : 'عربي',
                style: AppText.sans(
                  15,
                  weight: FontWeight.w800,
                  color: AppColors.ink,
                  height: 1,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Game-style wallet: coin, balance and a "+" to top up in the shop.
class TokenWallet extends StatelessWidget {
  const TokenWallet({super.key, this.compact = false});

  /// The design's round 44px badge (the home's strip): the coin, or the
  /// balance once there is one, with the words for screen readers only.
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final session = context.game.session;
    // A passcode (preview) server lets every game start free; a phone one
    // spends a token each, so it shows the account's balance, once known.
    final free = session.freePlay;
    final tokens = session.tokens;
    final count = tokens == null ? null : lang.count(tokens);
    return Pressable(
      semanticLabel: free
          ? lang.t(
              'اللعب مجاني دلوقتي، المتجر',
              'El le3b magany delwa2ty, el matgar',
            )
          : count == null
          ? lang.t('التوكنز، المتجر', 'El tokens, el matgar')
          : lang.t(
              'رصيدك $count توكن، المتجر',
              'Rasidak $count token, el matgar',
            ),
      onTap: () => ShellNav.of(context).go(AppRoute.shop),
      // A 48px target around the 44px badge.
      child: SizedBox(
        height: 48,
        width: compact && count == null ? 48 : null,
        child: Center(
          widthFactor: compact && count == null ? null : 1,
          child: compact
              ? Container(
                  width: count == null ? 44 : null,
                  height: 44,
                  padding: count == null
                      ? null
                      : const EdgeInsets.symmetric(horizontal: 12),
                  decoration: BoxDecoration(
                    color: AppColors.sun,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: AppColors.ink, width: 3),
                  ),
                  child: Center(
                    widthFactor: count == null ? null : 1,
                    child: count == null
                        ? const Icon(
                            LucideIcons600.coins,
                            size: 20,
                            color: AppColors.ink,
                          )
                        // The balance with its word: a bare "١٠٠" said
                        // nothing about what it counts.
                        : Text(
                            lang.t('$count توكن', '$count tokens'),
                            style: AppText.sans(
                              16,
                              weight: FontWeight.w800,
                              color: AppColors.ink,
                              height: 1,
                            ),
                          ),
                  ),
                )
              // The final design's tokens badge: yellow, a navy outline.
              : Container(
                  height: 44,
                  padding: const EdgeInsets.symmetric(horizontal: 2),
                  decoration: BoxDecoration(
                    color: AppColors.sun,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: AppColors.ink, width: 3),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 32,
                        height: 32,
                        decoration: const BoxDecoration(
                          color: AppColors.ink,
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          LucideIcons600.coins,
                          size: 17,
                          color: AppColors.sun,
                        ),
                      ),
                      const SizedBox(width: 8),
                      // Shrinks rather than overflowing a crowded top bar.
                      Flexible(
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          child: free || count == null
                              ? Text(
                                  free
                                      ? lang.t('اللعب مجاني', 'El le3b magany')
                                      : lang.t('التوكنز', 'El tokens'),
                                  style: AppText.sans(
                                    15,
                                    weight: FontWeight.w800,
                                    color: AppColors.ink,
                                    height: 1,
                                  ),
                                )
                              : Text(
                                  count,
                                  textDirection: TextDirection.ltr,
                                  style: AppText.num(
                                    20,
                                    height: 1,
                                    color: AppColors.ink,
                                  ),
                                ),
                        ),
                      ),
                      // No "+" (buy more) until the store sells: it would
                      // promise something that isn't there.
                      const SizedBox(width: 10),
                    ],
                  ),
                ),
        ),
      ),
    );
  }
}
