import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/lobby_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'home_test.dart' show openShopFromHome, pumpApp, tapText;
import 'resume_test.dart' show board;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';

/// Every bottom sheet is the same white paper with an ink outline, and every
/// word written straight on it reads: at least 4.5:1 against the white.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  double contrast(Color a, Color b) {
    final la = a.computeLuminance(), lb = b.computeLuminance();
    return (la > lb ? la + 0.05 : lb + 0.05) /
        (la > lb ? lb + 0.05 : la + 0.05);
  }

  void expectPaper(WidgetTester tester, String which) {
    final sheet = find.byType(BottomSheet);
    expect(sheet, findsOneWidget, reason: which);
    // The frame: the first filled box in the sheet, with the top corners.
    final frame = tester
        .renderObjectList<RenderDecoratedBox>(
          find.descendant(of: sheet, matching: find.byType(DecoratedBox)),
        )
        .firstWhere((box) {
          final d = box.decoration;
          return d is BoxDecoration && d.color != null;
        });
    final paper = (frame.decoration as BoxDecoration).color!;
    expect(paper, Colors.white, reason: '$which is white paper');

    for (final text in tester.renderObjectList<RenderParagraph>(
      find.descendant(of: sheet, matching: find.byType(RichText)),
    )) {
      // Only words written on the paper itself, not on a button or a pill.
      RenderObject? up = text.parent;
      while (up != null && up != frame) {
        if (up is RenderDecoratedBox) {
          final d = up.decoration;
          if (d is BoxDecoration && d.color != null) break;
        }
        up = up.parent;
      }
      if (up != frame) continue;
      final color = text.text.style?.color;
      if (color == null) continue;
      final plain = text.text.toPlainText();
      if (plain.trim().isEmpty || plain.codeUnitAt(0) >= 0xE000) continue;
      expect(
        contrast(Color.alphaBlend(color, paper), paper),
        greaterThanOrEqualTo(4.5),
        reason: '$which: "$plain" in $color',
      );
    }
  }

  testWidgets('the category sheet', (tester) async {
    await pumpApp(tester);
    await tapText(tester, 'الفئات');
    // Its section's tab, so the shelf shows it.
    await tapText(tester, 'كلاسيكيات');
    await tapText(tester, 'فوازير وألغاز');
    expectPaper(tester, 'category');
  });

  testWidgets('the notice sheet', (tester) async {
    await pumpApp(tester, size: const Size(892, 412));
    await openShopFromHome(tester);
    await tapText(tester, 'الشراء قريبًا');
    expectPaper(tester, 'notice');
  });

  testWidgets('the score sheet', (tester) async {
    tester.view.physicalSize = const Size(892, 412) * 2;
    tester.view.devicePixelRatio = 2;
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
    tester
        .state<NavigatorState>(find.byType(Navigator).first)
        .push(MaterialPageRoute<void>(builder: (_) => const HostLobbyScreen()));
    await settle(tester);
    await game.startGame();
    await settle(tester);
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('fix-score')));
    await settle(tester);
    await tester.tap(find.bySemanticsLabel('الجدعان').last);
    await settle(tester);
    expectPaper(tester, 'score');
  });
}
