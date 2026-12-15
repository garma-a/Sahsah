import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/board_screen.dart';
import 'package:sahsah_mobile/features/game/lobby_screen.dart';
import 'package:sahsah_mobile/features/game/question_screen.dart';
import 'package:sahsah_mobile/features/game/results_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'resume_test.dart' show board;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';
import 'tap_targets_test.dart' show loadAppFonts;

/// "No connection" shows up in the middle of a game: it must leave the
/// scores and every button free, and stay whole on the screen.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final (size, text, lang) in [
    (const Size(892, 412), 1.0, Lang.ar),
    (const Size(892, 412), 1.0, Lang.en),
    (const Size(892, 412), 1.5, Lang.ar),
    (const Size(640, 360), 1.0, Lang.ar),
    (const Size(640, 360), 1.5, Lang.en),
    (const Size(640, 320), 1.0, Lang.ar),
  ]) {
    testWidgets('a problem message covers no score and no button: '
        '$size, ${lang.name}, text x$text', (tester) async {
      tester.view.physicalSize = size * 2;
      tester.view.devicePixelRatio = 2;
      tester.view.padding = const FakeViewPadding(left: 100);
      tester.platformDispatcher.textScaleFactorTestValue = text;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.runAsync(loadAppFonts);
      final server = FakeServer();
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
      final navigator = tester.state<NavigatorState>(
        find.byType(Navigator).first,
      );
      Finder key(String name) => find.byKey(ValueKey(name));

      /// [command] finds no connection; its message leaves [free] alone.
      Future<void> fails(
        String where,
        Future<void> Function() command,
        List<Finder> free,
      ) async {
        server.offline = true;
        await command();
        await tester.pump(const Duration(milliseconds: 100));
        await tester.pump(const Duration(seconds: 1));
        final note = tester.getRect(
          find
              .descendant(
                of: find.byType(SnackBar),
                matching: find.byType(Material),
              )
              .first,
        );
        expect(note.top, greaterThanOrEqualTo(0), reason: where);
        expect(note.bottom, lessThanOrEqualTo(size.height), reason: where);
        for (final finder in free) {
          expect(finder, findsWidgets, reason: '$where: $finder');
          for (final element in finder.evaluate()) {
            final rect = tester.getRect(find.byWidget(element.widget).first);
            expect(
              note.overlaps(rect),
              isFalse,
              reason: '$where: $note on $rect, $finder',
            );
          }
        }
        server.offline = false;
        await tester.pump(const Duration(seconds: 6));
        await settle(tester);
        expect(find.byType(SnackBar), findsNothing, reason: where);
      }

      await game.openRoom(categoryIds: board, teams: ['النسور', 'الجدعان']);
      final player = server.addPlayer('علي');
      navigator.push(
        MaterialPageRoute<void>(builder: (_) => const HostLobbyScreen()),
      );
      await settle(tester);
      await fails('room', () => game.removePlayer(player.id), [
        key('lobby-start'),
        key('join-code-digits'),
        key('copy-join-link'),
      ]);
      server.ready(player);
      await settle(tester);
      await game.startGame();
      await settle(tester);

      await fails('board', () => game.setScore(0, 100), [
        find.byType(TeamScore),
        key('turn-chip'),
        key('board-end'),
        key('board-exit'),
        key('progress'),
      ]);

      const id = 'cat-football-1';
      playQuestionOn(navigator, game, id);
      await settle(tester);
      await settle(tester);
      await fails('question', () => game.reveal(id), [
        find.text(lang == Lang.ar ? 'إظهار الإجابة' : 'Ezhar el egaba'),
        find.bySemanticsLabel(lang == Lang.ar ? 'رجوع' : 'Rogoo3'),
      ]);
      await game.reveal(id);
      await settle(tester);
      await settle(tester);
      await fails('answer', () => game.setScore(0, 100), [
        key('award-bar'),
        find.text(game.question(id).answer),
        find.bySemanticsLabel(lang == Lang.ar ? 'رجوع' : 'Rogoo3'),
        find.bySemanticsLabel(
          lang == Lang.ar ? 'ارجع للسؤال' : 'Erga3 lel so2al',
        ),
      ]);
      await game.award(id, 0);
      await game.end();
      await settle(tester);
      navigator.popUntil((route) => route.isFirst);
      navigator.push(
        MaterialPageRoute<void>(builder: (_) => const ResultsScreen()),
      );
      await settle(tester);
      // A problem can come while the results are up: the room fetched
      // again finds no connection.
      await fails('results', game.refresh, [
        key('result-score-0'),
        key('result-score-1'),
        key('results-replay'),
        key('results-home'),
      ]);
    });
  }
}
