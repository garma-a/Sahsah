import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/lobby_screen.dart';
import 'package:sahsah_mobile/features/game/results_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';

/// Long team names show whole in the lobby and on the results.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  const teams = ['محمد عبد الرحمن علي', 'Mohamed AbdelRahman'];

  void expectWhole(WidgetTester tester, String name, int times) {
    final shown = tester
        .renderObjectList<RenderParagraph>(find.text(name))
        .toList();
    expect(shown, hasLength(times), reason: name);
    for (final text in shown) {
      expect(text.didExceedMaxLines, isFalse, reason: name);
      // Broken between words only.
      expect(
        text.size.width,
        greaterThanOrEqualTo(
          text.getMinIntrinsicWidth(double.infinity).floorToDouble(),
        ),
        reason: name,
      );
    }
  }

  for (final (name, size, text) in [
    ('phone', const Size(892, 412), 1.0),
    ('smallest phone', const Size(667, 375), 1.0),
    ('small phone at 150%', const Size(740, 360), 1.5),
  ]) {
    testWidgets('long team names are never cut: $name', (tester) async {
      tester.view.physicalSize = size * 3;
      tester.view.devicePixelRatio = 3;
      tester.platformDispatcher.textScaleFactorTestValue = text;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final server = FakeServer();
      final game = await server.game();
      await game.openRoom(
        categoryIds: [
          'cat-90s',
          'cat-football',
          'cat-emoji',
          'cat-places',
          'cat-cinema',
          'cat-songs',
        ],
        teams: teams,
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
      final navigator = tester.state<NavigatorState>(
        find.byType(Navigator).first,
      );
      Future<void> show(Widget page) async {
        navigator.push(MaterialPageRoute<void>(builder: (_) => page));
        await settle(tester);
      }

      await show(const HostLobbyScreen());
      expectWhole(tester, teams[0], 1);
      expectWhole(tester, teams[1], 1);
      navigator.pop();
      await settle(tester);

      // Each team takes one of the first two categories.
      await game.startGame();
      for (final (team, id) in ['cat-90s-0', 'cat-football-0'].indexed) {
        await game.open(id);
        await game.reveal(id);
        await game.award(id, team);
      }
      await game.setScore(1, 600);
      await game.end();
      await show(const ResultsScreen());
      // The podium's tag and the category's ribbon; the winner's title too.
      expectWhole(tester, teams[0], 2);
      expectWhole(tester, teams[1], 3);
      await tester.pump(const Duration(seconds: 3));
    });
  }
}
