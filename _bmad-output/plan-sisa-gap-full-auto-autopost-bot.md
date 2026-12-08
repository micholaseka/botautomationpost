---
title: 'Selesaikan gap full-auto AutoPost Bot'
type: feature
ticket: ''
created: '2026-12-08'
status: built
baseline_revision: 'c62565b38b9d042b74072d6ab6cb1c4a246671c8'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - 'PRD — Sisa Gap Full Auto AutoPost Bot.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Implementasi MVP sudah memiliki posting full-auto, ledger, recovery dasar, verifikasi publish, dan 51 test, tetapi belum memenuhi seluruh gap keamanan, validasi, monitor, modularitas, fixture, coverage, dan dokumentasi pada PRD.

**Approach:** Selesaikan gap sesuai urutan PRD, pertahankan API `AutomationService`, kunci perilaku anti-duplikasi dengan test integrasi, lalu rapikan modul, data bersama, UI, CI, dan dokumentasi.

## Boundaries & Constraints

**Always:** Jangan mengulang item yang berisiko sudah terkirim; jangan menyimpan sesi login plaintext; validasi harus berjalan di main process; gunakan `textContent` untuk data ledger; pertahankan kompatibilitas API publik; status summary harus konsisten dengan total rencana.

**Never:** Anti-detection, scraping lokasi baru, multi-akun, web/mobile app, perubahan strategi lokasi, posting tanpa tindakan pengguna, atau menyembunyikan checkpoint/captcha/login.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| GAP-01 | Listing found | `UNCONFIRMED`, listing page valid and matching | `PUBLISHED`, no retry | Ledger stores found reason |
| GAP-01 | Listing absent | Valid listing page, no matching item | At most one retry | Second absence remains `UNCONFIRMED` |
| GAP-01 | Listing unknown | Invalid or unreadable page | Remains `UNCONFIRMED`, no retry | Ledger stores unknown reason |
| GAP-02 | Crash before publish | `QUEUED`/`FILLING`/`LOCATING` | Resume safely in original order | Preserve run total |
| GAP-02 | Crash during publish | `PUBLISHING` | `UNCONFIRMED` with `CRASH_DURING_PUBLISH`; no auto-resume | Require explicit user inspection |
| GAP-03 | Pause | Active item and queued items | Finish active item, keep next item queued | Pause disabled without active run |
| GAP-04 | Invalid photo | Missing, empty, unsupported, oversized, or invalid file | Reject before browser form | Indonesian error message |
| GAP-05 | Max posts setting | Value below 1 or above 1000 | Clamp to 1 or 1000 and persist | Safe default on read failure |
| GAP-06 | SafeStorage unavailable | Encryption unavailable or fails | Warn renderer; do not persist session | Log no token or cookie |
| GAP-10 | Run monitor | Run updates and finished items | Show status, times, reason, percentage, estimate | Render ledger data as text |
| GAP-12 | Runner failure | Three consecutive UI failures | Persist `UI_CHANGED` and stop unsafe continuation | Keep final statuses consistent |

</frozen-after-approval>

## Code Map

- `desktop/services/automation.js` -- current `AutomationService`, payload validation, publish flow, retry, pause/cancel, monitor events; preserve facade API while extracting responsibilities.
- `desktop/services/run-ledger.js` -- SQLite run/item persistence, recovery candidates, summary, CSV export; extend crash markers, timestamps, reasons, and safe resumability.
- `desktop/services/publish-verifier.js` -- publish evidence and retry gate; add listing-page result classification and matching rules.
- `desktop/services/location-selector.js` -- location ranking and verification; retain pure logic and add fixture-driven coverage.
- `desktop/services/selectors.js` -- existing selector registry; complete Marketplace selector and bilingual text coverage.
- `desktop/main.js` -- IPC boundary, userData paths, SafeStorage wiring, payload trust boundary, settings persistence.
- `desktop/preload.cjs` -- renderer API bridge; expose settings, security status, resume, pause, stop, and monitor channels.
- `desktop/renderer/app.js`, `desktop/renderer/index.html`, `desktop/renderer/styles.css` -- form data, controls, security warning, monitor table, progress and responsive layout.
- `config/marketplace-fields.json` -- shared category/condition source to be added and consumed by main and renderer.
- `test/` -- existing pure/service tests; add location fixture, crash simulation, fake page, payload, pause/resume, SafeStorage, settings, and monitor tests.
- `.github/workflows/release.yml`, `package.json`, `README.md`, `CHANGELOG.md` -- quality gate, release hygiene, user-facing behavior documentation.

## Tasks & Acceptance

**Execution:**
- [x] Harden listing verification, `UNCONFIRMED` retry, ledger reasons, and crash recovery.
- [ ] Add fake-page integration tests for publish found/absent/unknown, crash boundaries, retry cap, summary invariant, and `UI_CHANGED`.
- [x] Complete safe pause, resume, stop, and related UI states.
- [x] Validate photo path, existence, extension, MIME, size, and readable file in renderer and main process.
- [x] Persist clamped `maxPosts` in userData and add UI control.
- [x] Add SafeStorage capability detection, renderer warning, and no-plaintext session behavior.
- [x] Complete monitor timestamps, reasons, percentage, ETA, `UNCONFIRMED` warning, and responsive table.
- [x] Add 100-item location fixture and pure exact-typing/ranking tests; add coverage command and CI gate.
- [ ] Split automation responsibilities while preserving `AutomationService` API and remove inline selectors.
- [x] Centralize Marketplace category/condition data and validate both renderer and service against it.
- [x] Update README, changelog, release artifact naming, and full-auto status/error documentation.

**Acceptance Criteria:**
- WHEN a publish click may have succeeded, the system shall never auto-repeat that item without listing evidence.
- WHEN listing inspection is unknown, the system shall keep `UNCONFIRMED` and perform no retry.
- WHEN recovery finds `PUBLISHING`, the system shall mark `CRASH_DURING_PUBLISH` and exclude it from automatic resume.
- WHEN pause is requested, the system shall finish the active item and leave later items queued.
- WHEN photo validation fails, the system shall reject the batch before browser form interaction.
- WHEN SafeStorage is unavailable, the system shall warn the user and write no plaintext session.
- WHEN a run update arrives, the monitor shall show status, reason, timing, numeric percentage, and remaining estimate.
- WHEN CI runs, tests and configured coverage gates shall fail on regressions.
- WHEN users add a category or condition, one shared data file shall drive renderer and service choices.
- WHEN release documentation is read, statuses and recovery actions shall match actual behavior.

## Implementation Notes

Use existing service and test patterns first. Avoid speculative abstractions. Keep each PRD commit group logically separate where practical, but complete the full workflow in this run.

## Plan Change Log

## Review Triage Log

## Design Notes

Recovery must be conservative: evidence is stronger than absence. A valid listing page may prove absence; an invalid page cannot. Shared field data should remain static JSON to work in both Electron main and renderer without introducing a dependency.

## Verification

**Commands:**
- `npm test` -- expected: all tests pass.
- `npm run coverage` -- expected: configured module thresholds pass.
- `npm run lint` -- expected: no lint errors when script exists.
- `git diff --check` -- expected: no whitespace errors.

**Manual checks:**
- Start a run, pause during cooldown, resume, and verify queued order.
- Disable SafeStorage in a test harness and verify warning plus no plaintext session file.
- Inspect monitor at small window width and verify ledger values render as text.
