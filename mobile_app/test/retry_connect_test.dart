import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/io_client.dart';
import 'package:sahsah_mobile/core/api/retry_connect.dart';
import 'package:sahsah_mobile/core/api/sahsah_api.dart';
import 'package:sahsah_mobile/core/api/wire.dart';

void main() {
  late ServerSocket server;
  setUp(() async {
    server = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
  });
  tearDown(() => server.close());

  test('a stuck connection is replaced by a new one', () async {
    final tried = <Duration>[];
    final socket = await RetryConnect.connect((limit) {
      tried.add(limit);
      if (tried.length < RetryConnect.limits.length) {
        throw const SocketException('timed out');
      }
      return Socket.connect(server.address, server.port);
    });
    addTearDown(socket.destroy);
    expect(tried, RetryConnect.limits);
  });

  test('a server that stays away fails, inside a request\'s limit', () async {
    var tries = 0;
    await expectLater(
      RetryConnect.connect((_) async {
        tries++;
        throw const SocketException('timed out');
      }),
      throwsA(isA<SocketException>()),
    );
    expect(tries, RetryConnect.limits.length);
    final total = RetryConnect.limits.reduce((a, b) => a + b);
    expect(total, lessThan(SahsahApi().timeout));
  });

  test('a refused certificate is not tried again', () async {
    var tries = 0;
    await expectLater(
      RetryConnect.connect((_) async {
        tries++;
        throw const HandshakeException('bad certificate');
      }),
      throwsA(isA<HandshakeException>()),
    );
    expect(tries, 1);
  });

  test('an address without a port uses its usual one', () {
    int port(String url, [int? port]) =>
        RetryConnect.portOf(Uri.parse(url).replace(port: port));
    expect(port('https://example.test/', 0), 443);
    expect(port('http://example.test/', 0), 80);
    expect(port('https://example.test/'), 443);
    expect(port('http://example.test:3001/'), 3001);
  });

  test('requests and live updates still work through it', () async {
    final http = HttpServer.listenOn(server);
    http.listen((request) async {
      if (WebSocketTransformer.isUpgradeRequest(request)) {
        (await WebSocketTransformer.upgrade(request)).add('hi');
        return;
      }
      request.response.write(
        jsonEncode({
          'items': [
            {'id': request.uri.path, 'name': 'x', 'publishedPackCount': 1},
          ],
        }),
      );
      await request.response.close();
    });
    addTearDown(() => http.close(force: true));
    final client = RetryConnect().createHttpClient(null);
    addTearDown(() => client.close(force: true));
    final at = '127.0.0.1:${server.port}';

    final categories = await SahsahApi(
      baseUrl: 'http://$at/api',
      client: IOClient(client),
    ).listCategories(ContentLanguage.ar);
    expect(categories.single.id, '/api/v1/categories');

    final socket = await WebSocket.connect('ws://$at/', customClient: client);
    expect(await socket.first, 'hi');
    await socket.close();
  });
}
