import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'home_test.dart' show openShopFromHome, pumpApp;
import 'screen_reader_test.dart' show pickBoard, press;
import 'sound_test.dart' show FakeSound;
import 'support/fake_api.dart';
import 'support/fake_server.dart';

/// Waits with a known shape show that shape; the clock's second redraws
/// the clock, not the question.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  // Categories and prices that haven't come in yet.
  // Returns how to let them in, so no request is left waiting at the end.
  Future<Future<void> Function()> pumpWaiting(WidgetTester tester) async {
    final hold = Completer<http.Response?>();
    await pumpApp(
      tester,
      size: const Size(892, 412),
      api: fakeApi(
        handler: (request) => switch (request.url.path) {
          '/api/v1/categories' || '/api/v1/shop/pricing' => hold.future,
          _ => Future.value(),
        },
      ),
    );
    return () async {
      hold.complete(null);
      await settle(tester);
    };
  }

  testWidgets('categories loading shows empty poster frames, not a spinner', (
    tester,
  ) async {
    final release = await pumpWaiting(tester);
    await tester.tap(find.text('الفئات').first);
    await settle(tester);
    expect(find.byType(CircularProgressIndicator), findsNothing);
    expect(
      find.byWidgetPredicate((w) => '${w.key}'.contains('poster-frame-')),
      findsNWidgets(4),
    );
    expect(find.text('بنجيب الفئات…'), findsOneWidget);
    await release();
    expect(find.text('بنجيب الفئات…'), findsNothing);
  });

  testWidgets('shop prices loading shows empty pack frames', (tester) async {
    final release = await pumpWaiting(tester);
    await openShopFromHome(tester);
    await settle(tester);
    expect(find.byKey(const ValueKey('pack-frame')), findsNWidgets(3));
    expect(find.text('بنجيب الأسعار…'), findsOneWidget);
    await release();
    expect(find.byKey(const ValueKey('pack-frame')), findsNothing);
  });

  testWidgets('a running clock redraws only itself', (tester) async {
    final t0 = tester.binding.clock.now();
    tester.view.physicalSize = const Size(892, 412) * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final server = FakeServer();
    // The game's clock follows the test's: pumping two seconds is two
    // seconds off the deadline.
    final start = DateTime(2026);
    final game = await server.game(
      now: () => start.add(tester.binding.clock.now().difference(t0)),
    );
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: game,
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
    await press(tester, RegExp(r'^العب. '));
    await pickBoard(tester);
    await press(tester, 'التالي');
    await press(tester, 'افتح الغرفة');
    await press(tester, 'ابدأ اللعبة');
    await press(tester, RegExp('باقي ٦ أسئلة'));
    await press(tester, RegExp('^سؤال ١،'));
    await settle(tester);

    final seconds = find.bySemanticsLabel(RegExp(r'^\d+ ثانية$'));
    final before = tester.getSemantics(seconds).label;
    final card = tester.widget(find.byKey(const ValueKey('question-card')));
    await tester.pump(const Duration(seconds: 2));
    await tester.pump(const Duration(milliseconds: 300));
    expect(tester.getSemantics(seconds).label, isNot(before));
    expect(
      identical(
        tester.widget(find.byKey(const ValueKey('question-card'))),
        card,
      ),
      isTrue,
    );
  });
}
