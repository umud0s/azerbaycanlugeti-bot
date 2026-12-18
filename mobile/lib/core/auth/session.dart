import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../api/api_client.dart';

class User {
  const User({required this.id, required this.name, this.email});
  final String id;
  final String name;
  final String? email;
  Map<String, dynamic> toJson() => {'id': id, 'name': name, 'email': email};
  factory User.fromJson(Map<String, dynamic> j) => User(id: j['id'] as String, name: (j['name'] ?? '') as String, email: j['email'] as String?);
}

enum SessionStatus { loading, signedOut, signedIn }

class SessionState {
  const SessionState(this.status, [this.user]);
  final SessionStatus status;
  final User? user;
}

class SecureTokenStore implements TokenStore {
  SecureTokenStore([FlutterSecureStorage? s]) : _s = s ?? const FlutterSecureStorage();
  final FlutterSecureStorage _s;
  @override
  Future<Tokens?> read() async {
    final a = await _s.read(key: 'access');
    final r = await _s.read(key: 'refresh');
    final e = await _s.read(key: 'expires');
    if (a == null || r == null || e == null) return null;
    return Tokens(access: a, accessExpiresAt: int.tryParse(e) ?? 0, refresh: r);
  }

  @override
  Future<void> write(Tokens t) async {
    await _s.write(key: 'access', value: t.access);
    await _s.write(key: 'refresh', value: t.refresh);
    await _s.write(key: 'expires', value: t.accessExpiresAt.toString());
  }

  @override
  Future<void> clear() async {
    for (final k in ['access', 'refresh', 'expires', 'user']) {
      await _s.delete(key: k);
    }
  }

  Future<void> writeUser(User u) => _s.write(key: 'user', value: jsonEncode(u.toJson()));
  Future<User?> readUser() async {
    final raw = await _s.read(key: 'user');
    if (raw == null) return null;
    try {
      return User.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }
}

final tokenStoreProvider = Provider<TokenStore>((_) => SecureTokenStore());

final apiProvider = Provider<ApiClient>((ref) {
  return ApiClient(store: ref.watch(tokenStoreProvider), onSignedOut: () => ref.read(sessionProvider.notifier).expired());
});

/// Who is signed in. Tokens stay in secure storage; the screen state lives here.
class SessionController extends Notifier<SessionState> {
  @override
  SessionState build() {
    Future.microtask(restore);
    return const SessionState(SessionStatus.loading);
  }

  TokenStore get _store => ref.read(tokenStoreProvider);

  Map<String, dynamic> get _device => {'name': 'Beynim', 'platform': defaultTargetPlatform.name};

  Future<void> restore() async {
    final t = await _store.read();
    if (t == null) {
      state = const SessionState(SessionStatus.signedOut);
      return;
    }
    final s = _store;
    final u = s is SecureTokenStore ? await s.readUser() : null;
    state = SessionState(SessionStatus.signedIn, u ?? const User(id: '', name: ''));
  }

  Future<void> signIn(String email, String password, {String? code}) =>
      _enter('/api/mobile/login', {'email': email, 'password': password, if (code != null && code.isNotEmpty) 'code': code, 'device': _device});

  Future<void> signUp(String name, String email, String password) =>
      _enter('/api/mobile/register', {'name': name, 'email': email, 'password': password, 'device': _device});

  Future<void> _enter(String path, Map<String, dynamic> body) async {
    final r = await ref.read(apiProvider).open(path, body);
    final u = User.fromJson(r['user'] as Map<String, dynamic>);
    await _store.write(Tokens(access: r['accessToken'] as String, accessExpiresAt: (r['accessExpiresAt'] as num).toInt(), refresh: r['refreshToken'] as String));
    final s = _store;
    if (s is SecureTokenStore) await s.writeUser(u);
    state = SessionState(SessionStatus.signedIn, u);
  }

  Future<void> signOut() async {
    final t = await _store.read();
    if (t != null) {
      try {
        await ref.read(apiProvider).post('/api/mobile/logout', {'refreshToken': t.refresh});
      } catch (_) {/* signing out locally is enough */}
    }
    await _store.clear();
    state = const SessionState(SessionStatus.signedOut);
  }

  /// The server rejected the refresh token: the device was removed or the session expired.
  void expired() => state = const SessionState(SessionStatus.signedOut);
}

final sessionProvider = NotifierProvider<SessionController, SessionState>(SessionController.new);
