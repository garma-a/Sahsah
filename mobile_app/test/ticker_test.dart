import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/data/catalog.dart';
import 'package:sahsah_mobile/features/shell/ticker.dart';

import 'support/fake_api.dart';

void main() {
  test('the strip only says what is true today', () {
    final catalog = CatalogController(fakeApi());
    for (final lang in [LangController(Lang.ar), LangController(Lang.en)]) {
      final words = tickerMessages(
        lang,
        catalog,
        free: true,
      ).join(' ').toLowerCase();
      // The shop isn't open: nothing about paying, prices or wallets.
      for (final promise in [
        'fawry',
        'vodafone',
        'egp',
        'جنيه',
        'فوري',
        'ادفع',
        'edfa3',
      ]) {
        expect(words, isNot(contains(promise)), reason: lang.lang.name);
      }
      expect(words, contains(lang.ar ? 'ببلاش' : 'bebalash'));
      // Not said to be free (or not known yet): no "free".
      final paid = tickerMessages(lang, catalog).join(' ');
      expect(paid.toLowerCase(), isNot(contains('bebalash')));
      expect(paid, isNot(contains('ببلاش')));
    }
  });

  testWidgets('with animations off the strip holds still', (tester) async {
    final catalog = CatalogController(fakeApi());
    await tester.pumpWidget(
      MediaQuery(
        data: const MediaQueryData(disableAnimations: true),
        child: LangScope(
          controller: LangController(Lang.en),
          child: CatalogScope(
            controller: catalog,
            child: const Directionality(
              textDirection: TextDirection.ltr,
              child: Align(alignment: Alignment.topCenter, child: NewsTicker()),
            ),
          ),
        ),
      ),
    );
    await tester.pump();
    final first = tester.getTopLeft(find.textContaining('mahraganat').first);
    await tester.pump(const Duration(seconds: 3));
    expect(tester.getTopLeft(find.textContaining('mahraganat').first), first);
    expect(tester.hasRunningAnimations, isFalse);
  });
}
