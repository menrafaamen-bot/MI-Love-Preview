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
- [x] Add one-time 12-character invite generation with a 24-hour expiry.
- [x] Add atomic invite redemption and couple-document creation using a Firestore transaction.
- [x] Keep invite generation private; no automatic invitation is sent.
- [ ] Run browser tests against the current branch and verify Firebase Auth and Firestore rules against the live project.
- [ ] Verify invite expiry, same-account rejection, duplicate redemption, and concurrent redemption with two controlled test accounts.
- [ ] Prevent a user who is already paired from creating or joining another couple.
- [ ] Add clear account recovery, password reset, and account deletion flows.

## Phase 2 — Shared cloud data
- [ ] Deploy and test strict Firestore rules for couple-owned content.
- [ ] Shared real-time chat with message ordering, pagination, and safe deletion.
- [ ] Shared memories with create, edit, delete, search, and date filters.
- [ ] Shared wishlist, dates, calendar events, moods, and challenge progress.
- [ ] Offline state, reconnect handling, and duplicate-write protection.
- [ ] Optional image sharing through private Storage paths with size/type limits.

## Phase 3 — Games and activities
- [x] Add four initial game packs and four question categories.
- [x] Add date ideas, daily challenges, letters, mood check-ins, memories, calendar, wishlist, and random activity picker.
- [ ] Expand each category with a large curated question/activity library.
- [ ] Add interactive answer choices, turn-taking, scoring where appropriate, and replay.
- [ ] Add riddles, word games, memory games, and cooperative challenges.
- [ ] Synchronize game rounds between the two paired accounts.
- [ ] Test reconnects, simultaneous actions, and duplicate taps.

## Phase 4 — Personalization and polish
- [ ] Couple profiles, display names, avatars, theme choices, and shared title.
- [ ] Search and filters across memories and activities.
- [ ] Notifications with explicit permission and privacy-safe previews.
- [ ] PWA installability, app icon, splash screen, and offline shell.
- [ ] Accessibility, loading/empty/error states, and low-bandwidth handling.
- [ ] Export and delete personal/shared data.

## Release checklist
- [ ] Automated browser tests pass on mobile viewport.
- [ ] Two-account end-to-end tests pass on two Android phones.
- [ ] Firestore rules reviewed and deployed intentionally.
- [ ] No misleading local-only/synced labels.
- [ ] Production deployment approved by Mano.
- [ ] Iman is invited only after Mano confirms the surprise is ready.

## Current verified status
- Initial 2D app shell and local activity modules are committed on `mi-couples-app`.
- Firebase account and invite-pairing UI are committed on `mi-couples-app`.
- Pairing writes use the existing invite/couples document shape and transaction pattern.
- Local memories, wishlist, letters, moods, calendar, and game progress are not yet synchronized between phones.
- Browser workflow exists, but a passing run for the latest commits has not yet been observed.
- No production deployment or Firestore rules deployment is claimed.
