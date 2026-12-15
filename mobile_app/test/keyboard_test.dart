import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/core/theme/app_theme.dart';
import 'package:sahsah_mobile/core/ui/game_button.dart';
import 'package:sahsah_mobile/core/ui/play_button.dart';
import 'package:sahsah_mobile/core/ui/pressable.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'home_test.dart' show pumpApp;

/// A hardware keyboard or a TV remote can use the app: Tab (or the arrows)
/// reaches each control, a ring shows where, and Enter presses it.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  final ring = find.byKey(const ValueKey('focus-ring'));

  for (final (name, build) in <(String, Widget Function(VoidCallback?))>[
    ('Pressable', (tap) => Pressable(onTap: tap, child: const Text('اضغط'))),
    (
      'GameButton',
      (tap) => GameButton(
        height: 48,
        color: AppColors.sun,
        onTap: tap,
        child: const Text('اضغط'),
      ),
    ),
    (
      'PlayButton',
      (tap) =>
          PlayButton(height: 48, onPressed: tap, child: const Text('اضغط')),
    ),
  ]) {
    testWidgets('$name takes focus, shows a ring and answers Enter', (
      tester,
    ) async {
      var taps = 0;
      await tester.pumpWidget(
        MaterialApp(home: Center(child: build(() => taps++))),
      );
      expect(ring, findsNothing);
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pump();
      expect(ring, findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pump();
      expect(taps, 1);
      await tester.sendKeyEvent(LogicalKeyboardKey.space);
      await tester.pump();
      expect(taps, 2);
    });

    testWidgets('$name that is off is skipped', (tester) async {
      await tester.pumpWidget(MaterialApp(home: Center(child: build(null))));
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pump();
      expect(ring, findsNothing);
    });
  }

  testWidgets('the keyboard reaches a home menu row and opens it', (
    tester,
  ) async {
    await pumpApp(tester, size: const Size(892, 412), lang: Lang.ar);
    // Tab until the ring sits on the categories row.
    final onCategories = find.descendant(
      of: find.byKey(const ValueKey('home-menu-categories')),
      matching: ring,
    );
    for (var i = 0; i < 30 && onCategories.evaluate().isEmpty; i++) {
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pump();
    }
    expect(onCategories, findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 600));
    expect(find.byKey(const ValueKey('hud-back')), findsOneWidget);
  });
}
