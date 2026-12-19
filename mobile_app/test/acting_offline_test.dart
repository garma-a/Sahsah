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

// Seen on the emulator: offline, "ready" showed the acting screen while the
// old clock ran on, so the actor thought a fresh minute had started.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  const id = 'cat-places-4'; // acting

  testWidgets('acting starts only once the server has a fresh minute', (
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
    final ready = find.text('جاهز');
    expect(ready, findsOneWidget);

    server.offline = true;
    await tester.tap(ready);
    await settle(tester);
    expect(game.actorReady(id), isFalse);
    expect(ready, findsOneWidget, reason: 'the rules stay up');

    server.offline = false;
    await tester.tap(ready);
    await settle(tester);
    expect(game.actorReady(id), isTrue);
    expect(ready, findsNothing);
    expect(server.commands, contains('reset_timer'));
    await tester.pump(const Duration(seconds: 5));
  });
}
