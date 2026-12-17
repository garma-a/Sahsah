import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/question_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'resume_test.dart' show board;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';

// Seen on the emulator: before a memory picture is hidden the server can't
// settle the question, yet leaving offered the teams, and each failed.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  const id = 'cat-emoji-2'; // a memory question

  testWidgets('leaving before the memory picture is hidden only plays on', (
    tester,
  ) async {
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

    Future<void> leave() async {
      await tester.tap(find.bySemanticsLabel('رجوع'));
      await settle(tester);
    }

    // Not shown yet, then shown: either way nothing to settle.
    for (final show in [false, true]) {
      if (show) game.showMemory(id);
      await settle(tester);
      await leave();
      expect(find.text('السؤال لسه ما اتسألش'), findsOneWidget);
      expect(find.byKey(const ValueKey('leave-team-0')), findsNothing);
      expect(find.byKey(const ValueKey('leave-show-answer')), findsNothing);
      expect(find.text('ولا حد'), findsNothing);
      expect(find.text('تمام، كمّلوا السؤال'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('leave-stay')));
      await settle(tester);
      expect(find.byType(QuestionScreen), findsOneWidget);
    }
    expect(server.commands, isNot(contains('reveal_answer')));

    // Hidden once, the question can be settled as usual.
    game.hideMemory(id);
    await settle(tester);
    await leave();
    expect(find.text('السؤال لسه ما اتسألش'), findsNothing);
    await tester.tap(find.text('ولا حد'));
    await settle(tester);
    expect(server.commands, contains('resolve_question'));
    await tester.pump(const Duration(seconds: 5));
  });
}
