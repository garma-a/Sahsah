import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/data/catalog.dart'
    show categoryCount, questionCount;
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'sound_test.dart' show FakeSound;

import 'support/fake_server.dart';

/// Presses a control the way TalkBack or VoiceOver does: by its spoken
/// label, through the semantics tree, never by touching the screen. A
/// control a screen reader can read but not press fails here.
Future<void> press(WidgetTester tester, Pattern label) async {
  // The first match a screen reader can reach (a route under a dialog
  // keeps nodes that are no longer attached).
  final node = find
      .bySemanticsLabel(label)
      .evaluate()
      .map((e) => tester.getSemantics(find.byElementPredicate((x) => x == e)))
      .firstWhere((n) => n.attached);
  final data = node.getSemanticsData();
  expect(
    data.hasAction(SemanticsAction.tap),
    isTrue,
    reason: '"${data.label}" has no tap for screen readers',
  );
  node.owner!.performAction(node.id, SemanticsAction.tap);
  await settle(tester);
}

/// Picks the fake server's six categories in setup, by ear, scrolling each
/// poster into view first (a small screen shows only a few).
Future<void> pickBoard(WidgetTester tester) async {
  final list = find.descendant(
    of: find.byKey(const ValueKey('category-posters')),
    matching: find.byType(Scrollable),
  );
  for (final name in fakeBoardNames) {
    // The shelf is one sideways row, and picking one can scroll it past
    // the next: look from the start each time.
    tester.state<ScrollableState>(list.first).position.jumpTo(0);
    await tester.pump();
    await tester.scrollUntilVisible(
      find.bySemanticsLabel(name),
      120,
      scrollable: list.first,
    );
    await press(tester, name);
  }
}

void main() {
  test('two phrases are read as two sentences, with one stop', () {
    expect(sentences('العب!', '٦ فئات'), 'العب! ٦ فئات');
    expect(sentences('أول مرة تلعبوا؟', 'كده'), 'أول مرة تلعبوا؟ كده');
    expect(sentences('Awel marra?', 'Keda'), 'Awel marra? Keda');
    expect(sentences('كمّلوا', 'الفراعنة ١٠٠'), 'كمّلوا. الفراعنة ١٠٠');
  });

  test('a count on its own says zero in Arabic, digits otherwise', () {
    final ar = LangController(Lang.ar), franco = LangController(Lang.en);
    // A lone Arabic ٠ is a dot a reader can miss.
    expect(ar.count(0), 'صفر');
    expect(ar.count(7), '٧');
    expect(ar.count(1200), '١٢٠٠');
    expect(franco.count(0), '0');
    expect(franco.count(12), '12');
  });

  test('a category count is plural only for 3 to 10, in Franco too', () {
    final franco = LangController(Lang.en);
    expect(categoryCount(franco, 1), '1 fe2a');
    expect(categoryCount(franco, 6), '6 fe2at');
    expect(categoryCount(franco, 19), '19 fe2a');
    expect(categoryCount(LangController(), 19), '١٩ فئة');
  });

  test('a question count says one and two in words, plural for 3 to 10', () {
    final ar = LangController(Lang.ar), franco = LangController(Lang.en);
    expect(questionCount(ar, 1), 'سؤال واحد');
    expect(questionCount(ar, 2), 'سؤالين');
    expect(questionCount(ar, 3), '٣ أسئلة');
    expect(questionCount(ar, 10), '١٠ أسئلة');
    expect(questionCount(ar, 11), '١١ سؤال');
    expect(questionCount(ar, 36), '٣٦ سؤال');
    expect(questionCount(franco, 1), 'so2al wa7ed');
    expect(questionCount(franco, 2), 'so2aleen');
    expect(questionCount(franco, 6), '6 as2ela');
    expect(questionCount(franco, 36), '36 so2al');
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('a screen reader can play a whole turn', (tester) async {
    final semantics = tester.ensureSemantics();
    tester.view.physicalSize = const Size(892 * 3, 412 * 3); // landscape phone
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final lang = LangController(Lang.ar);
    final server = FakeServer();
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: lang,
        game: await server.game(),
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);

    // The header's language switch.
    await press(tester, 'Switch to Franco');
    expect(lang.ar, isFalse);
    await press(tester, 'غيّر للعربي');
    expect(lang.ar, isTrue);

    // A title that ends a sentence isn't read with a second stop.
    expect(find.bySemanticsLabel(RegExp(r'^العب. ')), findsOneWidget);
    expect(find.bySemanticsLabel(RegExp(r'[!?؟]\.')), findsNothing);

    // Setup: posters can be picked and unpicked by ear.
    await press(tester, RegExp(r'^العب. '));
    // The picking step has the language switch too.
    await press(tester, 'Switch to Franco');
    expect(find.text('Ekhtaro 6 fe2at'), findsOneWidget);
    await press(tester, 'غيّر للعربي');
    expect(find.text('اختاروا ٦ فئات'), findsOneWidget);
    await pickBoard(tester);
    expect(find.text('٦/٦'), findsOneWidget);
    await press(tester, 'موسيقى مصرية');
    expect(find.text('٥/٦'), findsOneWidget);
    await press(tester, 'موسيقى مصرية');
    expect(find.text('٦/٦'), findsOneWidget);
    await press(tester, 'التالي');
    await press(tester, 'افتح الغرفة');
    // The lobby: no players joined, so the game starts at once.
    await press(tester, 'ابدأ اللعبة');

    // The scores are read as the cards show them, not as "0".
    expect(
      find.bySemanticsLabel(RegExp('^الفراعنة: صفر نقطة')),
      findsOneWidget,
    );
    expect(find.bySemanticsLabel(RegExp(r': 0 ')), findsNothing);

    // Board → a category → a question.
    await press(tester, RegExp('باقي ٦ أسئلة'));
    expect(find.text('اختار دي'), findsOneWidget);
    await press(tester, RegExp('^سؤال ١،'));
    expect(find.text('إظهار الإجابة'), findsOneWidget);

    // Back from a question asks who took the points; answer it by ear.
    // The next team picks afresh, and its round back button lets go.
    await press(tester, 'رجوع');
    expect(find.text('قبل ما ترجعوا… مين خد النقط؟'), findsOneWidget);
    await press(tester, RegExp('^الفراعنة'));
    expect(find.text('اختار دي'), findsNothing);
    await press(tester, RegExp('باقي ٥ أسئلة'));
    expect(find.text('اختار دي'), findsOneWidget);
    await press(tester, 'رجوع للوحة');
    expect(find.text('اختار دي'), findsNothing);

    semantics.dispose();
  });

  testWidgets('the shop says which pack each button buys', (tester) async {
    final semantics = tester.ensureSemantics();
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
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
    await press(tester, RegExp(r'المتجر$'));

    // Three buttons, three different things, none just "buy".
    expect(find.bySemanticsLabel('اشتري'), findsNothing);
    for (final label in [
      // The server's prices, its 10% off five included.
      'اشتري لعبة واحدة، ١٢٠ جنيه',
      'اشتري ٢ ألعاب، ٢٤٠ جنيه',
      'اشتري ٥ ألعاب، ٥٤٠ جنيه',
    ]) {
      final node = tester.getSemantics(find.bySemanticsLabel(label));
      expect(
        node.getSemanticsData().hasAction(SemanticsAction.tap),
        isTrue,
        reason: label,
      );
    }

    // The buy button says buying isn't open yet, and where it will be.
    expect(
      find.bySemanticsLabel('الشراء من Google Play قريبًا'),
      findsOneWidget,
    );
    semantics.dispose();
  });
}
