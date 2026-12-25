# Admin test review — 2026-12-03

This report reconciles three earlier read-only review tracks against the current assurance ledger and implementation. It records scoped findings, not approval of the entire Admin panel.

## Flow completeness review

**Verdict: useful coverage, incomplete acceptance.** The current ledger includes guarded journeys for catalog → warehouse → Branch sale → Admin invoice → public warranty, customer proposal → Admin processing, and article publication → comment/reply moderation. The final QR lifecycle also exercises key denial/grant, removal, publication mode and expiry through real browser/API/PostgreSQL layers.

Remaining flow gaps identified by the review include the complete Task 7 reconciliation across role setup and all linked records; QR list/sitemap and some cross-surface transitions; Branch stock setup ownership in some journeys; the public moderation submission entry point; and the customer proposal's displayed total/real print behavior. These findings are not closed by the current runs. Tasks 7–8 and the broader Task 4–6 inventory remain partial.

## Harness and cleanup review

**Verdict: guarded ownership is strong, interruption and repeatability evidence remain incomplete.** The reviewed runner provisions a fresh marked PostgreSQL cluster and isolated local services, uses exact worker identities, verifies fixture ownership and removes owned resources. Exact QR blog/category cleanup now verifies identities and absence. The final QR worker `blogqr30` and invoice worker `brinvown04` both completed teardown and artifact/process checks.

During this continuation, guarded QR runs reproduced a server stall. `scripts/admin-e2e/http-access.integration.test.mjs` spawned Next with piped stdout/stderr but left both streams unread. Resuming both streams allowed the same lifecycle to proceed and the final run passed; this fixes the observed harness stall. It does not close the earlier review's broader concerns: interruption recovery still lacks a demonstrated/rehearsed operator procedure, an old `prodrec05` manifest/temp leftover was reported by the prior reviewer and was not inspected or cleaned in this continuation, and no fresh full-suite repeatability/build/CI result exists.

## Test-effectiveness review

**Verdict: several earlier high-risk assertions were repaired; policy and concurrency gaps remain.** The current ledger/source has evidence for invoice branch ownership, QR access/cache transitions, and warehouse deletion with a positive stock row. A focused route test also checks that a zero-quantity warehouse-product row blocks deletion, but that exact zero-row case has not had a guarded DB/browser run. The QR browser test now asserts rendered content after its Suspense stream completes and compares FAQ fields rather than requiring an exact object with hidden `id`/`order` fields.

The user chose to keep Branch invoice client-submitted prices/totals. The existing browser test confirms the current UI value persists, but does not intentionally tamper with the payload. This policy accepts that API callers can alter those amounts; no server-side price-integrity guarantee is claimed. The user also chose no stock restoration after Admin invoice deletion, which `brinvown04` verified by independent invoice and inventory reads. Product requests remain unavailable under the user's choice; durable delivery is still blocked.

At the time of this review, the public warranty Active → Requested path still needed a concurrency check for the read-then-unconditional-update race. Critical sensitivity checks and the remaining destructive/ownership flows were also open.

The concurrency finding was superseded by guarded API-only worker `warrace31`. Two concurrent confirmations returned one `success` and one `already_requested`, and an independent PostgreSQL read confirmed final status `Requested`. This covers route-handler and database concurrency. Browser and network concurrency were outside that run. [Public warranty confirmation concurrency results](2026-11-28-admin-assurance-results.md#public-warranty-confirmation-concurrency--2026-12-03)

## Overall disposition

The review does not certify the full Admin panel. The ledger contains 180 rows: 173 passed and 7 blocked. Full Vitest remains previously red (15 failing files / 38 failing tests in the last recorded full run), repository-wide lint previously exhausted the Node heap, and no guarded production build or two-fresh-run repeatability check is recorded. Keep the final status partial until the remaining plan gates are satisfied.

## Independent review continuation — 2026-12-05

The three fresh review tracks found: (1) uncovered branchless stock and invoice access plus non-atomic Branch creation and invoice deletion; (2) interrupted-run cleanup could lose service endpoint ownership; and (3) a zero-quantity warehouse row lacked guarded database evidence. These are resolved with guarded evidence: `revauth23` passed 44 PostgreSQL checks and the exact injected-failure assertions; `catware26`/`catware27` each passed the live zero-row 409/readback case; cleanup unit tests moved from 5/7 to 7/7, then passed scoped read-only review. Scoped auth/data re-review was clean.

Full-suite result `fulladm18` is still red at 120/121: the category hierarchy failed at a details-open assertion. Focused workers `catware26` and `catware27` also exposed a detached/stale guide locator; after replacing it with a direct unique-container query and click diagnostic, `catdiag28` passed the category case with one summary click and final open state. The browser suite must be rerun in normal and reverse order before repeatability can be claimed.

The ledger now has 208 scenarios (203 passed, 3 blocked, 2 not applicable), 147 route files, 56 Admin specs, 89 API references and zero unmapped handler methods. The direct route Vitest run's database target and successful reads remain unverified; no mutation is known, but access to the attached development DB cannot be ruled out. Branch product requests remain unavailable by user choice, and actual warranty follow-up delivery is blocked by the missing integration. Overall review remains partial; Task 4–8 gaps, resilience/accessibility, full-run repeatability and CI remain open.
