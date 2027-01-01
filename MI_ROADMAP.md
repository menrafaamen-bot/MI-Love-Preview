# MI — Roadmap and implementation status

## Product direction
MI is a private couples app for exactly two partners. The current product is a polished 2D mobile-first experience with many activities and substantial content inside each feature.

**Out of scope for this build:** open world, island, house, rooms, furniture, and 3D roaming avatars. Do not reintroduce them unless Mano explicitly asks.

Preserve the surprise for Iman: do not invite her to register or test until Mano says the app is ready.

## Engineering rules
- Work only on the `mi-couples-app` branch for this product direction; do not change production `main`.
- Never describe a visible control as complete unless its action is implemented and tested.
- Label local-only content clearly. Login or pairing alone does not mean data syncs.
- Protect all couple content with Firestore rules that verify membership in exactly the paired couple.
- Do not deploy new Firestore rules or production builds without verified tests and explicit approval.
- Keep the interface Arabic RTL, mature, responsive, and usable on Android.

## Phase 1 — Account and pairing foundation
- [x] Build the first 2D MI app shell without 3D world or home.
- [x] Add Firebase email/password account creation and sign-in UI.
- [x] Add password reset flow.
- [x] Add one-time 12-character invite generation with a 24-hour expiry.
- [x] Add atomic invite redemption and couple-document creation using a Firestore transaction.
- [x] Keep invite generation private; no automatic invitation is sent.
- [x] Run JavaScript syntax validation and mobile browser interaction smoke tests on the current branch (GitHub Actions run 53058425174 passed). Firebase Auth and Firestore rules still require separate live-project verification.
- [ ] Verify invite expiry, same-account rejection, duplicate redemption, and concurrent redemption with two controlled test accounts.
- [ ] Prevent a user who is already paired from creating or joining another couple (client-side guard and two additional Firestore rule tests committed; latest CI verification pending).
- [ ] Add account deletion and explicit data-retention flows.

## Phase 2 — Shared cloud data
- [x] Add strict Firestore rule definitions for one-couple-per-account and member-only shared state (not yet deployed).
- [x] Implement Firestore real-time shared-state listener and debounced writes in the app code.
- [ ] Deploy and live-test strict Firestore rules for couple-owned content.
- [ ] Shared real-time chat with message ordering, pagination, and safe deletion.
- [x] Shared-state transport covers memories, wishlist, letters, events, moods, challenges, and game sessions through one couple-scoped document.
- [ ] Live-test shared memories with create, edit, delete, search, and date filters on two accounts.
- [ ] Shared wishlist, dates, calendar events, moods, and challenge progress.
- [ ] Offline state, reconnect handling, and duplicate-write protection.
- [ ] Optional image sharing through private Storage paths with size/type limits.

## Phase 3 — Games and activities
- [x] Add eight initial game packs: this-or-that, partner knowledge, truth-or-dare, compatibility, what-if, memory challenge, sentence completion, and scenario choices.
- [x] Add four question categories with 22 questions each.
- [x] Add 20 date ideas, 20 daily challenges, and 13 letter starters.
- [x] Add local memories, wishlist, mood check-ins, calendar, and random activity picker.
- [x] Add turn-based two-player answer entry for each game prompt, with separate answer fields and saved completed local game sessions.
- [ ] Add answer choices, scoring where appropriate, and replay.
- [ ] Add riddles, word games, memory games, and cooperative challenges with real interaction logic.
- [x] Add code path to synchronize saved game sessions through the couple-scoped shared state.
- [ ] Verify synchronized game rounds on two accounts.
- [ ] Test reconnects, simultaneous actions, and duplicate taps.

## Phase 4 — Personalization and polish
- [ ] Couple profiles, display names, avatars, theme choices, and shared title.
- [ ] Search and filters across memories and activities.
- [ ] Notifications with explicit permission and privacy-safe previews.
- [ ] PWA installability, app icon, splash screen, and offline shell.
- [ ] Accessibility, loading/empty/error states, and low-bandwidth handling.
- [ ] Export and delete personal/shared data.

## Release checklist
- [x] Automated browser tests pass on mobile viewport (GitHub Actions run 53058425174).
- [ ] Two-account end-to-end tests pass on two Android phones.
- [ ] Firestore rules reviewed and deployed intentionally.
- [ ] No misleading local-only/synced labels.
- [ ] Production deployment approved by Mano.
- [ ] Iman is invited only after Mano confirms the surprise is ready.

## Current verified status
- Removed the obsolete Babylon/3D prototype source files, related legacy visual workflows, and their unused asset-credit files from this branch. The branch now contains only the 2D couples app, its Firebase rules, roadmap, and the active mobile-check workflow.
- Initial 2D app shell, expanded activity library, Firebase account UI, password recovery, and invite-pairing UI are committed on `mi-couples-app`.
- Pairing writes use the existing invite/couples document shape and transaction pattern.
- Game rounds support two local player turns and save completed answer sessions; the app now includes a Firestore shared-state sync path for paired accounts, but live two-phone sync has not yet been verified.
- Local memories, wishlist, letters, moods, calendar, and game progress are not yet synchronized between phones.
- JavaScript validation and mobile browser smoke test passed in GitHub Actions run 53058425174. This does not verify live Firebase account flows or two-phone synchronization.
- No production deployment or Firestore rules deployment is claimed. The current shared-sync and pairing-rule changes require live Firebase testing before release.
