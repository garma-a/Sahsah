import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/game_controller.dart';
import 'package:sahsah_mobile/features/game/question_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'resume_test.dart' show board;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';

// Found in review: leaving a question pauses the clock, and on a slow
// network the host's choice could go before the pause came back, and be lost.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  const id = 'cat-football-1';

  Future<(FakeServer, GameController)> onQuestion(WidgetTester tester) async {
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
    playQuestionOn(
      tester.state<NavigatorState>(find.byType(Navigator).first),
      game,
      id,
    );
    await settle(tester);
    await settle(tester);
    expect(game.timerStatus(game.progressOf(id)), TimerStatus.running);
    // From here on the server is slow to answer.
    server.hold = Completer();
    await tester.tap(find.bySemanticsLabel('رجوع'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    return (server, game);
  }

  Future<void> answer(WidgetTester tester, FakeServer server) async {
    server.hold!.complete();
    server.hold = null;
    await settle(tester);
  }

  testWidgets('a team picked before the pause comes back gets its points', (
    tester,
  ) async {
    final (server, game) = await onQuestion(tester);
    await tester.tap(find.byKey(const ValueKey('leave-team-0')));
    await tester.pump();
    await answer(tester, server);
    expect(server.commands, contains('resolve_question'));
    expect(game.game!.scores[0], greaterThan(0));
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('"keep playing" before the pause comes back runs the clock', (
    tester,
  ) async {
    final (server, game) = await onQuestion(tester);
    await tester.tap(find.byKey(const ValueKey('leave-stay')));
    await tester.pump();
    await answer(tester, server);
    expect(server.commands.last, 'resume_timer');
    expect(game.timerStatus(game.progressOf(id)), TimerStatus.running);
  });
}
