import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/setup_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';
import 'tap_targets_test.dart' show loadAppFonts;

/// The team names step on small phones: the game's categories, and every
/// other word, are whole and big enough to read.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final (size, text) in [
    // The emulator's smallest screen, where the cards' bottoms were cut.
    (const Size(640, 296), 1.0),
    (const Size(640, 296), 1.5),
    (const Size(640, 360), 1.0),
    (const Size(640, 360), 1.5),
    (const Size(740, 360), 1.5),
    (const Size(892, 412), 1.0),
  ]) {
    for (final lang in Lang.values) {
      testWidgets('the team names step is whole: ${size.width.toInt()} wide, '
          '${lang.name}, text x$text', (tester) async {
        tester.view.physicalSize = size * 2;
        tester.view.devicePixelRatio = 2;
        tester.view.padding = const FakeViewPadding(left: 100);
        tester.platformDispatcher.textScaleFactorTestValue = text;
        addTearDown(tester.view.reset);
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        await tester.runAsync(loadAppFonts);
        final server = FakeServer();
        await tester.pumpWidget(
          SahsahApp(
            api: server.api,
            lang: LangController(lang),
            game: await server.game(),
            sound: SoundController(backend: FakeSound()),
          ),
        );
        await settle(tester);
        tester
            .state<NavigatorState>(find.byType(Navigator).first)
            .push(
              MaterialPageRoute<void>(
                builder: (_) => const SetupScreen(
                  initialCategories: [
                    'cat-90s',
                    'cat-football',
                    'cat-emoji',
                    'cat-places',
                    'cat-cinema',
                    'cat-songs',
                  ],
                ),
              ),
            );
        await settle(tester);
        await tester.tap(find.text(lang == Lang.ar ? 'التالي' : 'El taly'));
        await settle(tester);

        final words = find.descendant(
          of: find.byType(SetupScreen),
          matching: find.byType(Text),
        );
        for (final found in words.evaluate()) {
          // A name box's hint, hidden behind its name.
          if (found.findAncestorWidgetOfExactType<TextField>() != null) {
            continue;
          }
          final paragraph = tester.renderObject<RenderParagraph>(
            find.descendant(
              of: find.byWidget(found.widget),
              matching: find.byType(RichText),
            ),
          );
          final said = paragraph.text.toPlainText();
          expect(paragraph.didExceedMaxLines, isFalse, reason: said);
          expect(
            paragraph.size.width,
            greaterThanOrEqualTo(
              paragraph.getMinIntrinsicWidth(double.infinity).floorToDouble(),
            ),
            reason: 'a word is broken: $said',
          );
        }
        // Both name cards are whole above the categories, their drop shadow
        // too: not cut, with a scroll to find their bottom.
        final under = tester.getRect(
          find.byKey(const ValueKey('teams-bottom')),
        );
        for (var t = 0; t < 2; t++) {
          final card = tester.getRect(find.byKey(ValueKey('team-card-$t')));
          expect(card.top, greaterThanOrEqualTo(0), reason: 'team $t');
          expect(
            card.bottom + 6,
            lessThanOrEqualTo(under.top),
            reason: 'team $t',
          );
          expect(
            tester.getSize(find.byKey(ValueKey('team-$t'))).height,
            greaterThanOrEqualTo(24),
            reason: 'team $t',
          );
        }
        for (final name in fakeBoardNames) {
          final found = find.text(name);
          final paragraph = tester.renderObject<RenderParagraph>(found);
          final drawn =
              tester.getRect(found).height /
              paragraph.size.height *
              tester.widget<Text>(found).style!.fontSize! *
              text;
          expect(drawn, greaterThanOrEqualTo(10.5), reason: name);
        }
      });
    }
  }

  // Seen on the emulator: with the keyboard up, the screen overflowed and
  // hid the name being typed.
  for (final lang in Lang.values) {
    testWidgets('a team name stays in sight above the keyboard: ${lang.name}', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(892, 412) * 2;
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      final server = FakeServer();
      await tester.pumpWidget(
        SahsahApp(
          api: server.api,
          lang: LangController(lang),
          game: await server.game(),
          sound: SoundController(backend: FakeSound()),
        ),
      );
      await settle(tester);
      tester
          .state<NavigatorState>(find.byType(Navigator).first)
          .push(
            MaterialPageRoute<void>(
              builder: (_) => const SetupScreen(
                initialCategories: [
                  'cat-90s',
                  'cat-football',
                  'cat-emoji',
                  'cat-places',
                  'cat-cinema',
                  'cat-songs',
                ],
              ),
            ),
          );
      await settle(tester);
      await tester.tap(find.text(lang == Lang.ar ? 'التالي' : 'El taly'));
      await settle(tester);
      for (var t = 0; t < 2; t++) {
        await tester.tap(find.byKey(ValueKey('team-$t')));
        await tester.pump(); // The field has focus before the keyboard is up.
        // The keyboard leaves 150 of the 412 points, as on the emulator.
        tester.view.viewInsets = const FakeViewPadding(bottom: 262 * 2);
        await settle(tester);
        expect(tester.takeException(), isNull, reason: 'team $t');
        final field = tester.getRect(find.byKey(ValueKey('team-$t')));
        expect(field.top, greaterThanOrEqualTo(0), reason: 'team $t');
        expect(field.bottom, lessThanOrEqualTo(150), reason: 'team $t');
        tester.view.resetViewInsets();
        await settle(tester);
      }
    });
  }

  // Seen on the emulator's small screen at 200%: the room didn't open and
  // the reason was in the note, scrolled out of sight under the names.
  testWidgets('why the room didn\'t open comes into sight', (tester) async {
    tester.view.physicalSize = const Size(640, 296) * 2;
    tester.view.devicePixelRatio = 2;
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.runAsync(loadAppFonts);
    final server = FakeServer();
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: await server.game(),
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
    tester
        .state<NavigatorState>(find.byType(Navigator).first)
        .push(
          MaterialPageRoute<void>(
            builder: (_) => const SetupScreen(
              initialCategories: [
                'cat-90s',
                'cat-football',
                'cat-emoji',
                'cat-places',
                'cat-cinema',
                'cat-songs',
              ],
            ),
          ),
        );
    await settle(tester);
    await tester.tap(find.text('التالي'));
    await settle(tester);
    server.offline = true;
    await tester.tap(find.text('افتح الغرفة'));
    await settle(tester);
    await settle(tester); // The note scrolls up.
    final note = tester.getRect(find.byKey(const ValueKey('teams-note')));
    final under = tester.getRect(find.byKey(const ValueKey('teams-bottom')));
    expect(note.top, greaterThanOrEqualTo(0));
    expect(note.bottom, lessThanOrEqualTo(under.top));
  });
}
