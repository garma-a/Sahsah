import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/results_screen.dart';
import 'package:sahsah_mobile/features/game/ui/game_ui.dart';
import 'package:sahsah_mobile/features/home/home_page.dart';
import 'package:sahsah_mobile/features/home/promo_banner.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'home_test.dart' show openShopFromHome, pumpApp;
import 'resume_test.dart' show board;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';

/// What a screen reader needs: titles it can jump to, the result said in
/// one sentence, slides that hold still, and a way out always in sight.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> openWith(
    WidgetTester tester,
    Future<void> Function(BuildContext) open, {
    Size size = const Size(892, 412),
    double text = 1,
  }) async {
    tester.view.physicalSize = size * 3;
    tester.view.devicePixelRatio = 3;
    tester.platformDispatcher.textScaleFactorTestValue = text;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pumpWidget(
      LangScope(
        controller: LangController(Lang.ar),
        child: MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => open(context),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
  }

  testWidgets('the top bar names the page as a heading', (tester) async {
    final semantics = tester.ensureSemantics();
    await pumpApp(tester, size: const Size(892, 412));
    await openShopFromHome(tester);
    expect(
      tester.getSemantics(find.text('اشتري توكنز')),
      containsSemantics(isHeader: true),
    );
    semantics.dispose();
  });

  testWidgets('a question dialog names itself as a heading', (tester) async {
    final semantics = tester.ensureSemantics();
    await openWith(
      tester,
      (context) => confirmDialog(
        context,
        title: 'تنهوا اللعبة؟',
        message: 'هتتقفل الغرفة.',
        confirm: 'أيوه',
      ),
    );
    expect(
      tester.getSemantics(find.text('تنهوا اللعبة؟')),
      containsSemantics(isHeader: true),
    );
    semantics.dispose();
  });

  testWidgets('how to play: a heading, and "OK" in sight with big text', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await openWith(
      tester,
      showHowToPlay,
      size: const Size(640, 320),
      text: 1.5,
    );
    expect(
      tester.getSemantics(find.text('إزاي نلعب؟')),
      containsSemantics(isHeader: true),
    );
    expect(find.text('تمام').hitTestable(), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('results: who won, said once, not a number half-way', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    tester.view.physicalSize = const Size(892, 412) * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final server = FakeServer();
    final game = await server.game();
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: game,
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
    await game.openRoom(categoryIds: board, teams: ['النسور', 'الجدعان']);
    await game.startGame();
    await game.open('cat-football-5');
    await game.reveal('cat-football-5');
    await game.award('cat-football-5', 0);
    await game.end();
    await settle(tester);
    tester
        .state<NavigatorState>(find.byType(Navigator).first)
        .push(MaterialPageRoute<void>(builder: (_) => const ResultsScreen()));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    final said = find.bySemanticsLabel(
      RegExp(r'^النسور كسبوا، \S+ مقابل \S+$'),
    );
    expect(said, findsOneWidget);
    expect(tester.getSemantics(said), containsSemantics(isLiveRegion: true));
    // The counting totals aren't read on their own.
    expect(find.bySemanticsLabel(RegExp(r'^[٠-٩0-9,٬]+$')), findsNothing);
    await settle(tester);
    semantics.dispose();
  });

  testWidgets('home slides: a finger holds them, a swipe stops them', (
    tester,
  ) async {
    await pumpApp(tester, size: const Size(892, 412));
    expect(find.text('باقات تجريبية'), findsOneWidget);
    // Held down past the turn: it stays.
    final hold = await tester.startGesture(
      tester.getCenter(find.byType(PromoCarousel)),
    );
    await tester.pump(PromoCarousel.interval * 2);
    await settle(tester);
    expect(find.text('باقات تجريبية'), findsOneWidget);
    await hold.up();
    // Swiped by hand: it turns no more on its own.
    await tester.drag(find.byType(PromoCarousel), const Offset(400, 0));
    await settle(tester);
    final now = find.text('العبوا ببلاش');
    expect(now, findsOneWidget);
    await tester.pump(PromoCarousel.interval * 3);
    await settle(tester);
    expect(now, findsOneWidget);
  });
}
