import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/core/ui/whole_name.dart';
import 'package:sahsah_mobile/core/ui/tablet_scale.dart';
import 'package:sahsah_mobile/features/shell/header.dart';
import 'package:sahsah_mobile/features/shell/ticker.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'home_test.dart' show openMoreFromHome;
import 'game_flow_test.dart' show settle;
import 'screen_reader_test.dart' show pickBoard, press;
import 'sound_test.dart' show FakeSound;

import 'support/fake_server.dart';

/// The screens group 3 of the design review looked at (the acting rules,
/// More, contact) fit on a phone, a small phone and a tablet, at normal
/// and 150% text: any overflow fails. Their social links are named links a
/// screen reader can open, and a tablet shows the game scaled up.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> pump(WidgetTester tester, Size size, double text) async {
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    tester.platformDispatcher.textScaleFactorTestValue = text;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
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
  }

  void namedLinks() {
    for (final name in ['Instagram', 'TikTok', 'Facebook']) {
      final data = find
          .bySemanticsLabel(name)
          .evaluate()
          .map((e) => e.renderObject!.debugSemantics!.getSemanticsData())
          .first;
      expect(data.flagsCollection.isLink, isTrue, reason: name);
      expect(data.hasAction(SemanticsAction.tap), isTrue, reason: name);
    }
  }

  for (final (name, size, text) in [
    ('phone', const Size(892, 412), 1.0),
    ('phone at 150%', const Size(892, 412), 1.5),
    ('small phone at 150%', const Size(740, 360), 1.5),
    ('tablet', const Size(1280, 800), 1.0),
    ('tablet at 150%', const Size(1280, 800), 1.5),
  ]) {
    testWidgets('the acting rules, More and contact fit: $name', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pump(tester, size, text);

      // A game with acting in it: "خمّن المكان" ends with charades.
      await press(tester, RegExp(r'^العب. '));
      await pickBoard(tester);
      await press(tester, 'التالي');
      await press(tester, 'افتح الغرفة');
      // The lobby: no players joined, so the game starts at once.
      await press(tester, 'ابدأ اللعبة');
      await press(tester, RegExp('^خمّن المكان، باقي'));
      await press(tester, RegExp('^سؤال ٥،'));
      expect(find.text('اضغطوا جاهز والوقت يبدأ'), findsOneWidget);
      await press(tester, 'رجوع');
      await press(tester, 'ولا حد');
      await press(tester, 'خروج');
      await press(tester, 'اخرج');

      await openMoreFromHome(tester);
      await tester.scrollUntilVisible(
        find.bySemanticsLabel('Instagram'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await settle(tester);
      namedLinks();
      await press(tester, 'تواصل معنا');
      namedLinks();
      expect(find.text('أو كلمنا على السوشيال'), findsOneWidget);
      // The name has a whole box to type in, like the email under it.
      expect(
        tester.getSize(find.byKey(const ValueKey('contact-name'))).width,
        tester.getSize(find.byKey(const ValueKey('contact-email'))).width,
      );
      semantics.dispose();
    });
  }

  for (final (name, size, text) in [
    ('phone', const Size(892, 412), 1.0),
    ('small phone at 150%', const Size(740, 360), 1.5),
  ]) {
    testWidgets('the home strip buttons show their whole word: $name', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pump(tester, size, text);
      // Hold a game, so home splits its strip into "new" and "by code".
      await press(tester, RegExp(r'^العب. '));
      await pickBoard(tester);
      await press(tester, 'التالي');
      await press(tester, 'افتح الغرفة');
      await press(tester, 'ابدأ اللعبة');
      await press(tester, 'خروج');
      await press(tester, 'اخرج');
      await press(tester, 'Switch to Franco');

      for (final word in ['Gdeeda', 'Bel code']) {
        final paragraph = tester.renderObject<RenderParagraph>(find.text(word));
        expect(paragraph.didExceedMaxLines, isFalse, reason: word);
      }
      semantics.dispose();
    });
  }

  // Seen on the emulator's smallest screen: "لعبة جديدة" shrank to a
  // fraction of "بكود" beside it.
  for (final lang in Lang.values) {
    testWidgets('on the shortest phone "new" is nearly as big as "by code": '
        '${lang.name}', (tester) async {
      final semantics = tester.ensureSemantics();
      await pump(tester, const Size(640, 296), 1);
      await press(tester, RegExp(r'^العب. '));
      await pickBoard(tester);
      await press(tester, 'التالي');
      await press(tester, 'افتح الغرفة');
      await press(tester, 'ابدأ اللعبة');
      await press(tester, 'خروج');
      await press(tester, 'اخرج');
      if (lang == Lang.en) await press(tester, 'Switch to Franco');

      double drawn(String key) => tester
          .getRect(
            find
                .descendant(
                  of: find.byKey(ValueKey(key)),
                  // The word, after the icon (a glyph too).
                  matching: find.byType(RichText),
                )
                .last,
          )
          .height;
      expect(
        drawn('lobby-new'),
        greaterThanOrEqualTo(drawn('home-code') * 0.75),
      );
      semantics.dispose();
    });
  }

  for (final (name, size, text) in [
    ('phone', const Size(892, 412), 1.0),
    ('small phone at 150%', const Size(740, 360), 1.5),
  ]) {
    testWidgets('the teams step gives each picked name its whole slot: $name', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pump(tester, size, text);
      await press(tester, RegExp(r'^العب. '));
      await pickBoard(tester);
      await press(tester, 'التالي');
      expect(find.text('سمّوا الفريقين'), findsOneWidget);

      // Each slot is all name: no cover takes a part of its width.
      for (final category in fakeBoardNames) {
        final slot = find.byWidgetPredicate(
          (w) => w is Semantics && w.properties.label == category,
        );
        final name = find.descendant(
          of: slot,
          matching: find.byType(WholeName),
        );
        expect(
          tester.getSize(name).width,
          closeTo(tester.getSize(slot).width, 0.5),
          reason: category,
        );
      }
      semantics.dispose();
    });
  }

  testWidgets('the home tokens, language and "?" sit equally apart', (
    tester,
  ) async {
    await pump(tester, const Size(892, 412), 1);
    final tokens = tester.getRect(find.byType(TokenWallet));
    final language = tester.getRect(find.byType(LangToggle).first);
    final help = tester.getRect(
      find
          .descendant(
            of: find.byKey(const ValueKey('home-help')),
            matching: find.byType(Container),
          )
          .first,
    );
    double gap(Rect a, Rect b) =>
        (a.left > b.left ? a.left - b.right : b.left - a.right).abs();
    expect(gap(tokens, language), greaterThan(4));
    expect(gap(language, help), closeTo(gap(tokens, language), 0.5));
  });

  testWidgets('the account saved game shows long team names whole', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await pump(tester, const Size(892, 412), 1);
    await press(tester, RegExp(r'^العب. '));
    await pickBoard(tester);
    await press(tester, 'التالي');
    await tester.enterText(find.byKey(const ValueKey('team-0')), 'El Fara3na');
    await settle(tester);
    await press(tester, 'افتح الغرفة');
    await press(tester, 'ابدأ اللعبة');
    await press(tester, 'خروج');
    await press(tester, 'اخرج');
    await tester.tap(find.byKey(const ValueKey('home-menu-account')));
    await settle(tester);

    final name = tester.renderObject<RenderParagraph>(
      find.text('El Fara3na').last,
    );
    expect(name.didExceedMaxLines, isFalse);
    semantics.dispose();
  });

  for (final (name, size, text) in [
    ('phone', const Size(892, 412), 1.0),
    ('small phone at 150%', const Size(740, 360), 1.5),
  ]) {
    testWidgets('the timer number sits inside its ring: $name', (tester) async {
      final semantics = tester.ensureSemantics();
      await pump(tester, size, text);
      await press(tester, RegExp(r'^العب. '));
      await pickBoard(tester);
      await press(tester, 'التالي');
      await press(tester, 'افتح الغرفة');
      await press(tester, 'ابدأ اللعبة');
      await press(tester, RegExp('باقي ٦ أسئلة'));
      await press(tester, RegExp('^سؤال ١،'));

      final face = find.bySemanticsLabel(RegExp(r'ثانية$')).first;
      final ring = tester.getRect(face);
      // The stroke's inner edge is 19px from the centre: every corner of
      // every word in the face stays inside it.
      final words = find.descendant(of: face, matching: find.byType(Text));
      expect(words, findsWidgets);
      for (final word in words.evaluate()) {
        final r = tester.getRect(find.byElementPredicate((e) => e == word));
        for (final corner in [
          r.topLeft,
          r.topRight,
          r.bottomLeft,
          r.bottomRight,
        ]) {
          expect((corner - ring.center).distance, lessThanOrEqualTo(19.5));
        }
      }
      semantics.dispose();
    });
  }

  testWidgets('a tablet shows the phone game scaled up', (tester) async {
    await pump(tester, const Size(1280, 800), 1);
    final scale = TabletScale.scaleFor(const Size(1280, 800));
    expect(scale, closeTo(1280 / 892, 0.001));
    // The news strip is 29px tall in the layout (26 and its 3px rule),
    // and drawn that much bigger.
    final strip = tester.getRect(find.byType(NewsTicker));
    expect(strip.height, closeTo((tickerHeight + 3) * scale, 0.5));
  });
}
