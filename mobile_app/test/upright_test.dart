import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/core/ui/tablet_scale.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'home_test.dart' show pumpApp, tapText;

/// A tablet held upright gets the same landscape game, in a band across
/// the middle: one design to look after.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('the band is the full width, 0.6 of it tall, only when upright', () {
    expect(TabletScale.bandFor(const Size(800, 1280)), const Size(800, 480));
    expect(TabletScale.bandFor(const Size(1280, 800)), isNull);
  });

  testWidgets('an upright tablet shows the lobby in a centred band', (
    tester,
  ) async {
    await pumpApp(tester, size: const Size(800, 1280));
    final menu = find.byKey(const ValueKey('home-menu-categories'));
    expect(menu, findsOneWidget);
    final row = tester.getRect(menu);
    expect(row.top, greaterThan((1280 - 480) / 2));
    expect(row.bottom, lessThan((1280 + 480) / 2));
    // Full-size words: the band isn't shrunk at this width.
    expect(
      tester.getSize(find.text('الفئات').first).height,
      greaterThanOrEqualTo(18),
    );
    await tapText(tester, 'الفئات');
    expect(find.byKey(const ValueKey('hud-back')), findsOneWidget);
  });
}
