import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/core/theme/app_theme.dart';
import 'package:sahsah_mobile/core/ui/game_button.dart';
import 'package:sahsah_mobile/features/shared/form_widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'home_test.dart' show openMoreFromHome, openShopFromHome, pumpApp;
import 'screen_reader_test.dart' show pickBoard, press;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';
import 'tap_targets_test.dart' show loadAppFonts;

Color? _fill(Widget w) => switch (w) {
  Container(decoration: BoxDecoration(:final color)) => color,
  DecoratedBox(decoration: BoxDecoration(:final color)) => color,
  _ => null,
};

/// Third polish batch: one look for "off", readable counts and progress,
/// posters that keep their shape, a clear chosen team.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> openBoard(WidgetTester tester, Size size) async {
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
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
    await press(tester, 'التالي');
    await press(tester, 'افتح الغرفة');
    await press(tester, 'ابدأ اللعبة');
  }

  testWidgets('an "off" button has the grey face, not a see-through one', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Center(
          child: GameButton(
            height: 48,
            color: AppColors.green,
            onTap: null,
            child: Text('احفظ'),
          ),
        ),
      ),
    );
    final opacities = tester.widgetList<Opacity>(
      find.ancestor(of: find.text('احفظ'), matching: find.byType(Opacity)),
    );
    expect(opacities.where((o) => o.opacity < 1), isEmpty);
    final faces = tester
        .widgetList(
          find.ancestor(
            of: find.text('احفظ'),
            matching: find.byType(Container),
          ),
        )
        .map(_fill);
    expect(faces, contains(AppColors.disabled));
    expect(faces, isNot(contains(AppColors.green)));
  });

  testWidgets('category tab counts are in full ink', (tester) async {
    await pumpApp(tester, size: const Size(892, 412));
    await tester.tap(find.text('الفئات').first);
    await settle(tester);
    final counts = tester
        .widgetList<Text>(find.textContaining(RegExp(r'^[٠-٩]+$')))
        .toList();
    expect(counts, isNotEmpty);
    for (final t in counts) {
      expect(t.style?.color?.a, 1, reason: t.data);
    }
  });

  testWidgets('the shop card is as tall as its words; the balance gets the '
      'rest', (tester) async {
    await tester.runAsync(loadAppFonts);
    await pumpApp(tester, size: const Size(1280, 800));
    await openShopFromHome(tester);
    await settle(tester);
    final panels = find.byType(DesignPanel);
    final cyan = find.ancestor(
      of: find.text('من جوه التطبيق'),
      matching: panels,
    );
    final balance = find.ancestor(
      of: find.textContaining('اللعب مجاني دلوقتي'),
      matching: panels,
    );
    // Hugs its words: little room under the last line.
    final words = tester.getRect(find.textContaining('هتدفع بحسابك'));
    expect(tester.getRect(cyan.first).bottom - words.bottom, lessThan(40));
    expect(
      tester.getSize(balance.first).height,
      greaterThan(tester.getSize(cyan.first).height),
    );
  });

  testWidgets('the language switch is 48 tall to tap', (tester) async {
    await pumpApp(tester, size: const Size(892, 412));
    await openMoreFromHome(tester);
    for (final label in ['عربي', 'Franco']) {
      final pill = find.ancestor(
        of: find.text(label).last,
        matching: find.byType(AnimatedContainer),
      );
      expect(tester.getSize(pill.first).height, greaterThanOrEqualTo(48));
    }
  });

  testWidgets('on a tablet the posters keep their shape; progress on a pill', (
    tester,
  ) async {
    await openBoard(tester, const Size(1280, 800));
    final poster = tester.getSize(
      find.bySemanticsLabel(RegExp('باقي ٦ أسئلة')).first,
    );
    expect(poster.height, lessThanOrEqualTo(poster.width * 1.6 + 1));
    final pill = find
        .ancestor(
          of: find.textContaining('لسه ما بدأناش'),
          matching: find.byType(Container),
        )
        .evaluate()
        .map((e) => _fill(e.widget));
    expect(pill, contains(AppColors.brandCream));
  });

  testWidgets('the chosen team gets a thick outline; the other stays bright', (
    tester,
  ) async {
    await openBoard(tester, const Size(892, 412));
    await press(tester, RegExp('باقي ٦ أسئلة'));
    await press(tester, RegExp('^سؤال ١،'));
    await tester.tap(find.text('إظهار الإجابة'));
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('award-team-0')));
    await settle(tester);
    final other = tester.widgetList<Opacity>(
      find.descendant(
        of: find.byKey(const ValueKey('award-team-1')),
        matching: find.byType(Opacity),
      ),
    );
    expect(other.where((o) => o.opacity < 1), isEmpty);
    final widths = [
      for (final c in tester.widgetList<Container>(
        find.descendant(
          of: find.byKey(const ValueKey('award-team-0')),
          matching: find.byType(Container),
        ),
      ))
        if (c.decoration case BoxDecoration(border: Border(:final top)))
          top.width,
    ];
    expect(widths.reduce((a, b) => a > b ? a : b), greaterThanOrEqualTo(5));
  });

  testWidgets('with big text on a small phone the promo words are whole', (
    tester,
  ) async {
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    // The app's own letters: the test font's squares are far wider.
    await tester.runAsync(loadAppFonts);
    await pumpApp(tester, size: const Size(640, 360));
    final cut = [
      for (final p in tester.renderObjectList<RenderParagraph>(
        find.byType(RichText),
      ))
        if (p.didExceedMaxLines) p.text.toPlainText(),
    ];
    expect(cut, isEmpty);
  });
}
