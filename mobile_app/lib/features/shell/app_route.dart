import 'package:flutter/widgets.dart';

/// App destinations. The first five are the bottom-bar tabs.
enum AppRoute {
  home,
  categories,
  play,
  shop,
  more,
  account,
  contact,
  business,
  experience,

  /// The public pages staff publish, opened from More.
  about,
  faq,
  privacy,
  terms,
}

/// Where back goes: a page opened from More returns there, the rest home.
AppRoute backFrom(AppRoute route) => switch (route) {
  AppRoute.about ||
  AppRoute.faq ||
  AppRoute.privacy ||
  AppRoute.terms => AppRoute.more,
  _ => AppRoute.home,
};

/// A page asked for from outside the shell (a game screen over it): the
/// shell opens it once the game screens are popped.
final shellRequest = ValueNotifier<AppRoute?>(null);

/// Lets any widget in the shell navigate and open shared sheets.
class ShellNav extends InheritedWidget {
  const ShellNav({
    super.key,
    required this.route,
    required this.go,
    required this.openJoin,
    required super.child,
  });

  final AppRoute route;
  final void Function(AppRoute route) go;

  /// Opens the "join with code" sheet.
  final VoidCallback openJoin;

  static ShellNav of(BuildContext context) {
    final nav = context.dependOnInheritedWidgetOfExactType<ShellNav>();
    assert(nav != null, 'ShellNav not found');
    return nav!;
  }

  /// The shell's navigation, or null outside it (the portrait page's
  /// dialogs, tests).
  static ShellNav? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<ShellNav>();

  @override
  bool updateShouldNotify(ShellNav oldWidget) => route != oldWidget.route;
}
