import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/game_controller.dart';
import 'package:sahsah_mobile/features/game/question_screen.dart';
import 'package:sahsah_mobile/features/game/results_screen.dart';
import 'package:sahsah_mobile/features/shell/app_route.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'resume_test.dart' show board;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';
import 'tap_targets_test.dart' show loadAppFonts;

/// The one thing each of these screens is for stays readable on the
/// shortest phones: the answer, the final score, the code and its button.
/// Any overflow fails too.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  const sizes = [
    (Size(568, 320), 1.0),
    (Size(640, 320), 1.0),
    (Size(640, 320), 1.5),
    (Size(640, 360), 1.0),
    (Size(640, 360), 1.5),
    (Size(892, 412), 1.0),
    (Size(892, 412), 1.5),
  ];

  Future<GameController> pump(
    WidgetTester tester,
    FakeServer server,
    Lang lang,
  ) async {
    // Set up on a normal phone; each test then moves to its own size.
    tester.view.physicalSize = const Size(892, 412) * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.runAsync(loadAppFonts);
    final game = await server.game();
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(lang),
        game: game,
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
    return game;
  }

  Future<void> resize(WidgetTester tester, Size size, double text) async {
    tester.view.physicalSize = size * 2;
    tester.view.padding = const FakeViewPadding(left: 100);
    tester.platformDispatcher.textScaleFactorTestValue = text;
    await settle(tester);
  }

  for (final lang in Lang.values) {
    testWidgets('the answer is readable on every phone: ${lang.name}', (
      tester,
    ) async {
      final game = await pump(tester, FakeServer(), lang);
      await game.openRoom(categoryIds: board, teams: ['النسور', 'الجدعان']);
      await game.startGame();
      final navigator = tester.state<NavigatorState>(
        find.byType(Navigator).first,
      );
      for (final id in [
        'cat-football-1', // words only
        'cat-90s-0', // a picture
        'cat-90s-3', // its colour, on the answer's card
        'cat-places-0', // a sound
      ]) {
        playQuestionOn(navigator, game, id);
        await settle(tester);
        await game.reveal(id);
        await settle(tester);
        final answer = find.text(game.question(id).answer);
        for (final (size, text) in sizes) {
          await resize(tester, size, text);
          final why = '$id at $size x$text';
          expect(
            tester.getRect(answer).height,
            greaterThanOrEqualTo(20),
            reason: why,
          );
          // The question is still one tap away.
          final back = find.bySemanticsLabel(
            lang == Lang.ar ? 'ارجع للسؤال' : 'Erga3 lel so2al',
          );
          expect(back, findsOneWidget, reason: why);
        }
        await resize(tester, const Size(892, 412), 1);
        await game.award(id, 0);
        await settle(tester);
        navigator.popUntil((route) => route.isFirst);
        await settle(tester);
      }
    });

    testWidgets('the final score is readable on every phone: ${lang.name}', (
      tester,
    ) async {
      final game = await pump(tester, FakeServer(), lang);
      await game.openRoom(
        categoryIds: board,
        teams: ['النسور', 'فريق الجدعان الكبير'],
      );
      await game.startGame();
      for (final (id, team) in [
        ('cat-football-5', 0),
        ('cat-football-4', 0),
        ('cat-football-3', 1),
      ]) {
        await game.open(id);
        await game.reveal(id);
        await game.award(id, team);
      }
      await game.end();
      await settle(tester);
      tester
          .state<NavigatorState>(find.byType(Navigator).first)
          .push(MaterialPageRoute<void>(builder: (_) => const ResultsScreen()));
      await settle(tester);
      for (final (size, text) in sizes) {
        await resize(tester, size, text);
        for (var t = 0; t < 2; t++) {
          final why = 'team $t at $size x$text';
          final score = tester.getRect(find.byKey(ValueKey('result-score-$t')));
          final name = tester.getRect(find.byKey(ValueKey('result-name-$t')));
          expect(score.height, greaterThanOrEqualTo(26), reason: why);
          expect(name.height, greaterThanOrEqualTo(12), reason: why);
          // Over the bar with the buttons, not under it.
          final bar = tester.getRect(
            find.byKey(const ValueKey('results-home')),
          );
          expect(score.bottom, lessThan(bar.top), reason: why);
        }
      }
    });

    testWidgets('the code can be typed over the keyboard: ${lang.name}', (
      tester,
    ) async {
      await pump(tester, FakeServer(), lang);
      tester.widget<ShellNav>(find.byType(ShellNav).first).openJoin();
      await settle(tester);
      for (final (size, text) in sizes) {
        await resize(tester, size, text);
        // A landscape keyboard takes over half of the height.
        tester.view.viewInsets = FakeViewPadding(bottom: size.height * 1.1);
        await settle(tester);
        final why = '$size x$text';
        final keyboard = size.height * 0.45;
        final code = find.byKey(const ValueKey('join-code'));
        await tester.enterText(code, '12');
        await settle(tester);
        // Making room for the keyboard must not close it.
        expect(
          tester.widget<TextField>(code).focusNode!.hasFocus,
          isTrue,
          reason: why,
        );
        final boxes = tester.getRect(code);
        expect(boxes.top, greaterThanOrEqualTo(0), reason: why);
        expect(boxes.bottom, lessThanOrEqualTo(keyboard), reason: why);
        // The way back is there too: an iPhone's number pad can't close.
        final back = tester.getRect(
          find.bySemanticsLabel(lang == Lang.ar ? 'رجوع' : 'Rogoo3').last,
        );
        expect(back.top, greaterThanOrEqualTo(0), reason: why);
        expect(back.bottom, lessThanOrEqualTo(keyboard), reason: why);

        // A wrong code is checked at the sixth digit and says so in sight.
        await tester.enterText(code, '999999');
        await settle(tester);
        final problem = find.text(
          lang == Lang.ar
              ? 'الكود ده مش شغال. تأكد منه مع المضيف.'
              : 'El code da mesh shaghal. Et2aked meno ma3 el host.',
        );
        expect(problem, findsOneWidget, reason: why);
        expect(
          tester.getRect(problem).bottom,
          lessThanOrEqualTo(keyboard),
          reason: why,
        );
        // It fits, so the keyboard stays to fix the code.
        expect(
          tester.widget<TextField>(code).focusNode!.hasFocus,
          isTrue,
          reason: why,
        );
        // Seen on the emulator: the button was half under the keyboard. It
        // gives way to the message, and a changed digit brings it back.
        final go = find.text(
          lang == Lang.ar ? 'ادخل اللعبة' : 'Edkhol el le3ba',
        );
        expect(go, findsNothing, reason: why);
        await tester.enterText(code, '99999');
        await settle(tester);
        expect(go, findsOneWidget, reason: why);
        await tester.enterText(code, '');
        tester.view.viewInsets = FakeViewPadding.zero;
        await settle(tester);
      }
    });

    // Seen on the emulator at its smallest: over the keyboard only the
    // boxes fit, and the message was hidden under it.
    testWidgets('a wrong code is never said under the keyboard: ${lang.name}', (
      tester,
    ) async {
      await pump(tester, FakeServer(), lang);
      tester.widget<ShellNav>(find.byType(ShellNav).first).openJoin();
      await settle(tester);
      const size = Size(640, 296);
      await resize(tester, size, 1);
      tester.view.viewInsets = const FakeViewPadding(bottom: (296 - 82) * 2);
      await settle(tester);
      final code = find.byKey(const ValueKey('join-code'));
      final problem = find.text(
        lang == Lang.ar
            ? 'الكود ده مش شغال. تأكد منه مع المضيف.'
            : 'El code da mesh shaghal. Et2aked meno ma3 el host.',
      );
      await tester.enterText(code, '999999');
      await settle(tester);
      // No room for it: the keyboard goes.
      expect(tester.widget<TextField>(code).focusNode!.hasFocus, isFalse);
      tester.view.viewInsets = FakeViewPadding.zero;
      await settle(tester);
      expect(tester.getRect(problem).bottom, lessThanOrEqualTo(size.height));
      final go = find.text(lang == Lang.ar ? 'ادخل اللعبة' : 'Edkhol el le3ba');
      // On a phone this short it is a scroll below the message.
      expect(go, findsOneWidget);
    });
  }
}
