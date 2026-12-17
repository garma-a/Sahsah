import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/question_screen.dart';
import 'package:sahsah_mobile/features/game/ui/fit_text.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'resume_test.dart' show board;
import 'screen_reader_test.dart' show pickBoard, press;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';
import 'tap_targets_test.dart' show loadAppFonts;

/// The question has the whole screen until the host shows the answer; then
/// the red "who won" bar comes in under it.
void main() {
  // Found in review: a quote mark, an emoji or an English name at the start
  // turned an Arabic question left to right, even in Arabic mode.
  test('any Arabic in it reads from the right; none, the screen decides', () {
    for (final words in [
      'سؤال عادي؟',
      '“الحياة حلوة” مين قال الجملة دي؟',
      'Netflix عرضت المسلسل ده سنة كام؟',
      '🎬 الفيلم ده نزل سنة كام؟',
    ]) {
      expect(scriptDirection(words), TextDirection.rtl, reason: words);
    }
    for (final words in ['Who sang it?', '“Hello” – who said it?', '1990']) {
      expect(scriptDirection(words), isNull, reason: words);
    }
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  const phone = Size(892, 412);
  const camera = 50.0;
  final card = find.byKey(const ValueKey('question-card'));
  final bar = find.byKey(const ValueKey('award-bar'));

  Future<void> openQuestion(WidgetTester tester, Size size) async {
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    // A camera hole on the left side, as on most phones held sideways.
    tester.view.padding = const FakeViewPadding(left: camera * 2);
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
    await press(tester, RegExp('باقي ٦ أسئلة'));
    await press(tester, RegExp('^سؤال ١،'));
  }

  Future<void> reveal(WidgetTester tester) async {
    await tester.tap(find.text('إظهار الإجابة'));
    // The server's answer, then the first frame with it.
    for (var i = 0; i < 20 && bar.evaluate().isEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 1));
    }
  }

  testWidgets('the card has the screen, then makes room for the red bar', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await openQuestion(tester, phone);
    expect(bar, findsNothing);
    expect(find.byKey(const ValueKey('award-team-0')), findsNothing);
    final whole = tester.getRect(card);
    expect(whole.left, lessThanOrEqualTo(10));
    expect(whole.top, lessThanOrEqualTo(10));
    expect(whole.right, greaterThanOrEqualTo(phone.width - 10));
    expect(whole.bottom, greaterThanOrEqualTo(phone.height - 14));
    // Nothing to press sits under the camera.
    expect(
      tester.getRect(find.text('إظهار الإجابة')).left,
      greaterThan(camera),
    );

    await reveal(tester);
    await tester.pump(const Duration(milliseconds: 80));
    final moving = tester.getRect(bar);
    final shrinking = tester.getRect(card);
    await settle(tester);
    final still = tester.getRect(bar);
    final settled = tester.getRect(card);
    // It came up from below while the card's edge lifted out of its way.
    expect(moving.top, greaterThan(still.top));
    expect(shrinking.bottom, greaterThan(settled.bottom));
    expect(shrinking.bottom, lessThan(whole.bottom));
    expect(still.bottom, lessThanOrEqualTo(phone.height - 5));
    expect(still.top, greaterThan(settled.bottom));
    for (final key in ['award-team-0', 'award-team-1', 'award-confirm']) {
      final rect = tester.getRect(find.byKey(ValueKey(key)));
      expect(rect.left, greaterThan(camera), reason: key);
      expect(rect.right, lessThan(phone.width), reason: key);
    }

    // Looking at the question again keeps the bar: the points still wait.
    await press(tester, 'ارجع للسؤال');
    expect(tester.getRect(bar), still);
    semantics.dispose();
  });

  testWidgets('with animations off the bar is simply there', (tester) async {
    tester.platformDispatcher.accessibilityFeaturesTestValue =
        const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    final semantics = tester.ensureSemantics();
    await openQuestion(tester, phone);
    await reveal(tester);
    await tester.pump();
    final first = tester.getRect(bar);
    await settle(tester);
    expect(tester.getRect(bar), first);
    semantics.dispose();
  });

  testWidgets('in Franco an Arabic question still reads from the right', (
    tester,
  ) async {
    tester.view.physicalSize = phone * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final server = FakeServer();
    final game = await server.game();
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.en),
        game: game,
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
    await game.openRoom(categoryIds: board, teams: ['Matthew', 'El Ged3an']);
    await game.startGame();
    final navigator = tester.state<NavigatorState>(
      find.byType(Navigator).first,
    );
    const id = 'cat-football-1';
    TextDirection direction(Pattern words) => tester
        .renderObject<RenderParagraph>(find.textContaining(words))
        .textDirection;

    playQuestionOn(navigator, game, id);
    await settle(tester);
    await settle(tester);
    // The screen runs left to right, but the server's words are Arabic.
    expect(Directionality.of(tester.element(card)), TextDirection.ltr);
    expect(direction(RegExp(r'^سؤال \d+ في ')), TextDirection.rtl);
    game.reveal(id);
    await settle(tester);
    await settle(tester);
    expect(direction(RegExp(r'^إجابة \d+ في ')), TextDirection.rtl);
    // Franco words around it keep the screen's direction.
    expect(direction('Erga3 lel so2al'), TextDirection.ltr);
  });

  for (final (name, lang, text) in [
    ('Arabic', Lang.ar, 1.0),
    ('Franco', Lang.en, 1.0),
    ('large text', Lang.ar, 1.5),
  ]) {
    // Any overflow fails: the timer and "show the answer" used to run off
    // the card on the smallest phones.
    testWidgets('every kind of question fits a small phone: $name', (
      tester,
    ) async {
      tester.view.physicalSize = phone * 2;
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.runAsync(loadAppFonts);
      final server = FakeServer();
      final game = await server.game();
      await tester.pumpWidget(
        SahsahApp(
          api: server.api,
          lang: LangController(lang),
          game: game,
          sound: SoundController(backend: FakeSound()),
        ),
      );
      await settle(tester);
      await game.openRoom(categoryIds: board, teams: ['النسور', 'الجدعان']);
      await game.startGame();
      tester.view.physicalSize = const Size(640, 360) * 2;
      tester.view.padding = const FakeViewPadding(left: camera * 2);
      tester.platformDispatcher.textScaleFactorTestValue = text;
      await settle(tester);
      final navigator = tester.state<NavigatorState>(
        find.byType(Navigator).first,
      );
      for (final id in [
        'cat-football-1', // words only
        'cat-90s-0', // a picture
        'cat-90s-3', // its colour
        'cat-90s-4', // blurred, in three steps
        'cat-emoji-2', // memory
        'cat-emoji-4', // clues
        'cat-places-0', // a sound
        'cat-places-4', // acting
      ]) {
        playQuestionOn(navigator, game, id);
        await settle(tester);
        await settle(tester);
        if (id == 'cat-emoji-4') game.advanceStage(id);
        if (id == 'cat-places-4') game.startActing(id);
        if (id == 'cat-emoji-2') {
          game.showMemory(id);
          await settle(tester);
          game.hideMemory(id);
        }
        await settle(tester);
        expect(bar, findsNothing, reason: id);
        game.reveal(id);
        await settle(tester);
        await settle(tester);
        expect(bar, findsOneWidget, reason: id);
        if (id == 'cat-90s-3') {
          // The colour used to push the answer's words out of the slab.
          final words = find.text('إجابة 4 في نوستالجيا التسعينات');
          expect(tester.getSize(words).height, greaterThanOrEqualTo(18));
        }
        await game.award(id, 0);
        await settle(tester);
        navigator.popUntil((route) => route.isFirst);
        await settle(tester);
      }
    });
  }
}
