import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'screen_reader_test.dart' show pickBoard, press;
import 'sound_test.dart' show FakeSound;

import 'support/fake_server.dart';

/// Draws with the app's own letters instead of the test font's squares.
Future<void> loadAppFonts() async {
  for (final (family, files) in [
    ('Cairo', ['Regular', 'SemiBold', 'Bold', 'ExtraBold', 'Black']),
    ('Rakkas', ['Regular']),
  ]) {
    final loader = FontLoader(family);
    final name = family.replaceAll(' ', '');
    for (final w in files) {
      final bytes = File('assets/fonts/$name-$w.ttf').readAsBytesSync();
      loader.addFont(Future.value(ByteData.sublistView(bytes)));
    }
    await loader.load();
  }
}

/// Every control on home, the menu's pages, setup, the lobby and the
/// board is at least 48×48 dp
/// (Android's tap-target guideline), on a landscape phone. With the app's
/// real fonts: the test font's square glyphs are wider, and a strip that
/// shrinks to fit would shrink its buttons with it.
void main() {
  setUpAll(loadAppFonts);
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('home, its pages, setup, lobby and board meet 48 dp', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    tester.view.physicalSize = const Size(892, 412) * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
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
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));

    // Each page off the home menu, and contact from More.
    for (final page in [
      ['حسابي'],
      ['الفئات'],
      ['التوكنز'],
      ['المزيد', 'تواصل معنا'],
    ]) {
      for (final label in page) {
        await press(tester, label);
        await settle(tester);
      }
      await expectLater(
        tester,
        meetsGuideline(androidTapTargetGuideline),
        reason: page.last,
      );
      // Back goes home, from contact too.
      await press(tester, 'رجوع');
      await settle(tester);
    }

    await press(tester, RegExp(r'^العب. '));
    // Setup, before and after picking (the six pick slots).
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await pickBoard(tester);
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await press(tester, 'التالي');
    await press(tester, 'افتح الغرفة');
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));

    await press(tester, 'ابدأ اللعبة');
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    semantics.dispose();
  });

  // The pick slots are tightest on a small phone: 3 by 2 keeps them 48.
  testWidgets('setup and its pick slots meet 48 dp on a small phone', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    tester.view.physicalSize = const Size(740, 360) * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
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
    await press(tester, RegExp(r'^العب. '));
    await pickBoard(tester);
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    semantics.dispose();
  });
}
