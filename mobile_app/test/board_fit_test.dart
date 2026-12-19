import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/core/ui/category_cover.dart';
import 'package:sahsah_mobile/features/game/board_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'screen_reader_test.dart' show press;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';
import 'tap_targets_test.dart' show loadAppFonts;

/// The board keeps its words readable: nothing sits on a category's name,
/// the turn or the host's buttons, and a team's name is never cut.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final (name, size, text) in [
    ('phone', const Size(892, 412), 1.0),
    ('big phone', const Size(932, 430), 1.0),
    ('small phone', const Size(740, 360), 1.0),
    ('smallest phone', const Size(667, 375), 1.0),
    ('small phone at 150%', const Size(740, 360), 1.5),
    ('tablet', const Size(1280, 800), 1.0),
  ]) {
    testWidgets('the board\'s words stay clear: $name', (tester) async {
      final semantics = tester.ensureSemantics();
      tester.view.physicalSize = size * 3;
      tester.view.devicePixelRatio = 3;
      // A notch at one side, and an iPhone's home bar (Android's bar is
      // hidden, and the small phones here have none).
      final cutouts = FakeViewPadding(
        left: 120,
        bottom: size.height > 400 ? 60 : 0,
      );
      tester.view.padding = cutouts;
      tester.view.viewPadding = cutouts;
      tester.platformDispatcher.textScaleFactorTestValue = text;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final server = FakeServer();
      final game = await server.game();
      const long = 'محمد عبد الرحمن علي';
      await game.openRoom(
        categoryIds: [
          'cat-90s',
          'cat-football',
          'cat-emoji',
          'cat-places',
          'cat-cinema',
          'cat-songs',
        ],
        teams: [long, 'الجدعان'],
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
      await press(tester, RegExp('^ارجع للغرفة'));
      await press(tester, 'ابدأ اللعبة');

      // The picked category's close button and "pick this" leave its name
      // readable.
      await press(tester, RegExp('^سينما الأبيض والأسود، باقي'));
      final title = tester.getRect(
        find.descendant(
          of: find.byWidgetPredicate(
            (w) => w is CategoryCover && w.name == 'سينما الأبيض والأسود',
          ),
          matching: find.text('سينما الأبيض والأسود'),
        ),
      );
      // The round mark, 30 wide, around its icon.
      final close = tester
          .getRect(
            find.descendant(
              of: find.byKey(const ValueKey('unpick')),
              matching: find.byType(Icon),
            ),
          )
          .inflate(2);
      final go = tester.getRect(find.byKey(const ValueKey('pick-cat-cinema')));
      expect(close.overlaps(title), isFalse, reason: '$close on $title');
      expect(go.overlaps(title), isFalse, reason: '$go on $title');
      expect(close.overlaps(go), isFalse, reason: '$close on $go');

      // The award message leaves the turn, the host's buttons, the scores
      // and the questions free.
      await press(tester, RegExp('^سؤال ١،'));
      await press(tester, 'إظهار الإجابة');
      await press(tester, RegExp('^$long، معاهم'));
      await press(tester, 'أكّد');
      final bar = find.descendant(
        of: find.byType(SnackBar),
        matching: find.byType(Material),
      );
      final note = tester.getRect(bar.first);
      final progress = tester.getRect(find.byKey(const ValueKey('progress')));
      expect(note, rectMoreOrLessEquals(progress, epsilon: 1));
      for (final (what, finder) in [
        ('turn', find.byKey(const ValueKey('turn-chip'))),
        ('end', find.byKey(const ValueKey('board-end'))),
        ('exit', find.byKey(const ValueKey('board-exit'))),
        ('questions', find.byType(BoardPanel)),
        ('score 1', find.byType(TeamScore).first),
        ('score 2', find.byType(TeamScore).last),
      ]) {
        final rect = tester.getRect(finder);
        expect(note.overlaps(rect), isFalse, reason: '$what: $note on $rect');
      }

      // The long name shows whole.
      final shown = tester.renderObject<RenderParagraph>(
        find.descendant(
          of: find.byType(TeamScore).first,
          matching: find.text(long),
        ),
      );
      // On two lines at most, broken between its words.
      final lines = shown
          .getBoxesForSelection(
            const TextSelection(baseOffset: 0, extentOffset: long.length),
          )
          .map((b) => b.top.round())
          .toSet();
      expect(lines.length, lessThanOrEqualTo(2));
      expect(
        shown.size.width,
        greaterThanOrEqualTo(
          shown.getMinIntrinsicWidth(double.infinity).floorToDouble(),
        ),
      );
      await tester.pump(const Duration(seconds: 5));
      await settle(tester);
      semantics.dispose();
    });
  }

  // Seen on the emulator's small screen at 200%: a two-line title ran under
  // its "فاضل" pill.
  for (final text in [1.0, 1.5, 2.0]) {
    testWidgets('a category title ends above its count: text x$text', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(640, 296) * 3;
      tester.view.devicePixelRatio = 3;
      tester.platformDispatcher.textScaleFactorTestValue = text;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.runAsync(loadAppFonts);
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
        teams: ['النسور', 'الجدعان'],
      );
      // Straight to the board: the room screen is checked elsewhere.
      await game.startGame();
      await tester.pumpWidget(
        SahsahApp(
          api: server.api,
          lang: LangController(Lang.ar),
          game: game,
          sound: SoundController(backend: FakeSound()),
        ),
      );
      await settle(tester);
      await press(tester, RegExp('^كمّلوا'));

      final counts = [
        for (final e in find.text('فاضل ٦/٦').evaluate())
          tester.getRect(find.byWidget(e.widget)),
      ];
      expect(counts, hasLength(6));
      for (final name in fakeBoardNames) {
        final title = tester.getRect(
          find.descendant(
            of: find.byWidgetPredicate(
              (w) => w is CategoryCover && w.name == name,
            ),
            matching: find.text(name),
          ),
        );
        final count = counts.firstWhere(
          (c) => c.left < title.right && title.left < c.right,
        );
        expect(title.bottom, lessThanOrEqualTo(count.top), reason: name);
      }
      await tester.pump(const Duration(seconds: 5));
      await settle(tester);
    });
  }
}
