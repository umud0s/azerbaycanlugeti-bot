import 'dart:async';

import 'package:dio/dio.dart';

/// Server address. Override with `--dart-define=API_BASE=https://…` for tests and staging.
const apiBase = String.fromEnvironment('API_BASE', defaultValue: 'https://baygus.online');

/// An error answered by the server (or a network failure when [status] is null). [code] is the server's machine code, e.g. `BAD_CODE`.
class ApiException implements Exception {
  const ApiException(this.code, {this.status});
  final String code;
  final int? status;
  @override
  String toString() => 'ApiException($status, $code)';
}

class Tokens {
  const Tokens({required this.access, required this.accessExpiresAt, required this.refresh});
  final String access;
  final int accessExpiresAt; // epoch ms
  final String refresh;
}

/// Where tokens live. Production: secure storage. Tests: memory.
abstract class TokenStore {
  Future<Tokens?> read();
  Future<void> write(Tokens tokens);
  Future<void> clear();
}

class MemoryTokenStore implements TokenStore {
  Tokens? _t;
  @override
  Future<Tokens?> read() async => _t;
  @override
  Future<void> write(Tokens tokens) async => _t = tokens;
  @override
  Future<void> clear() async => _t = null;
}

/// HTTP client for the Beynim server: Bearer access token, automatic refresh (one at a time), one retry after a 401.
class ApiClient {
  ApiClient({required this.store, Dio? dio, this.onSignedOut}) : _dio = dio ?? Dio(BaseOptions(baseUrl: apiBase, connectTimeout: const Duration(seconds: 15), receiveTimeout: const Duration(seconds: 30), validateStatus: (_) => true));

  final TokenStore store;
  final void Function()? onSignedOut;
  final Dio _dio;
  Future<Tokens?>? _refreshing;

  /// Calls an endpoint that needs no sign-in (login, register, refresh).
  Future<Map<String, dynamic>> open(String path, Map<String, dynamic> body) async {
    final r = await _send('POST', path, body, null);
    return (r ?? <String, dynamic>{}) as Map<String, dynamic>;
  }

  Future<dynamic> get(String path) => request('GET', path);
  Future<dynamic> post(String path, [Object? body]) => request('POST', path, body);
  Future<dynamic> patch(String path, Object body) => request('PATCH', path, body);
  Future<dynamic> put(String path, Object body) => request('PUT', path, body);
  Future<dynamic> delete(String path) => request('DELETE', path);

  Future<dynamic> request(String method, String path, [Object? body]) async {
    var tokens = await store.read();
    if (tokens == null) throw const ApiException('UNAUTHORIZED', status: 401);
    if (tokens.accessExpiresAt - DateTime.now().millisecondsSinceEpoch < 30000) tokens = await _refresh(tokens) ?? tokens;
    try {
      return await _send(method, path, body, tokens.access);
    } on ApiException catch (e) {
      if (e.status != 401) rethrow;
      final fresh = await _refresh(tokens);
      if (fresh == null) rethrow;
      return _send(method, path, body, fresh.access);
    }
  }

  Future<Tokens?> _refresh(Tokens current) {
    return _refreshing ??= () async {
      try {
        final r = await _send('POST', '/api/mobile/refresh', {'refreshToken': current.refresh}, null) as Map<String, dynamic>;
        final t = Tokens(access: r['accessToken'] as String, accessExpiresAt: (r['accessExpiresAt'] as num).toInt(), refresh: r['refreshToken'] as String);
        await store.write(t);
        return t;
      } on ApiException catch (e) {
        if (e.status == 401) {
          await store.clear();
          onSignedOut?.call();
        }
        return null;
      } finally {
        _refreshing = null;
      }
    }();
  }

  Future<dynamic> _send(String method, String path, Object? body, String? access) async {
    final Response<dynamic> r;
    try {
      r = await _dio.request<dynamic>(path, data: body, options: Options(method: method, headers: {if (access != null) 'Authorization': 'Bearer $access'}));
    } on DioException catch (_) {
      throw const ApiException('NETWORK');
    }
    final status = r.statusCode ?? 0;
    if (status >= 200 && status < 300) return r.data is String && (r.data as String).isEmpty ? null : r.data;
    final data = r.data;
    final code = data is Map && data['error'] is String ? data['error'] as String : 'HTTP_$status';
    throw ApiException(code, status: status);
  }
}
