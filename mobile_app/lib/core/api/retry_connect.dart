import 'dart:io';

/// Opens one connection, giving up after [limit].
typedef Dial = Future<Socket> Function(Duration limit);

/// Now and then a connection to the server never opens, while a new one
/// opens at once. Installed for the whole app in `main`, so requests, live
/// updates and pictures all give up on a stuck one quickly and try again.
/// Only connecting is repeated: nothing has been sent yet, so no request
/// can reach the server twice.
class RetryConnect extends HttpOverrides {
  /// A healthy connection opens in well under a second. The last try is
  /// longer, for a phone on a slow network. All of them end before a
  /// request's own 15 s limit.
  static const limits = [
    Duration(milliseconds: 1500),
    Duration(milliseconds: 1500),
    Duration(milliseconds: 1500),
    Duration(milliseconds: 1500),
    Duration(seconds: 6),
  ];

  static Future<Socket> connect(Dial dial) async {
    for (final limit in limits.take(limits.length - 1)) {
      try {
        return await dial(limit);
      } on SocketException {
        // Stuck or refused: a new connection is the retry.
      }
    }
    return dial(limits.last);
  }

  /// `WebSocket.connect` hands over a `wss://` address without its port.
  static int portOf(Uri uri) => switch (uri.port) {
    0 =>
      uri.isScheme('https')
          ? HttpClient.defaultHttpsPort
          : HttpClient.defaultHttpPort,
    final port => port,
  };

  @override
  HttpClient createHttpClient(SecurityContext? context) =>
      super.createHttpClient(context)
        ..connectionFactory = (uri, proxyHost, proxyPort) async {
          final host = proxyHost ?? uri.host;
          final port = proxyPort ?? portOf(uri);
          return ConnectionTask.fromSocket(
            connect(
              // Through a proxy the client starts TLS itself.
              (limit) => uri.isScheme('https') && proxyHost == null
                  ? SecureSocket.connect(
                      host,
                      port,
                      context: context,
                      timeout: limit,
                    )
                  : Socket.connect(host, port, timeout: limit),
            ),
            () {},
          );
        };
}
