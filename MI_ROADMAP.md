# MI — Product roadmap and feature backlog

This file is the source of truth for the MI couple app. Do not silently drop planned features. Keep unfinished items here until implemented, tested, and checked off. MI is intended for exactly two partners: Mano and Iman. Preserve the surprise: do not ask Iman to register or test before Mano says the app is ready.

## Engineering rules
- Build on `mi-next-build`; do not change production `main` until Mano approves a verified release.
- A UI is not a completed feature. Completion requires implementation, security review, and testing.
- Clearly label local-only features; never imply data syncs between phones unless it does.
- Secure pair membership before enabling shared chat, memories, pet state, or world state.
- Protect private content from unpaired accounts with reviewed Firestore rules and trusted server-side code where needed.
- Use controlled test accounts where possible. Final two-person testing can wait until Mano reveals the surprise.

## Phase 1 — Foundation and pairing
- [ ] Review and test authentication, sessions, and error states.
- [ ] Secure one-time invite creation, expiry, redemption, and race-condition protection.
- [ ] Enforce exactly two distinct members; prevent silent re-pairing.
- [ ] Safe leave/unpair flow and data-retention behavior.
- [ ] Profiles: display name, avatar, shared-space title, settings.
- [ ] Review and test Firestore rules before deployment.

## Phase 2 — Shared communication
- [ ] Real-time private text chat for paired accounts.
- [ ] Timestamps, delivery/read state, pagination.
- [ ] Image sharing with secure Storage paths, file limits, and access checks.
- [ ] Message deletion and retention rules.
- [ ] Notifications with permission prompts and privacy-friendly previews.

## Phase 3 — Memories
- [ ] Shared cloud memories visible only to the paired members.
- [ ] Add, edit, delete memories: title, date, text, optional photo.
- [ ] Secure photo upload, previews, progress, and failure recovery.
- [ ] Timeline/calendar, search, and filters.
- [ ] Keep the existing local-only journal until shared storage is ready and migration is safe. Never imply local entries are shared.

## Phase 4 — Games
- [ ] Couple questions.
- [ ] Truth or dare.
- [ ] This-or-that choices.
- [ ] Compatibility quiz with transparent scoring.
- [ ] Riddles and puzzles.
- [ ] Daily challenge and optional streaks.
- [ ] Turn-based game state synchronized between both accounts.
- [ ] Scores, history, replay.
- [ ] Test reconnects, duplicate taps, and simultaneous actions.

## Phase 5 — Shared world and avatars
- [ ] Shared room/home customizable by both partners.
- [ ] Furniture, decorations, colors, unlockable items.
- [ ] Persist and synchronize room state.
- [ ] Customizable 3D avatars for each partner: face, skin tone, hair, outfit, shoes, and accessories.
- [ ] Avatar movement and interactions: walk, run, jump, sit, wave, dance, and friendly emotes.
- [ ] Shared 3D starter island with a small home, garden, beach, and discoverable spots.
- [ ] Both partners can see each other's avatar and movement in the same shared session.
- [ ] Persist avatar appearance and world state securely for the paired accounts.
- [ ] Mobile-first graphics quality settings, touch controls, loading optimization, and a graceful 2D/low-graphics fallback for devices that cannot run the 3D scene smoothly.
- [ ] Expand the world gradually only after the starter island performs reliably on Android phones.
- [ ] Visits, activities, and shared milestones.

## Phase 6 — Shared pet
- [ ] Choose and name a shared pet.
- [ ] Feeding, water, play, cleaning, and care interactions.
- [ ] Pet mood, energy, fictional game status, and growth stages.
- [ ] Shared care actions and synchronized pet state.
- [ ] Gentle reminders and rewards; no punitive mechanics.
- [ ] Test concurrent actions and offline/reconnect behavior.

## Phase 7 — Polish and release
- [ ] Responsive Arabic RTL interface and optional language settings.
- [ ] Accessibility, loading/empty/error states, low-bandwidth handling.
- [ ] PWA installability, app icon, splash screen, offline shell.
- [ ] Privacy/security review and data export/deletion controls.
- [ ] End-to-end testing on two Android phones and supported browsers.
- [ ] Verify backup/recovery and deployment before sharing with Iman.
- [ ] Final surprise-ready checklist approved by Mano.

## Current status (2026-12-28)
- [x] Firebase email/password sign-up and sign-in UI exists in development.
- [x] Basic couple game modes and local prompts exist.
- [x] Local-only memory journal exists.
- [x] No-account preview mode added on `mi-next-build`; preview games run locally, preview memories are session-only, and pairing actions are blocked. Browser verification remains pending.
- [ ] Pairing is not verified end-to-end; invite implementation and rules need review/testing.
- [ ] Chat, shared cloud memories, photo uploads, shared world, and shared pet are not implemented.
- [ ] Games are not synchronized between two accounts.
- [x] First local 3D island prototype module and preview controls added on `mi-next-build` (avatar movement, basic actions, outfit/hair color selection).
- [ ] Verify the 3D scene in a real Android browser, check performance and module loading, and fix any issues before exposing it in the preview site.
- [ ] Add mature semi-realistic avatar details, richer customization, and second-partner presence with secure real-time synchronization.
- [x] Integrate two remotely hosted rigged Rocketbox GLB partner models into the development preview, with idle/action animation support and sequential loading; real Android browser testing is still pending.
- [ ] Verify remote GLB CORS/loading, actual clip names, character scale/orientation, memory use, and performance on the user's Android phone.
- [ ] Replace remote prototype model hosting with optimized, version-pinned MI assets and retain required Microsoft/Rocketbox attribution before release.
- [ ] Production deployment is not approved.

Update status only after checking actual code and test results.
