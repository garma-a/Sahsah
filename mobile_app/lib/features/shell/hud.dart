import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/brand_art.dart';
import '../../core/ui/surfaces.dart';
import '../game/ui/game_ui.dart';
import 'app_route.dart';
import 'header.dart';

/// Height of the landscape top bar (the design's 50, plus room for the
/// 44px touch targets inside its outline).
const hudHeight = 56.0; // 48 inside the 4px ink border: tap targets stay 48 dp.

/// Landscape top bar, as the final design draws it: a white pill with a
/// navy outline and a hard navy drop. A back button, the logo and the
/// screen title; tokens and language on the other side. Home doesn't use
/// it.
class GameHud extends StatelessWidget {
  const GameHud({super.key, required this.route});

  final AppRoute route;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    final nav = ShellNav.of(context);

    final bar = Container(
      height: hudHeight,
      padding: const EdgeInsetsDirectional.fromSTEB(6, 0, 8, 0),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppColors.ink, width: 4),
        boxShadow: [inkDrop(5)],
      ),
      // Home has its own side panel (logo, tokens, language), never this
      // bar: here the title takes the room.
      child: Row(
        children: [
          RoundIconButton(
            key: const ValueKey('hud-back'),
            icon: lang.ar ? LucideIcons.arrowRight : LucideIcons.arrowLeft,
            label: lang.t('رجوع', 'Rogoo3'),
            onTap: () => nav.go(backFrom(route)),
          ),
          const SizedBox(width: 10),
          const Logo(size: 34),
          const SizedBox(width: 10),
          Expanded(child: _BarTitle(routeTitle(lang, route))),
          const SizedBox(width: 8),
          const TokenWallet(),
          const SizedBox(width: 8),
          const LangToggle(),
        ],
      ),
    );
    // Everything inside reads on white: navy text and buttons.
    return DefaultTextStyle.merge(
      style: const TextStyle(color: AppColors.ink),
      child: bar,
    );
  }
}

/// The design's white top bar for any screen: a round back (or close)
/// button, the logo and a title, with [trailing] controls at the end.
class PillBar extends StatelessWidget {
  const PillBar({
    super.key,
    required this.title,
    required this.onBack,
    this.close = false,
    this.trailing = const [],
  });

  final String title;
  final VoidCallback onBack;

  /// A cross instead of the back arrow (the flow's first step).
  final bool close;
  final List<Widget> trailing;

  @override
  Widget build(BuildContext context) {
    final lang = context.lang;
    return DefaultTextStyle.merge(
      style: const TextStyle(color: AppColors.ink),
      child: Container(
        height: hudHeight,
        padding: const EdgeInsetsDirectional.fromSTEB(6, 0, 8, 0),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: AppColors.ink, width: 4),
          boxShadow: [inkDrop(5)],
        ),
        child: Row(
          children: [
            RoundIconButton(
              key: const ValueKey('bar-back'),
              icon: close
                  ? LucideIcons.x
                  : (lang.ar ? LucideIcons.arrowRight : LucideIcons.arrowLeft),
              label: close ? lang.t('اقفل', 'E2fel') : lang.t('رجوع', 'Rogoo3'),
              onTap: onBack,
            ),
            const SizedBox(width: 10),
            const Logo(size: 34),
            const SizedBox(width: 10),
            Expanded(child: _BarTitle(title)),
            const SizedBox(width: 8),
            for (final (i, w) in trailing.indexed) ...[
              if (i > 0) const SizedBox(width: 8),
              w,
            ],
          ],
        ),
      ),
    );
  }
}

/// A bar's title: on a small phone it shrinks to its place, never cut.
class _BarTitle extends StatelessWidget {
  const _BarTitle(this.title);

  final String title;

  @override
  Widget build(BuildContext context) => Semantics(
    // Each page's name: what a screen reader jumps to first.
    header: true,
    child: FittedBox(
      fit: BoxFit.scaleDown,
      alignment: AlignmentDirectional.centerStart,
      child: Text(
        title,
        maxLines: 1,
        style: AppText.display(22, height: 1.2, color: AppColors.ink),
      ),
    ),
  );
}

/// Screen names for the top bar.
String routeTitle(LangController lang, AppRoute route) => switch (route) {
  AppRoute.home => lang.t('الرئيسية', 'El Re2eseya'),
  AppRoute.categories => lang.t('الفئات', 'El Fe2at'),
  AppRoute.play => lang.t('العب', 'El3ab'),
  AppRoute.shop => lang.t('اشتري توكنز', 'Eshtery tokens'),
  AppRoute.more => lang.t('المزيد', 'Aktar'),
  AppRoute.account => lang.t('حسابي', '7esaby'),
  AppRoute.contact => lang.t('ألو.. صحصح معاك', 'Allo.. Sa7Sa7 ma3ak'),
  AppRoute.business => lang.t('بيزنس ووظائف', 'Business w Wazayef'),
  AppRoute.experience => lang.t('شاركنا تجربتك', 'Sharekna tagrobtak'),
  AppRoute.about => lang.t('عن صح صح', '3an Sa7Sa7'),
  AppRoute.faq => lang.t('أسئلة بتتكرر', 'As2ela betetkarrar'),
  AppRoute.privacy => lang.t('سياسة الخصوصية', 'Seyaset el khososeya'),
  AppRoute.terms => lang.t('الشروط والأحكام', 'El shoroot wel a7kam'),
};
