import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/lobby_screen.dart';
import 'package:sahsah_mobile/features/game/question_screen.dart';
import 'package:sahsah_mobile/features/game/results_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle, tapText;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';

const board = [
  'cat-football',
  'cat-90s',
  'cat-emoji',
  'cat-places',
  'cat-cinema',
  'cat-songs',
];

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  // Seen on the emulator: the app restarts with a question open and the
  // room's first fetch times out. The board must not be left without the
  // room (every command silently dropped): it fetches again and reopens.
  testWidgets('a restart mid-question whose first fetch fails reopens it', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final server = FakeServer();
    final before = await server.game();
    await before.openRoom(categoryIds: board, teams: ['النسور', 'الجدعان']);
    await before.startGame();
    await before.open('cat-places-0');
    expect(before.viewOf('cat-places-0'), isNotNull);
    before.dispose();

    // Restarted: every try of the start's fetches fails (one before the
    // sign-in renews, one after, each tried twice).
    server
      ..drops = 4
      ..dropPath = '/v1/rooms/${server.room!.id}';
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
    expect(game.viewOf('cat-places-0'), isNull);

    await tapText(tester, 'كمّلوا');
    await settle(tester);
    expect(find.byType(QuestionScreen), findsOneWidget);
    expect(game.viewOf('cat-places-0'), isNotNull);
    expect(find.text('مقدرناش نفتح السؤال'), findsNothing);
  });

  // Seen on the emulator's smallest screen: the account stacks in one
  // column, and there the waiting room had no card at all.
  testWidgets('the account on a small phone shows the waiting room too', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(640 * 2, 296 * 2);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final server = FakeServer();
    final game = await server.game();
    await game.openRoom(categoryIds: board, teams: ['النسور', 'الجدعان']);
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: game,
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('home-menu-account')));
    await settle(tester);
    final waiting = find.text('الغرفة مستنية اللاعبين.');
    expect(waiting, findsOneWidget);
    await tester.ensureVisible(waiting);
    await settle(tester);
    await tapText(tester, 'ارجع');
    expect(find.byType(HostLobbyScreen), findsOneWidget);
  });

  // Seen on the emulator: after a restart, home said a finished game's room
  // was waiting for its players.
  testWidgets('home says where the held room stands after a restart', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final server = FakeServer();
    Future<void> restart() async {
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(
        SahsahApp(
          api: server.api,
          lang: LangController(Lang.ar),
          game: await server.game(),
          sound: SoundController(backend: FakeSound()),
        ),
      );
      await settle(tester);
    }

    const waiting = 'الغرفة مستنية اللاعبين';
    final before = await server.game();
    await before.openRoom(categoryIds: board, teams: ['النسور', 'الجدعان']);
    await restart();
    expect(find.text('ارجع للغرفة'), findsOneWidget);
    expect(find.text(waiting), findsOneWidget);
    // The account says the same, not "no game", and opens the room.
    await tester.tap(find.byKey(const ValueKey('home-menu-account')));
    await settle(tester);
    expect(find.text('$waiting.'), findsOneWidget);
    expect(find.text('مفيش لعبة شغالة. أول لعبة هتظهر هنا.'), findsNothing);
    await tapText(tester, 'ارجع');
    expect(find.byType(HostLobbyScreen), findsOneWidget);

    await before.startGame();
    await before.open('cat-places-0');
    await before.award('cat-places-0', 0);
    await before.end();
    before.dispose();
    await restart();
    expect(find.text(waiting), findsNothing);
    expect(find.text('النسور ٢٠٠  –  الجدعان صفر'), findsOneWidget);
    // The account says the game is over too, not that the room waits.
    await tester.tap(find.byKey(const ValueKey('home-menu-account')));
    await settle(tester);
    expect(find.text('$waiting.'), findsNothing);
    expect(find.text('اللعبة خلصت.'), findsOneWidget);
    await tapText(tester, 'النتيجة');
    await settle(tester);
    expect(find.byType(ResultsScreen), findsOneWidget);
    await tester.pump(const Duration(seconds: 3));
  });

  test('opening while the room cannot be fetched says why', () async {
    final server = FakeServer();
    final before = await server.game();
    await before.openRoom(categoryIds: board, teams: ['النسور', 'الجدعان']);
    await before.startGame();
    await before.open('cat-places-0');
    before.dispose();

    final game = await server.game();
    server.offline = true;
    await game.refresh();
    await game.open('cat-places-0');
    expect(game.openProblem, isNotNull);

    server.offline = false;
    await game.open('cat-places-0');
    expect(game.openProblem, isNull);
    expect(game.viewOf('cat-places-0'), isNotNull);
  });
}
