import 'package:flutter/material.dart';

import '../../core/i18n/lang.dart';
import '../../core/theme/app_theme.dart';
import '../../core/ui/brand_background.dart';
import '../../core/ui/paper_scroll.dart';
import '../../core/ui/surfaces.dart';
import '../../data/catalog.dart';
import '../../data/promos.dart';
import '../account/account_page.dart';
import '../categories/categories_page.dart';
import '../contact/contact_page.dart';
import '../game/setup_screen.dart';
import '../home/home_page.dart';
import '../home/promo_banner.dart';
import '../join/join_sheet.dart';
import '../more/more_page.dart';
import '../shop/shop_page.dart';
import 'app_route.dart';
import 'bottom_nav.dart';
import 'header.dart';
import 'hud.dart';
import 'ticker.dart';
import '../../core/ui/motion.dart';

/// App frame. Landscape (the app's orientation): a game top bar over the
/// lobby or the current screen. Portrait fallback: floating top bar, the
/// scrolling page and the floating bottom bar. See `docs/mobile-game-design.md`.
class AppShell extends StatefulWidget {
  const AppShell({super.key, this.launchPromo = false});

  /// Pops up the featured promo once the lobby shows (`main` turns it on;
  /// tests leave it off so it doesn't cover what they tap).
  final bool launchPromo;

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> with TickerProviderStateMixin {
  final _scroll = ScrollController();

  /// Landscape paper pages, one controller each: during the switch the
  /// old and new pages are both on screen, and a shown scrollbar needs its
  /// controller on one page only.
  final _paperScrolls = <AppRoute, ScrollController>{};
  ScrollController _paperScroll(AppRoute route) =>
      _paperScrolls.putIfAbsent(route, ScrollController.new);
  AppRoute _route = AppRoute.home;

  /// Local balance until the backend exposes accounts and tokens.
  final int _tokens = 0;

  @override
  void initState() {
    super.initState();
    if (widget.launchPromo) {
      // Once per launch, a moment after the lobby has come in.
      Future.delayed(const Duration(milliseconds: 700), _showLaunchPromo);
    }
  }

  Future<void> _showLaunchPromo() async {
    if (!mounted || _route != AppRoute.home) return;
    // Not over a game, the setup or another sheet.
    if (ModalRoute.of(context)?.isCurrent != true) return;
    final promo = homePromos(
      context.lang,
      context.catalog,
    ).where((p) => p.popup).firstOrNull;
    if (promo == null) return;
    final chosen = await showPromoPopup(context, promo);
    if (!mounted || chosen == null) return;
    switch (chosen.action) {
      case PromoAction.newPack:
        _go(AppRoute.categories);
      case PromoAction.gifts:
        _go(AppRoute.gift);
      case PromoAction.play:
        _go(AppRoute.play);
      case PromoAction.howTo:
        break; // The lobby's banner shows the steps.
    }
  }

  @override
  void dispose() {
    _scroll.dispose();
    for (final c in _paperScrolls.values) {
      c.dispose();
    }
    super.dispose();
  }

  void _go(AppRoute route) {
    if (route == AppRoute.play) {
      // Playing is a full-screen flow over the tabs.
      openSetup(context);
      return;
    }
    if (route == _route) {
      // Tapping the current tab scrolls back to the top, like most apps.
      for (final c in [_scroll, ?_paperScrolls[_route]]) {
        if (c.positions.length != 1) continue;
        if (MediaQuery.disableAnimationsOf(context)) {
          c.jumpTo(0);
        } else {
          c.animateTo(
            0,
            duration: const Duration(milliseconds: 350),
            curve: Curves.easeOutCubic,
          );
        }
      }
      return;
    }
    setState(() => _route = route);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) _scroll.jumpTo(0);
    });
  }

  void _openJoin() => showJoinSheet(context);

  Widget _page() => switch (_route) {
    AppRoute.home => HomePage(tokens: _tokens),
    AppRoute.categories => const CategoriesPage(),
    AppRoute.more => const MorePage(),
    AppRoute.shop => const ShopPage(),
    AppRoute.gift => const ShopPage(gift: true),
    AppRoute.account => const AccountPage(),
    AppRoute.contact => const ContactPage(),
    AppRoute.experience => const ContactPage(tab: ContactTab.experience),
    AppRoute.business => const ContactPage(tab: ContactTab.business),
    // Play opens the game setup over the tabs (see [_go]); never shown.
    AppRoute.play => const SizedBox.shrink(),
  };

  /// Lobby and shelf fill the screen; other pages scroll as a panel.
  Widget _landscapePage(double bottomInset) => switch (_route) {
    AppRoute.home => Padding(
      padding: EdgeInsets.only(bottom: 14 + bottomInset),
      child: HomePage(tokens: _tokens),
    ),
    // Other pages sit on a sheet of paper pinned to the poster wall.
    AppRoute.categories => Padding(
      padding: EdgeInsets.fromLTRB(0, 4, 8, 18 + bottomInset),
      child: const PaperSheet(
        child: Padding(
          padding: EdgeInsets.fromLTRB(14, 12, 14, 12),
          child: CategoriesPage(),
        ),
      ),
    ),
    _ => Padding(
      padding: const EdgeInsets.fromLTRB(0, 4, 8, 0),
      child: PaperScroll(
        controller: _paperScroll(_route),
        frame: (scroll) => PaperSheet(child: scroll),
        footRoom: 18 + bottomInset,
        padding: const EdgeInsets.fromLTRB(18, 16, 18, 24),
        child: _page(),
      ),
    ),
  };

  Widget _scrollArea({required double bottomSpace}) => CustomScrollView(
    controller: _scroll,
    slivers: [
      SliverPersistentHeader(
        floating: true,
        delegate: ShellHeaderDelegate(tokens: _tokens, vsync: this),
      ),
      SliverToBoxAdapter(
        child: AnimatedSwitcher(
          duration: motionFor(context, const Duration(milliseconds: 220)),
          switchInCurve: Curves.easeOut,
          switchOutCurve: Curves.easeIn,
          layoutBuilder: (current, previous) => Stack(
            alignment: Alignment.topCenter,
            children: [...previous, ?current],
          ),
          child: KeyedSubtree(key: ValueKey(_route), child: _page()),
        ),
      ),
      SliverToBoxAdapter(child: SizedBox(height: bottomSpace)),
    ],
  );

  @override
  Widget build(BuildContext context) {
    final padding = MediaQuery.paddingOf(context);
    final size = MediaQuery.sizeOf(context);
    final landscape = size.width > size.height;

    return PopScope(
      // Back goes home first, like browser history on the web.
      canPop: _route == AppRoute.home,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _go(AppRoute.home);
      },
      child: ShellNav(
        route: _route,
        go: _go,
        openJoin: _openJoin,
        child: Scaffold(
          backgroundColor: AppColors.brandCream,
          body: Stack(
            children: [
              const Positioned.fill(child: BrandBackground()),
              if (landscape)
                // Landscape game frame: top bar, then a fixed screen (the
                // lobby, the category shelf) or a scrolling panel. Side
                // padding keeps clear of camera cutouts.
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // The design's news strip, edge to edge.
                    Padding(
                      padding: EdgeInsets.only(top: padding.top),
                      child: const NewsTicker(),
                    ),
                    Expanded(
                      child: Padding(
                        padding: EdgeInsets.fromLTRB(
                          padding.left + 16,
                          8,
                          padding.right + 16,
                          0,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            GameHud(route: _route, tokens: _tokens),
                            const SizedBox(height: 10),
                            Expanded(
                              child: AnimatedSwitcher(
                                duration: motionFor(
                                  context,
                                  const Duration(milliseconds: 220),
                                ),
                                switchInCurve: Curves.easeOut,
                                switchOutCurve: Curves.easeIn,
                                layoutBuilder: (current, previous) => Stack(
                                  fit: StackFit.expand,
                                  children: [...previous, ?current],
                                ),
                                child: KeyedSubtree(
                                  key: ValueKey(_route),
                                  child: _landscapePage(padding.bottom),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                )
              else ...[
                // Portrait fallback (tablets that ignore the lock). The scroll
                // view starts below the status bar so the floating header
                // never slides underneath it.
                Positioned.fill(
                  top: padding.top,
                  child: _scrollArea(bottomSpace: 120 + padding.bottom),
                ),
                Positioned(
                  left: 12,
                  right: 12,
                  bottom: 12 + padding.bottom,
                  child: const BottomNav(),
                ),
              ],
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                height: padding.top,
                child: const ColoredBox(color: AppColors.ink),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
