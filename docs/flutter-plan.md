# Beynim: Flutter mobile app, working plan

Rules agreed with the owner
- All identifiers, file names, class names, routes and API field names are English. User-facing text is Azerbaijani (kept in one `strings` layer so it can be translated later).
- Step by step. Before any screen is coded, its design is shown to the owner and approved. Only then code is written.
- The Flutter app is a client of the existing Fastify API (`personal-agent/`). Nothing is rewritten on the server except what mobile needs.
- Secrets are typed only inside the app's Settings page, never in chat. The owner pays for every service and store fee.

Stack (kept small on purpose)
- Flutter stable, Dart 3, Material 3 with a custom teal theme ("Calm sea").
- State: Riverpod (no code generation). Routing: go_router. HTTP: dio. Tokens: flutter_secure_storage.
- Folder layout: `mobile/lib/{core,features/<feature>/{data,domain,ui}}`. Tests: flutter_test + a fake API.

Steps
0. Foundation: install SDK, create `mobile/` (package `app.beynim.agent`), lint rules, CI-less local checks (`flutter analyze`, `flutter test`), web build for screenshots.
1. Design system: colors, type, spacing, glass cards, bottom navigation with centre "+" button, empty/error/loading states. **Owner approves.**
2. Server: mobile sessions (Bearer access token + refresh token, device list, revoke), CORS not needed for native. Tests.
3. Auth screens: sign in, sign up, 2FA code, secure token storage, auto logout on 401. **Design approved first.**
4. Today screen: balance, "can spend today", tasks, medications, hot contacts with swipe actions. **Design approved first.**
5. Generic list/form engine (Dart version of the web "spec" idea) so ~30 list screens are declared, not hand-written.
6. Work, Finance, Personal sections on top of the engine; custom screens only where needed (trip planner, travel assistant).
7. Native extras: push (FCM), biometric lock, share, offline cache of Today.
8. Security levels 2, 3, 4 (data protection, account recovery, legal/audit) on server and app, interleaved with the steps above.
9. Android release: signing (owner-held keys), store listing, privacy policy, data-safety form, internal testing track.

Status log
- Step 0: done (Flutter 3.50.3, `mobile/`, applicationId app.beynim.agent, az+en via gen-l10n).
- Step 1: done, design approved by the owner (az + en, same icons as web).
- Extra approved by owner: Google sign-in and TOTP 2FA in the auth step (step 3); needs a Google OAuth client id created by the owner.
- Step 2: done on the server (`POST /api/mobile/{login,register,google,refresh,logout}`, device list/revoke, Google ID-token verification, 2FA kept in mobile login, refresh rotation with reuse detection). Needs `GOOGLE_CLIENT_IDS` in `.env` once the owner creates the OAuth client.
- Tooling: Flutter 3.50.3 and the Android SDK are installed in the sandbox (`/opt/sdk`), so debug APKs are built and signature-checked here. Test builds are signed with `mobile/android/app/beynim-dev.keystore` (dev only, SHA-1 CD:10:7D:B0:86:12:FA:34:13:F0:C5:30:B1:4D:0D:0E:BA:9A:00:67). Store releases use `android/key.properties` (never committed).
- Owner tasks are described in `docs/owner-guide.md`. Privacy policy and terms are served at `/privacy` and `/terms` (contact address from `CONTACT_EMAIL`).

### Status: modes and the real server connection (2026-12-18)
- Done: API client (Bearer, automatic refresh, one retry), secure token storage, real sign in / sign up (a code field appears when the account has 2FA), route guard.
- Done: generic list/form engine (`lib/features/engine`), driven by `ListSpec`s; all seven modes' screens (`lib/features/modes/data`): taxi, accountant, doctor, barber, SMM, photo/video. Mode switch keeps data; nav and "+" follow the mode; settings screen with language, modes, sign out.
- Verified: `flutter test` (unit) and `test/live_test.dart` against a real local server (`personal-agent/scripts/dev-mobile-server.ts`), plus a Flutter web build driven in a browser (sign in, modes, lists, forms).
- Not done yet: Google sign-in (needs the Web Client ID), Today with real data, the standard sections (Work, Finance, Personal) on the engine, push, biometric lock, offline cache, release build.
