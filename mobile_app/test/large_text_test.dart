import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/home/promo_banner.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'screen_reader_test.dart' show pickBoard, press;
import 'sound_test.dart' show FakeSound;

import 'support/fake_server.dart';

/// The app caps system text at 150%. At that size, on a phone and on a
/// small phone, no screen may overflow: an overflow fails the test.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> pump(WidgetTester tester, Size size, Lang lang) async {
    tester.view.physicalSize = size * 3;
    tester.view.devicePixelRatio = 3;
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final server = FakeServer();
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(lang),
        game: await server.game(),
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
  }

  Future<void> everyBanner(WidgetTester tester) async {
    for (var i = 0; i < 4; i++) {
      await tester.pump(PromoCarousel.interval);
      await settle(tester);
      await settle(tester);
    }
  }

  for (final (name, size) in [
    ('phone', const Size(892, 412)),
    ('small phone', const Size(740, 360)),
  ]) {
    testWidgets('a whole game at 150% text on a $name', (tester) async {
      final semantics = tester.ensureSemantics();
      await pump(tester, size, Lang.ar);
      await everyBanner(tester);

      await press(tester, RegExp(r'^العب. '));
      await pickBoard(tester);
      await press(tester, 'التالي');
      await press(tester, 'افتح الغرفة');
      // The lobby: no players joined, so the game starts at once.
      await press(tester, 'ابدأ اللعبة');
      await press(tester, RegExp('باقي ٦ أسئلة'));
      await press(tester, RegExp('^سؤال ١،'));
      await press(tester, 'إظهار الإجابة');
      // The waiting button keeps its words clear of its 3px border: the marks
      // on «أكّد» rise above their line.
      final waiting = find.byKey(const ValueKey('award-confirm'));
      final words = find.descendant(
        of: waiting,
        matching: find.byType(FittedBox),
      );
      expect(
        tester.getSize(waiting).height - tester.getSize(words).height,
        greaterThanOrEqualTo(2 * (3 + 4)),
      );
      // The award button (name, then the points), not the score pill.
      await press(tester, RegExp('^الفراعنة، معاهم'));
      await press(tester, 'أكّد');
      await tester.pump(const Duration(seconds: 5));
      await settle(tester);
      await press(tester, 'أنهي اللعبة');
      await tester.tap(find.byKey(const ValueKey('confirm-ok')));
      await settle(tester);
      expect(find.bySemanticsLabel('الفايز هو'), findsOneWidget);
      semantics.dispose();
    });
  }

  testWidgets('the lobby at 150% text in Franco', (tester) async {
    await pump(tester, const Size(740, 360), Lang.en);
    await everyBanner(tester);
  });
}
