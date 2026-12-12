import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sahsah_mobile/core/api/sahsah_api.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/data/catalog.dart';
import 'package:sahsah_mobile/data/promos.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fake_api.dart';

SahsahApi offlineApi() => SahsahApi(
  baseUrl: 'http://api.test/api',
  client: MockClient((_) async => throw http.ClientException('off')),
);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('a host who has played no longer gets the first-timer promo', () {
    final lang = LangController(Lang.ar);
    final catalog = CatalogController(fakeApi());
    ids({bool returning = false}) => [
      for (final p in homePromos(
        lang,
        catalog,
        free: true,
        returning: returning,
      ))
        p.id,
    ];
    expect(ids(), contains('how-to'));
    expect(ids(returning: true), isNot(contains('how-to')));
    // Not known to be free, and nothing new to show: how-to stays rather than an
    // empty slideshow.
    expect(homePromos(lang, catalog, returning: true).map((p) => p.id), [
      'how-to',
    ]);
  });

  test('groups the server catalogue by section, unsectioned last', () async {
    final catalog = CatalogController(fakeApi());
    await catalog.load(ContentLanguage.ar);

    expect(catalog.status, CatalogStatus.ready);
    expect(catalog.categories, hasLength(fakeCategories.length));
    expect(
      [for (final s in catalog.shelves) s.name],
      ['باقات تجريبية', 'كلاسيكيات', null],
    );
    expect(catalog.byId('cat-soon')!.playable, isFalse);
  });

  test('with no saved copy and no server, says why', () async {
    final catalog = CatalogController(offlineApi());
    await catalog.load(ContentLanguage.ar);

    expect(catalog.status, CatalogStatus.error);
    expect(catalog.error!.code, 'NETWORK');
  });

  test('retry after a failure loads the catalogue', () async {
    var online = false;
    final catalog = CatalogController(
      fakeApi(
        handler: (_) async => online ? null : throw http.ClientException('off'),
      ),
    );
    await catalog.load(ContentLanguage.ar);
    expect(catalog.status, CatalogStatus.error);

    online = true;
    await catalog.retry();
    expect(catalog.status, CatalogStatus.ready);
    expect(catalog.error, isNull);
  });

  test('the saved copy shows offline; the server copy is saved', () async {
    final prefs = await SharedPreferences.getInstance();
    await CatalogController(fakeApi(), prefs).load(ContentLanguage.ar);
    expect(prefs.getString('sahsah.catalog.ar'), isNotNull);

    final offline = CatalogController(offlineApi(), prefs);
    await offline.load(ContentLanguage.ar);
    expect(offline.status, CatalogStatus.ready);
    expect(offline.categories, hasLength(fakeCategories.length));
  });

  test('a language switch asks for that language, once', () async {
    final languages = <String?>[];
    final catalog = CatalogController(
      fakeApi(
        handler: (request) async {
          if (request.url.path.endsWith('/categories')) {
            languages.add(request.url.queryParameters['language']);
          }
          return null;
        },
      ),
    );
    await catalog.load(ContentLanguage.ar);
    await catalog.load(ContentLanguage.ar);
    await catalog.load(ContentLanguage.franco);

    expect(languages, ['ar', 'franco']);
  });

  test('staff posters are asked for again when the first try got no '
      'answer', () async {
    var asked = 0;
    final catalog = CatalogController(
      fakeApi(
        handler: (request) async {
          if (!request.url.path.endsWith('/promo-posters')) return null;
          if (++asked == 1) throw http.ClientException('dropped');
          return http.Response(
            '{"items":[{"id":"p","title":"t","body":"b",'
            '"imageUrl":"https://pics.test/p.jpg"}]}',
            200,
          );
        },
      ),
    );
    await catalog.load(ContentLanguage.ar);
    await pumpEventQueue();
    expect(asked, 2);
    expect(catalog.promoPosters.single.id, 'p');
  });

  test('a late answer never replaces a newer one', () async {
    final catalog = CatalogController(
      SahsahApi(
        baseUrl: 'http://api.test/api',
        client: MockClient((request) async {
          if (!request.url.path.endsWith('/categories')) {
            return http.Response('', 404);
          }
          final language = request.url.queryParameters['language']!;
          // The Arabic answer arrives after the Franco one.
          if (language == 'ar') {
            await Future<void>.delayed(const Duration(milliseconds: 20));
          }
          return http.Response.bytes(
            utf8.encode(
              jsonEncode({
                'items': [
                  {
                    'id': 'x',
                    'name': language == 'ar' ? 'عربي' : 'Franco',
                    'publishedPackCount': 1,
                  },
                ],
              }),
            ),
            200,
          );
        }),
      ),
    );
    final first = catalog.load(ContentLanguage.ar);
    await catalog.load(ContentLanguage.franco);
    await first;

    expect(catalog.byId('x')!.name, 'Franco');
  });
}
