import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/core/ui/surfaces.dart';
import 'package:sahsah_mobile/features/more/more_page.dart';
import 'package:sahsah_mobile/features/shared/form_widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle, tapText;
import 'home_test.dart' show openMoreFromHome, pumpApp;
import 'sound_test.dart' show FakeSound;
import 'tap_targets_test.dart' show loadAppFonts;
import 'support/fake_server.dart';

/// More is the same paper as the other pages, and setup says what's
/// missing and keeps its way on in sight.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('More: white cards, a full-size switch, one title', (
    tester,
  ) async {
    await pumpApp(tester, size: const Size(640, 360));
    await openMoreFromHome(tester);
    final more = find.byType(MorePage);
    expect(
      find.descendant(of: more, matching: find.byType(Glass)),
      findsNothing,
    );
    // The landscape bar already names the screen.
    expect(
      find.descendant(
        of: more,
        matching: find.byWidgetPredicate(
          (w) => w is Text && w.data == 'المزيد',
        ),
      ),
      findsNothing,
    );
    for (final label in ['عربي', 'Franco']) {
      final option = find.ancestor(
        of: find.descendant(of: more, matching: find.text(label)),
        matching: find.byType(AnimatedContainer),
      );
      expect(
        tester.getSize(option.first).height,
        greaterThanOrEqualTo(48),
        reason: label,
      );
    }
  });

  Future<void> openSetup(
    WidgetTester tester,
    Size size, {
    double text = 1,
  }) async {
    tester.view.physicalSize = size * 3;
    tester.view.devicePixelRatio = 3;
    tester.platformDispatcher.textScaleFactorTestValue = text;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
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
    await tapText(tester, 'العب');
  }

  const six = [
    'نوستالجيا التسعينات',
    'الكورة المصرية',
    'خمّن الكلمة من الإيموجي',
    'خمّن المكان',
    'سينما الأبيض والأسود',
    'موسيقى مصرية',
  ];

  testWidgets('setup: "next" says how many are still missing', (tester) async {
    await openSetup(tester, const Size(892, 412));
    await tapText(tester, six[0]);
    await tapText(tester, six[1]);
    expect(find.text('فاضل ٤'), findsOneWidget);
    for (final name in six.skip(2)) {
      await tapText(tester, name);
    }
    expect(find.text('فاضل ٤'), findsNothing);
    expect(find.text('التالي'), findsOneWidget);
  });

  testWidgets('teams: same names marked under the fields; the button stays '
      'in sight on a small phone with big text', (tester) async {
    await openSetup(tester, const Size(640, 320), text: 1.5);
    for (final name in six) {
      await tapText(tester, name);
    }
    await tapText(tester, 'التالي');
    expect(find.text('افتح الغرفة').hitTestable(), findsOneWidget);

    await tester.enterText(find.byKey(const ValueKey('team-0')), 'النسور');
    await tester.enterText(find.byKey(const ValueKey('team-1')), 'النسور');
    FocusManager.instance.primaryFocus?.unfocus();
    await settle(tester);
    await tapText(tester, 'افتح الغرفة');
    final error = find.descendant(
      of: find.byType(FormError),
      matching: find.textContaining('اسمين مختلفين'),
    );
    expect(error, findsOneWidget);
    // Fixing a name clears it.
    await tester.enterText(find.byKey(const ValueKey('team-1')), 'الجدعان');
    await settle(tester);
    expect(error, findsNothing);
  });

  // Seen on the emulator: "سينما الأبيض وا…" in its slot.
  testWidgets('setup: a picked category\'s name is never cut in its slot', (
    tester,
  ) async {
    await loadAppFonts();
    await openSetup(tester, const Size(892, 412));
    for (final name in six) {
      await tapText(tester, name);
    }
    for (final name in six) {
      final cut = tester
          .renderObjectList<RenderParagraph>(
            find.text(name, findRichText: true),
          )
          .where((p) => p.didExceedMaxLines);
      expect(cut, isEmpty, reason: name);
    }
  });
}
