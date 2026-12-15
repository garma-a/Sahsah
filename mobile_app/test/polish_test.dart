import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/results_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle, tapText;
import 'home_test.dart' show pumpApp;
import 'resume_test.dart' show board;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';

/// Small things: one way to write a word, digits that match, a question
/// before what can't be undone, and slides that say where they are.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('Franco says "7esaby" and "Edkhol el le3ba"', (tester) async {
    await pumpApp(tester, size: const Size(892, 412), lang: Lang.en);
    expect(find.textContaining('Hesaby'), findsNothing);
    expect(find.text('7esaby'), findsOneWidget);
    await tapText(tester, '3andak code? Khosh');
    expect(find.text('Edkhol el le3ba'), findsOneWidget);
    expect(find.text('Dakhal el le3ba'), findsNothing);
  });

  testWidgets('the join boxes show the code in Arabic digits', (tester) async {
    await pumpApp(tester, size: const Size(892, 412));
    await tapText(tester, 'معاك كود؟ ادخل');
    await tester.enterText(find.byType(EditableText).last, '906');
    await tester.pump();
    for (final d in ['٩', '٠', '٦']) {
      expect(find.text(d), findsOneWidget, reason: d);
    }
    expect(find.text('9'), findsNothing);
  });

  testWidgets('a slide says which of how many it is', (tester) async {
    await pumpApp(tester, size: const Size(892, 412));
    expect(find.bySemanticsLabel(RegExp(r'شريحة ١ من ٣$')), findsOneWidget);
  });

  testWidgets('leaving the results asks the host first', (tester) async {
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
    await game.end();
    await settle(tester);
    tester
        .state<NavigatorState>(find.byType(Navigator).first)
        .push(MaterialPageRoute<void>(builder: (_) => const ResultsScreen()));
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('results-home')));
    await settle(tester);
    expect(find.byKey(const ValueKey('confirm-ok')), findsOneWidget);
    // "No" keeps the result on screen.
    await tester.tap(find.text('لأ'));
    await settle(tester);
    expect(find.byType(ResultsScreen), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('results-home')));
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('confirm-ok')));
    await settle(tester);
    expect(find.byType(ResultsScreen), findsNothing);
  });
}
