# Admin assurance execution handoff

## Assignment

Execute the admin assurance plan in this repository. The user requested a comprehensive flow review, effective tests aligned with intended behavior, parallel subagents and this handoff. Planning is complete and execution has started. Work remains partial; see the dated status below and the results report before choosing the next scope. Do not report the admin panel as working on the strength of these documents.

## Latest continuation — 2026-12-10

The policy choices are now explicit: Branch product requests stay unavailable until a durable receiver is selected; warehouse deletion is blocked while stock rows remain; Admin invoice deletion does not restore stock; Branch invoice endpoints keep client-submitted line values and totals; Branch users may see stock across branches for warranty assignment; role changes revoke existing access and refresh tokens; Branch-only endpoints deny users after their final Branch association is removed; and deleting an Admin warranty leaves stock unchanged. The prior product-request API's 200 with an in-memory ID was false success. Its current 501 fail-closed response is appropriate while no durable request model, Admin queue, active UI caller, or delivery integration exists. Actual request delivery remains blocked by the selected unavailable state.

The partner-price edit race found by `fulladm31` was fixed: a late older product-list response could replace the current controlled draft. The page now ignores stale loads, and a Strict Mode regression verifies an older response cannot replace a draft of `75`. The edit/clear browser helper now re-queries and asserts the field value before save. Focused component tests passed 7/7; guarded worker `ppfix07` passed the focused browser case, 44 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration.

Guarded Electron workers `fulladm32` and `revfull32` passed the complete Admin browser suite in normal and reverse order: 57 specs / 125 cases each. Both also passed 44 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. Cleanup checks found zero owner manifests and no runner or Cypress processes. Strict ledger reconciliation now reports 211 scenarios (206 passed, 3 blocked, 2 not applicable), 147 route files, 57 Admin specs, 89 Admin/shared API references and zero unmapped handler methods.

This closes the full-suite repeatability slice and route-to-ledger mapping only. Domain-isolated runs, remaining Task 1–8 scenarios, resilience/accessibility, safe full Vitest recovery, CI and final independent review remain open. The actual 48-business-hour warranty follow-up contact is still unverified because the repository has no outbound delivery integration. Overall assurance remains partial.

## Latest continuation — 2026-12-05

Full guarded Electron worker `fulladm18` completed 56 specs and 121 cases: 120 passed and one category-hierarchy case failed while opening the native category guide. The runner cleaned its disposable database and services; its worker artifact directory is absent. Focused guarded worker `catdiag28` passed the category case with the direct summary click reaching the native control and the guide open afterward. Guarded workers `catware26` and `catware27` each passed both warehouse deletion cases, including exact quantity-zero row preservation after HTTP 409. Their overall runs were red only because the separate category assertion failed. A second full run after the latest locator fix is still required.

Independent review found four uncovered authorization/data-integrity defects. Guarded API-only worker `revauth22` reproduced them; `revauth23` passed the fixes with 44 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration 1/1. Branchless Branch users are now denied cross-branch stock lookup and own-invoice GET/PATCH; Branch creation and invoice detail/header deletion are atomic. Invoice deletion still changes no stock. Scoped re-review found no remaining issue.

The interrupted-run cleanup gap is fixed. Each run writes an owned service manifest before Next starts, cleanup verifies app/storage endpoints before stopping PostgreSQL, and failed shutdown retains the manifest. The safe unit suite reproduced both failures and then passed 7/7; its scoped review was clean. Strict ledger reconciliation now covers 208 scenarios (203 passed, 3 blocked, 2 not applicable), 147 route files, 56 Admin specs, 89 Admin/shared API references and zero unmapped handler methods.

The user-selected product-request-unavailable and warranty no-delivery boundaries remain explicit. The earlier unguarded Prisma route test reached an auth lookup; no mutation is known, but its database target and successful reads could not be verified, so access to the attached development database cannot be ruled out. Keep all future database-backed tests inside the guarded runner. Overall assurance remains partial; reverse-order repeatability, resilience/accessibility, CI, remaining Task 4–8 scenarios and the post-fix full suite are open.

## Continuation update — 2026-12-05

The user confirmed that deleting a warranty must leave inventory unchanged. Guarded Electron worker `wdel03` passed all 4 cases in `warranty-ownership.cy.ts`, 42 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. The Admin invoice UI deleted the exact warranty, reloaded its invoice, and showed the add-warranty action. Independent reads confirmed the warranty row was absent and the exact Branch A/B stock rows stayed at 3 and 4. Fixture cleanup accepted the selected deleted-warranty state only when those stock rows remained at their exact baseline.

The catalog configuration spec passed 12/12 in guarded worker `ccat06`. Its usage-warning case now observes the overview-detail requests and confirms the exact product-detail API path before asserting and cancelling the warning. `ccat05` and `ccat07` are matcher diagnostics and are not counted as final failures. The category-banner and category-hierarchy cases also passed together in `ccatpair04`; that group had one unrelated overview-detail assertion failure, later covered by the green `ccat06` spec.

Guarded API-only worker `branchfix02` passed 42 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. It verified that an orphan Branch cannot read `/api/admin/branches/list` and that an injected last-branch role-revocation failure rolls back the exact branch deletion, role change and `AuthVersion` update. The ledger records these results and the warranty deletion case. Strict reconciliation passes for 204 scenarios (199 passed, 3 blocked and 2 not applicable), 147 route files, 56 Admin specs, 89 Admin/shared API references and zero unmapped handler methods.

At this checkpoint, the full suite had not yet been rerun after the focused fixes. The later `fulladm18` run and its follow-ups are recorded in the latest continuation above. Branch product requests stay unavailable by user choice; actual customer warranty follow-up cannot be verified because the app has no delivery integration. Tasks 4–8, repeatability, resilience/accessibility and CI remain open; the assurance result is partial.

## Current execution update — 2026-12-05

The latest verified Branch warranty browser flow is `brinv37`: 1 Cypress case and 33 PostgreSQL-backed route checks passed. It covered the Branch sale, two warranty details and one batch request, Active → Requested, a repeated lookup that remained already-requested, one exact Admin queue row and resolution, and a separate expired warranty with check-only behavior. The ledger contains `WARRANTY-PUBLIC-ALREADY-REQUESTED-001` and `WARRANTY-PUBLIC-EXPIRED-001`; customer follow-up delivery remains unverified.

The user confirmed these policies: keep product requests unavailable; block warehouse deletion with remaining stock; keep invoice deletion without stock restoration; keep Branch client-submitted prices/totals; allow Branch users to see stock across branches for warranty assignment; deny branch-only access after the last Branch association is removed; and revoke existing access and refresh tokens immediately after role changes. The authorization choices now have implementation and guarded regression evidence; actual product-request delivery remains blocked by the selected unavailable state.

The clean full Electron rerun fulladmin7 completed 55 specs and 112 cases: 102 passed and 10 failed across 8 specs. PostgreSQL route checks passed 41/41 and comments checks 4/4. The settings spec now passes 4/4 after restoring the seeded Admin password and the second Admin role after mutation. Warehouse deletion and warranty code/detail/expiry specs passed. The full-suite gate remains red; project-lifecycle, warehouse-authorization and warehouse-legacy-authorization are confirmed among the failures, with five more failing specs still to triage.

Chrome diagnostic `fulladmin4` passed all 18 access cases and then Cypress failed to load `activity-update-authorization.cy.ts` with `* is not a valid URL` before that spec ran. It is not counted as a browser test failure. A manifest-scoped cleanup command is now available and passed five focused tests; it removed the interrupted `fulladmin3` run after confirming its services were stopped. Overall assurance remains partial.

## Policy and authorization follow-up — 2026-12-05

Guarded Chrome worker `branch07` passed the Branch product-search flow with exact cross-branch stock readback: Branch A's row was 9, Branch B's row was 11, and the Branch B name/quantity appeared in the rendered search results. The same worker passed 40 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. Guarded API-only worker `branch08` passed 41 PostgreSQL route checks and verifies that a Branch-role user without an association gets 404 on all seven Branch-only reads. After deleting a user's last Branch, the user becomes Public and all seven reads deny access.

`AuthVersion` is persisted on `info.Client`, included in login/refresh claims and compared to the current DB role/version by `requireAuth`, protected-page Proxy checks, and refresh. Admin promotion/demotion and Branch create/delete increment it. Worker `branch08` also verified that stale Admin access to the private contact inbox and warehouse API returns 401, the old refresh token returns 401, and Proxy redirects the protected page to login while clearing both cookies. The SQL addition is in `prisma/sql/2026-12-05-client-auth-version.sql`.

Application TypeScript, Admin E2E TypeScript, focused ESLint, Admin E2E lint and Prettier passed. Strict API-to-ledger coverage passes at 199 scenarios (195 passed, 2 blocked, 2 not applicable) with zero unmapped handler methods. The product-request delivery rows remain blocked by the user's decision to keep the feature unavailable. Next: triage the remaining full-suite failures and continue the open Task 5–8 cases; full assurance remains partial.

## Current execution status — 2026-12-04

Previous Branch stock continuation: guarded Chrome worker `brsibgood06` passed both Branch invoice cases, 36 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. The journey read the same-product Branch B row before and after the Branch A sale; its quantity stayed 11 while Branch A changed 5→3. Exact test cleanup and runner teardown passed, `.admin-e2e-artifacts/brsibgood06` is absent, and no guarded runner remains. Guarded API worker `brsibapi03` passed the same 36 route checks, 4 comments checks and HTTP integration after restoration. A controlled wrong-product stock predicate failed at the exact sibling-row assertion (expected 7, received 6); restoring the row-ID predicate returned the fresh worker to green. This proves route-handler/PostgreSQL sensitivity; the mutant run stopped before Cypress, so browser mutation sensitivity is not claimed.

The browser run also exposed a test login defect: repeated role logins reused a static Cypress alias for the same URL, allowing an Admin wait to consume the prior Branch login response. The helper now uses a unique alias per login, clears and checks the requested credentials, then checks the response role, access cookie and authenticated profile. Workers `brsibgood03`–`brsibgood05` are diagnostics only; `brsibgood06` is the final valid browser result. Admin E2E types, E2E lint, focused harness-test ESLint, Prettier and application TypeScript passed.

The user's current policies are: keep Branch product requests unavailable until a durable receiver is chosen; block warehouse deletion while any stock row exists, including zero-quantity rows; keep invoice deletion's current no-restoration behavior; and keep Branch invoice client-submitted prices/totals. The last choice preserves a tamperable input contract; the API does not recalculate or verify prices against the catalog, and the current tests do not claim price-integrity protection.

Latest continuation: guarded Chrome worker `brlife06` passed the exact Branch create/delete lifecycle, including owner role Public → Branch → Public, exact empty branch readback and exact deletion absence. It passed 36 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. The Branch invoice ownership check now denies foreign-owner invoice probes; its three focused tests and guarded PostgreSQL route checks passed. The warranty candidate-code route has six focused contract tests.

The strict API-to-ledger gate now passes with zero unmapped handler methods: 147 route files, 55 Admin Cypress specs, 89 API references in Admin/shared source, and 197 ledger scenarios (188 passed, 7 blocked, 2 not applicable). The two not-applicable rows record source-reviewed routes with no current in-repository caller; both remain exported and role-gated. Six coverage-checker unit tests pass. This closes only the API mapping sub-gate. A guarded production build also passed with a fresh schema-pushed PostgreSQL worker and loopback storage, currency and mail services; Prisma generation and Next output cleanup passed. Overall assurance remains partial: resilience/accessibility, complete repeatability, CI, independent review and other Task 4–8 gates remain open. The user's product-request delivery scenario remains blocked, while `REQUEST-UNAVAILABLE-001` now verifies the selected 501 fail-closed behavior. The attached development DB was not used.

Latest follow-up: the comments moderation service now retries PostgreSQL serialization conflicts up to three times. Its focused service suite passed 32/32 and guarded API worker `commretry01` passed 36 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. The Branch product-request contract passed in guarded Chrome worker `prodreq01`: Branch received the exact 501 `PRODUCT_REQUEST_UNAVAILABLE` response with no `success` or `requestId`; route tests passed 4/4 for unauthenticated/Admin/Public/Branch. A controlled fake-200 response failed at expected 501 vs received 200; the route was restored and passed. Actual delivery remains blocked by the user's decision to keep the feature unavailable. The Admin activity authorization spec passes alone in guarded Chrome worker `actsolo02` (1 Cypress case, 36 route checks, 4 comments checks and HTTP/password-reset integration); the manifest-owned artifact directory is absent. Four Chrome ordered-pair attempts (`actpair06`–`actpair09`) passed all 18 access cases but failed while Cypress loaded the second spec with `* is not a valid URL`. Guarded Electron worker `actpair10` passed both specs (18 access cases and 1 activity case), 36 route checks, 4 comments checks and HTTP/password-reset integration. The Chrome-only multi-spec startup issue remains open; no activity-flow failure is inferred. Activity E2E TypeScript and Prettier pass. Coverage unit tests remain 6/6 and strict mapping covers 197 scenarios (188 passed, 7 blocked, 2 not applicable), with zero unmapped handler methods. Overall assurance is still partial.

Task 8 no-op-save sensitivity is complete for `ADM-LIMIT-ROLE-001`: read-only mutant worker `noopsens02` returned HTTP 200 but the exact database readback stayed at 2/9 instead of 4.25/12.75; the assertion failed. The update was restored and fresh guarded API-only worker `noopsens03` passed 36 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. Skipped-rollback sensitivity is now complete for `INV-CUSTOMER-ADMIN-001`: controlled mutant worker `rollbk02` returned HTTP 500 after the second detail trigger failure, but exact database readback found one committed invoice instead of zero; the assertion failed. The original transaction was restored and fresh worker `rollbk03` passed 36 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. The guarded production build also passed with isolated Next output and a fresh disposable database; the remaining Task 8 review and final gates remain open.

## Prior execution snapshot — 2026-12-02

Latest execution: guarded workers `journey15`, `modreply02` and `inv12` passed three reconciled Admin/Public journeys; `blogqr05` passed 6 Cypress cases for QR cache revocation, expiry return-to-mode and exact cleanup absence. The Branch journey verified warehouse stock 7 → 7 and Branch stock 5 → 3 after a two-unit sale; public pages expose no stock count. QR/API/page/helper tests passed 37/37, and `pnpm lint:admin:e2e`, Admin E2E types, application TypeScript, targeted Prettier and `git diff --check` passed. The full Vitest suite had 38 failures (1,884 passed tests); repository-wide lint exhausted Node's heap near 4 GB. Artifacts and runner processes are absent. The ledger contains 176 scenarios: 169 passed and 7 blocked. The old Branch request 200 with a simulated ID was false success; 501 unavailable is the correct interim while durable persistence, a receiver, access, retention and privacy policy are absent. The plan remains partial: Task 7 reconciliation, resilience, accessibility, coverage automation, repeatability and CI remain open; Task 8 still needs independent review and critical sensitivity checks. A guarded production build and two fresh full-browser runs are not complete. See the dated result and progress entries.

The following paragraphs record the 2026-11-30 baseline and remain historical:

The guarded runner and access lane have passed, with remaining access-policy checks still open. Member/project deletion authorization, member lifecycle/validation, a project create/edit/publish/unpublish/delete/media lifecycle with public readback, contact inbox, analytics unavailable state, dashboard empty/retry state, warehouse lifecycle, and a blog-comment moderation lifecycle have evidence recorded in `docs/superpowers/reports/2026-11-28-admin-assurance-results.md`, `docs/superpowers/reports/2026-11-28-admin-flow-ledger.csv`, and `.superpowers/sdd/2026-11-28-admin-flow-assurance/progress.md`.

The moderation work includes an authenticated public-page hydration fix, exact test-comment ownership tracking and cleanup. Final worker `blogmod12` passed 1 Cypress case and 32 PostgreSQL-backed route checks with cleanup. Only the fresh runner-owned database and local services were used; the attached development database and pre-existing records were not accessed or changed.

Task 4 remains partial (singleton content, other blog cases, and individual project media cases are open; the inspected active UI has no master-detail edit action); Task 5 remains partial (warehouse CRUD, grade merge, quantity/grade validation, duplicate assignment, product-filter navigation, used-warehouse cascade scope, Branch A stock ownership, customer proposal→Admin processing and the Branch A invoice and public Active→Requested, repeated Requested and Expired warranty states passed; loopback HTTP rollback and final-unit concurrency passed; whether deleting used stock should be blocked or require stronger acknowledgement remains unresolved; invoice-wizard failed-save/retry feedback passed in invwiz04, while invoice deletion/restoration policy and broader warranty lifecycle cases remain open); Task 6 remains partial (product-request delivery and remaining moderation cases are open). Tasks 7–8 remain incomplete. QR generation/access/deletion/regeneration passed in guarded worker `qr10` with 1 Cypress case and 32 PostgreSQL-backed route checks; it fixed no-expiry key validation. The catalog suite was rerun as worker `qr11` after the runner-only static-params setting and passed 12 Cypress cases plus 32 route checks. Product specification and feature save recovery passed together as `feat05`: two browser cases and 32 PostgreSQL-backed route checks; they reproduced/fixed editable-row remounting, verified injected-failure partial-save state, and proved exact persistence after retry. Product-edit sequential failures for image, overview details, specifications, product features and FAQs now have recovery evidence. The category hierarchy slice passed with guarded Chrome worker `cat07`: 1 Cypress case and 32 PostgreSQL-backed route checks, followed by owned-resource cleanup. The category banner upload/removal slice passed with worker `catbanner03`: 1 Cypress case and 32 PostgreSQL-backed route checks; it fixed the edit modal losing the original storage key when the draft banner was cleared. The product-creation wizard passed with worker `catwz09`: 1 Cypress case and 32 PostgreSQL-backed route checks; it fixed overview-detail input remounting and nested-form submission. Overview-detail usage warning/cancel passed with `catuse02`, and confirmed test-detail deletion passed with `ovrdl02`; both runs passed 32 route checks. Independent reads confirmed deletion removed the exact master detail and its product association while preserving the exact test product. Product-level selection/deselection and failed-update retry passed with `ovrdl18`: 4 Cypress cases and 32 PostgreSQL-backed route checks, with independent reads after persistence changes. A stale Strict Mode load race was fixed with a request-generation guard and covered by Vitest. Selected-only bulk deletion passed with `bulk03`: only the selected test product was removed and its sibling remained. Product list pagination, Persian search, exact filters and reset passed with `list04`: six Cypress cases and 32 PostgreSQL-backed route checks; the API now retains Unicode letters/numbers while normalizing search. Product edit image failure and retry passed with `upload02`: 7 Cypress cases and 32 PostgreSQL-backed route checks; the exact partial persistence state and retry image key were independently verified, and the UI now warns that earlier changes may already be saved. Spec-template create/apply/edit/delete/order passed with worker `specord07`: 2 Cypress cases and 32 PostgreSQL-backed route checks; item reads and writes now preserve submitted order, and deletion was confirmed by an exact detail read returning 404. Product-grade decimal create/edit/delete passed with worker `grade11`: 12 catalog configuration Cypress cases and 32 PostgreSQL-backed route checks; this fixed integer truncation and grade mutations no longer unmount their manager. Its schema conversion is included but not applied to any existing database. The category deletion route now refuses linked deletion instead of deleting products. See the progress ledger and results report for exact scope and limits; do not restart completed slices without a reason.

The Task 4 product FAQ recovery slice also passed with `faq07`: 8 Cypress cases and 32 PostgreSQL-backed route checks. The test verifies that earlier product fields are already saved when the FAQ PUT fails, the original FAQ and edited draft remain intact, and retry persists the exact new question and answer. Stable FAQ row keys fixed text loss during typing. Its initial apparent missing-row failure was only a queued Cypress ProductId timing error; a fixture-only read in the verified disposable database confirmed the FAQ remained present.

The product edit unsaved-draft cancel case also passed with `canc02`: all 9 catalog configuration cases and 32 PostgreSQL-backed route checks were green. No product/detail/FAQ save requests were sent after Cancel; independent reads and a reopened editor confirmed the initial values remained.

The product edit slow-response case passed with `slow04`: all 10 catalog configuration cases and 32 PostgreSQL-backed route checks passed. The delayed product PATCH kept the editor mounted, disabled save/cancel, ignored Escape during the pending request and then closed after success; an independent read confirmed the saved value.

The product amount-limit flow passed with `limit04`: all 11 catalog configuration cases and 32 PostgreSQL-backed route checks passed. Decimal bounds round-tripped exactly, invalid ordering sent no second update, and clearing persisted nulls. The Prisma fields now support decimals and a data-preserving SQL conversion is included, but that migration was not applied to the attached development database.

Repository: `C:\Users\Rasa's PC\Desktop\Last Tooba Files\PROJECTS\next-farabak-app`.

Read, in order:

1. `AGENTS.md` and a fresh `git status --short`.
2. `docs/superpowers/specs/2026-11-28-admin-flow-assurance.md` — scope, initial 14-route inventory and acceptance rules.
3. `docs/superpowers/plans/2026-11-28-admin-flow-assurance.md` — tasks, ownership, dependencies, harness contracts and commands.
4. `.agents/skills/subagent-driven-development/SKILL.md` or `executing-plans/SKILL.md`, plus `dispatching-parallel-agents/SKILL.md`. Consult debugging/testing skills when executing their relevant tasks and local Next docs before production changes.

The older October plans are historical. Use the November 28 scope. Preserve the current dirty tree; planning added only these three Markdown files. There are pre-existing edits across public pages/APIs/blog code and `src/app/admin/invoices/components/ui/WarrantyManagementModal.tsx`. Capture their current state before editing and coordinate overlapping fixes.

## Next working session

- [x] Read `AGENTS.md`, capture `git status --short`, then read the live progress ledger and results report. The dirty tree is preserved; completed member, project, warehouse, contact, dashboard, analytics and moderation slices were not repeated without a specific reason.
- [x] `BLOG-LIFECYCLE-001`, `BLOG-HTML-SANITIZATION-001`, `BLOG-QR-ACCESS-001`, `PRICE-500-001`, `PROD-RETRY-001`, `HOME-CONSUMER-001`, `HOME-LEGACY-DATA-CONSUMER-001` and `WARE-USED-DELETE-001` now pass. The user selected blocking warehouse deletion while any stock rows remain; guarded route/browser/database evidence confirms the exact 409 and retained inventory. Contact persistence, FAQ integrity, overview-detail integrity, email delivery, comments persistence and partner-price pagination also have guarded evidence. Continue with the remaining Task 4–8 scenarios, cross-domain journeys, sensitivity review and cleanup. Task 1 inventory, Task 2 harness and Task 3 access lane have partial evidence only; use their ledgers to address remaining cases instead of restarting them.
- [ ] Continue policy-independent Task 5 and Task 6 work. The user-selected policies now include: block warehouse deletion with any stock; do not restore stock when deleting an invoice; retain client-submitted Branch invoice values; allow cross-branch stock visibility for warranty assignment; revoke old access/refresh tokens after role changes; deny Branch-only endpoints without a current association; and keep stock unchanged when deleting a warranty. Guarded evidence is recorded for these selected behaviors. Product-request delivery remains blocked while the feature is unavailable. `WARRANTY-FOLLOW-UP-DELIVERY-001` remains blocked because no outbound contact integration or delivery evidence exists. Continue remaining Task 4–8 slices without claiming customer contact.
- [ ] Use only `scripts/admin-e2e/run.mjs` for database-backed checks with a fresh worker ID, marked database and isolated local services. A direct Vitest route run reached Prisma through the process environment and was stopped after an `AuthVersion` schema error. It returned before route mutations; the target database is unverified. Do not repeat direct Vitest route checks until the auth lookup is fully isolated or the check runs inside the guarded harness. Never use ambient `.env` settings or connect to the attached development database.
- [ ] After Tasks 4–6, use Tasks 7–8 to integrate, exercise cross-domain journeys, review test sensitivity and cleanup, and issue a qualified report. Do not certify the admin panel while required scenarios remain unverified.

## Safety and evidence facts that must survive handoff

- Browser localhost does not imply a local database. Validate app DB identity and all side-effect endpoints before seeding or clicking mutations.
- `scripts/qa/panel-session.mjs` loads development env and has no disposable-DB guard. Do not run it with ambient settings. Reuse its ideas only through the new guarded harness.
- `src/lib/comments/schema.test.ts` drops entire schemas in its dedicated empty `farabak_comments_test_*` DB. Contact integration requires equal `TEST_DATABASE_URL`/`DATABASE_URL` in a separate `farabak_app_test_*` DB. Comments Cypress requires those DB names to differ. Never enable all three with one environment.
- Most API Vitest tests mock JWT and Prisma; cache invalidation is mocked globally. Preserve useful coverage but label its layer accurately.
- Reproduce static risk hypotheses before fixes: refresh role-check bypass, unguarded API methods, incomplete invoice transaction/stock checks, token payload mismatch, stale privileges, simulated product-request success, warranty schema mismatch, stock races and partial media/content saves.
- Resolve ambiguous deletion/stock/warranty/currency/revocation policy from current requirements or a targeted user question. Keep affected scenarios blocked while progressing independent work. A test that merely agrees with today's bug is not an oracle.
- Use real UI mutations and exact second reads for success evidence. Fault-injected/mock tests support recovery coverage and cannot replace the real success path.

## Parallel dispatch template

Dispatch with isolated context (`fork_turns: "none"`), filling the assigned task number, owner and concrete worker environment from the completed harness. Use at most three workers plus yourself. Concurrent app servers require separate checkouts/worktrees and build directories. If isolated resources are unavailable, parallelize file work and serialize the entire build → server → browser → shutdown lifecycle through the coordinator.

```text
You own Task [4 / 5 / 6] of the admin assurance plan in:
C:\Users\Rasa's PC\Desktop\Last Tooba Files\PROJECTS\next-farabak-app

Read AGENTS.md, then:
docs/superpowers/specs/2026-11-28-admin-flow-assurance.md
docs/superpowers/plans/2026-11-28-admin-flow-assurance.md

Your ownership is exactly the Worker [A / B / C] paths and scenarios in the
plan. You are not alone in the codebase. Preserve other people's changes;
do not revert unrelated edits. Shared auth/schema/config/harness files and
the authoritative ledger belong to the coordinator. Send proposed shared
changes to the coordinator rather than editing those files concurrently.

Tasks 1–3 have partial evidence, not complete gates. Check the live progress
ledger and remaining acceptance criteria before treating any task as done.
The coordinator supplies your private fixture manifest, worker identity,
port and artifact location through the harness;
confirm these before running mutations. Use only your assigned isolated
environment and exact-ID cleanup. Never use ambient development credentials.

For each owned action, inspect live imports and current requirements,
write an explicit business oracle and a meaningful failing test, reproduce
the issue, apply the smallest fix and show persistence/reload evidence.
Keep mock/fault coverage separate from real browser-to-DB evidence.
Send unresolved policy and cross-domain changes to the coordinator early;
continue independent scenarios.

Return: changed files, per-scenario ledger rows and test titles, exact
commands/results/evidence paths, reproduced defects and fixes, observed
red-to-green sensitivity checks, cleanup status and remaining blockers.
Do not call an unexecuted, skipped or mocked scenario verified end to end.
```

Before dispatch, replace the bracketed assignment with one concrete task and state actual prerequisite results. Worker A owns catalog/content, B owns operations, C owns intake/reporting. Keep the template as reference; a worker should receive only its actual scope and working environment.

## Review and finish

Review each worker's requirements coverage first, then code and test effectiveness. Return fixes to that worker. Integrate shared changes centrally, run the cross-domain journeys and repeat the suite from fresh fixtures. Dispatch independent read-only reviewers for completeness, test sensitivity and harness isolation at the final gate.

The final execution report must answer: which flows were checked, what was broken and fixed, what each testing layer proves, which real tests passed, whether critical tests detect controlled defects, whether repeated runs/cleanup succeeded, and what remains unverified. Attach exact scenario IDs, evidence and rerun instructions. If any required critical/high scenario remains failed or blocked, report partial assurance and the concrete next action instead of claiming the entire admin panel is correct.

## Copyable kickoff for a new agent

> Resume `docs/superpowers/plans/2026-11-28-admin-flow-assurance.md` using the spec, handoff and live progress ledger. Continue at the next unverified Task 4–6 scenario, preserve the dirty tree and completed evidence, and use only the guarded fresh-database runner. Never access the attached development database or pre-existing content. Fix reproduced defects with regressions, then integrate and independently review the remaining flows in Tasks 7–8. Keep the outcome qualified until the plan's completion gate passes.

## Evidence added after the current status — 2026-11-30

Guarded worker brinv32 passed the combined Branch A sale → public Active → Requested tracking → Admin queue → resolve to Active browser flow (**1 Cypress case and 33 PostgreSQL-backed route checks**). The Admin queue now uses Ant Design Modal.useModal() because the existing static confirmation rendered no dialog in the real themed React 19 page. The exact test warranty disappeared from the queue after resolution and an independent Admin invoice read returned Active. This does not verify customer follow-up by email, SMS or phone; keep that policy/delivery check open. See the updated plan, CSV row WARRANTY-ADMIN-RESOLVE-001, report and progress ledger. The attached development DB and pre-existing data were never accessed or changed.

Guarded worker brinv37 passed the repeated Requested and Expired public warranty states (**1 Cypress case and 33 PostgreSQL-backed route checks**). An exact duplicate confirmation remained `already_requested`, the independent Admin invoice read remained Requested, and the queue contained exactly one matching row. A second test warranty was expired through the Admin API; public check-only showed the terminal result without a confirmation action and independent Admin readback showed Expired. See the two new public-state ledger rows and dated results/progress entries. Customer follow-up delivery remains unverified; the attached development DB and pre-existing data were not accessed or changed.

Guarded worker invhttp04 passed loopback invoice rollback and concurrent final-unit sale (**2 Cypress cases and 33 PostgreSQL-backed route checks**). A later duplicate warranty code returned 500 with the earlier invoice/warranty intact, no attempted invoice or first-line warranty, and stock unchanged from its baseline. Two simultaneous same-origin browser requests against stock 1 returned one 201 and one 409; independent Admin readback showed one invoice and stock 0. Initial invhttp01/invhttp02 diagnostics caught and corrected test cleanup/session handling; the runner removed both owned databases, and final exact fixture cleanup and runner audit passed. Invoice wizard error presentation, stock-restoration policy, broader warranties and Task 7 journeys remain open.

Guarded worker invwiz04 passed the Branch invoice wizard flow (**2 Cypress cases and 33 PostgreSQL-backed route checks**). An injected first-submit 500 now produces a focused, visible inline alert and preserves the buyer/product/warranty draft; independent Branch A reads confirmed no invoice and stock 2 before retry. The unchanged retry reached the real route, persisted exactly one invoice/detail/warranty and reduced stock to 1. Exact fixture and runner cleanup passed. Diagnostics invwiz01–invwiz03 found a queued-assertion timing issue, absent static toast feedback and an alert outside the visible modal scroll area; they are not counted as passes. Invoice deletion/restoration policy, branch association edges, broader warranty cases, customer follow-up delivery and Task 7 journeys remain open.

Guarded worker `projmed21` passed the project gallery replacement scenario (**1 Cypress case and 33 PostgreSQL-backed route checks**). The Admin edit stored a new gallery image key; independent Admin/public reads and JSON-LD returned it, and the loopback image optimizer served a valid 2×2 PNG. This also exposed private-IP image protection on the test bucket and multipart corruption caused by Cypress request interception; the guarded development config and binary-safe test assertions now cover the former and avoid the latter. Exact test records and runner resources were cleaned. Gallery-media removal and the remaining Task 4 scenarios are still open; the attached development DB and pre-existing content were not accessed.

Guarded worker `projmed25` also passed gallery-media removal (**1 Cypress case and 33 PostgreSQL-backed route checks**). The Admin editor removed the exact image; independent Admin and public reads showed no media, JSON-LD had an empty image list, the public page showed its accessible no-image state, and the exact isolated S3 URL returned 404. Diagnostic workers `projmed22`–`projmed24` found and corrected login navigation timing and Cypress command-queue timing issues; only `projmed25` is counted as a pass. The runner removed its exact fixtures and owned resources. Other Task 4 scenarios remain open; the attached development DB and existing content were not accessed.

The product-request route's former HTTP 200 was false success: source inspection found an in-memory object, simulated ID, no repo caller, no product-request table/queue, and no notification integration. The current Branch product UI tells users to contact the system manager; it does not invoke that route. Ruling: until a receiving destination and notification policy are chosen, preserve Branch-only access but return HTTP 501 `PRODUCT_REQUEST_UNAVAILABLE` with no ID or success signal. Do not redirect it into the public contact inbox or guess an email recipient. The risk if this ruling is wrong is that an unknown external caller expecting HTTP 200 will now see a failure; no in-repo caller was found. Final guarded worker `prodreq04` passed **1 Cypress case and 34 PostgreSQL-backed route checks**; `prodreq02` captured RED (old 200, expected 501). The actual receiving-side workflow remains blocked and is not counted as delivered.

## Final review follow-up — 2026-11-30

- Final gallery media worker `projmed30` passed **1 Cypress case and 34 PostgreSQL-backed route checks**. The original image was proven present before edit; Admin/public API, complete JSON-LD image list, optimizer, DOM image and stored bytes all matched the exact replacement URL in the same guarded bucket; both exact deletion checks returned direct 404. The test rejects redirects and uses a retryable decode assertion. `projmed27` and `projmed29` are diagnostics only; queue timing and the initial save wait were corrected before `projmed30`.
- Final product-request worker `prodreq06` passed **1 Cypress case and 34 PostgreSQL-backed route checks**, adding explicit authenticated Public 403 alongside anonymous 401, Admin 403 and Branch 501. The read-only product-request review found no blocking issue.
- The user asked how to handle the product-request path. The old 200-success behavior was incorrect because it dropped requests without storage or delivery. Keep the explicit unavailable response until a receiving destination and policy are chosen. Do not report delivery as verified.
- Final project media worker `projmed33` passed **1 Cypress case and 34 PostgreSQL-backed route checks**. It re-read the exact main-image key and performed a cache-bypassing, redirect-rejecting 200/byte check immediately before the Admin delete confirmation; after DELETE, that same URL returned direct 404 and the project detail returned 404. The read-only project review found no remaining assertion gaps. Main-image edit/replacement and other Task 4 scenarios remain open.

## Product media ownership collision — 2026-11-30

Guarded worker `prodimg10` passed **4 Cypress cases and 34 PostgreSQL-backed route checks** for same-slug main-image key isolation, deleting one product image while preserving its sibling, ProductBlog image isolation and ProductBlog video presign isolation. Exact loopback object checks rejected redirects and verified sibling bytes after deletion. Product media now uses a reserved ProductId namespace; legacy slug-only ProductBlog requests are accepted only for a unique slug and reject ambiguity with 409. Product edit image failure/retry was rerun as `prodimg11` (1 Cypress case plus 34 route checks) and confirmed the ProductId upload contract and retained-draft recovery. Focused Vitest passed 6 files / 32 tests; static checks and exact cleanup passed. See the plan, results report, progress ledger and `PROD-IMAGE-COLLISION-001` row for evidence. Task 4 and Tasks 5–8 remain incomplete.

Next: continue with a policy-independent unverified scenario from the ledger and guarded plan. Do not spend the remaining run treating unresolved stock restoration, cross-branch visibility, customer delivery or product-request receiving policy as settled; keep those blocked until an authorized business decision exists.

## Task 5 Branch warranty ownership mutations — 2026-12-01

Final guarded worker `warown02` passed **1 Cypress case and 34 PostgreSQL-backed route checks**, exit code 0. Branch A's database role/branch mapping and live authenticated profile were verified before both requests; update and delete of the exact Branch B warranty each returned 403, and an independent read confirmed no warranty fields or relationships changed. The test removed and verified absence of only its four tracked IDs. `warown01` is diagnostic only because review found missing identity and cleanup assertions before the final pass. Ledger rows `WARRANTY-UPDATE-BRANCH-OWNERSHIP-001` and `WARRANTY-DELETE-BRANCH-OWNERSHIP-001` are now passed. Cross-branch create ownership was closed in the follow-up below; warranty detail read, transfer/batch lifecycle, invoice deletion stock policy, customer follow-up delivery, and other Tasks 4–8 scenarios remain open or blocked.

## Task 5 cross-branch warranty creation — 2026-12-01

Final guarded worker `warcr01` passed **1 Cypress case and 34 PostgreSQL-backed route checks**, exit code 0. The run-owned fixture established a Branch A-owned invoice detail and existing Active warranty; both branch identities were verified against the DB and live profile confirmed Branch A. A valid same-origin create request targeting Branch B returned 403. Independent read confirmed the original warranty remained unchanged and no attempted row existed. Cleanup removed and verified only exact tracked IDs and the unique attempted-code/detail/product row. `WARRANTY-CREATE-BRANCH-OWNERSHIP-001` is now passed; warranty detail read ownership was closed below, while other Task 5 lifecycle and policy scenarios and Tasks 4–8 completion gates remain open.

## Task 5 warranty detail read ownership — 2026-12-01

Final guarded worker `wardet01` passed **1 Cypress case and 34 PostgreSQL-backed route checks**, exit code 0. Anonymous GET of the exact warranty detail returned 401; authenticated foreign Branch B returned 404; Branch A invoice owner and Admin each received 200 and the exact database warranty row. Live profiles verified authenticated identities, and independent DB reads before/after confirmed no changes. Cleanup verified the exact fixture IDs absent. `WARRANTY-DETAIL-READ-OWNER-001` is passed; warranty transfer/delete/batch lifecycle, customer delivery, invoice stock policy and other Tasks 4–8 gates remain open or blocked.

## Task 5 warranty-code check authorization — 2026-12-01

Final guarded worker `warcod01` passed **1 Cypress case and 34 PostgreSQL-backed route checks**, exit code 0. Branch A and Public received 403 from the warranty-code existence check; Admin received 200 `{isUnique:false}` for the exact existing fixture code. DB roles and live profiles were verified, independent before/after reads showed no mutation, and exact cleanup passed. `WARRANTY-CODE-CHECK-AUTH-001` is passed; global expiry sweep was closed below, while remaining warranty policy/lifecycle cases remain open.

## Task 5 global warranty expiry authorization — 2026-12-01

Final guarded worker `warexp01` passed **1 Cypress case and 34 PostgreSQL-backed route checks**, exit code 0. A verified empty expired-Active baseline was followed by two exact expired Active test warranties, one per branch. Branch A's live request returned 403 and both remained Active; Admin received 200 / `updatedCount: 2`, and independent reads confirmed both exact rows became Expired. Exact fixture cleanup and runner cleanup passed. `WARRANTY-EXPIRY-AUTH-001` is passed; warranty transfer/delete/batch cases, invoice stock policy, customer follow-up delivery and other Task 5–8 gates remain open or blocked.

## Auth refresh browser assurance — 2026-12-01

Final reviewed guarded worker `authref04` passed **4 Cypress cases and 34 PostgreSQL-backed route checks**, exit code 0. Admin with missing access remained on `/admin/products`; Public with missing access redirected to `/dashboard`; Branch with expired access redirected to `/admin/branches/my`. A real Admin login-issued refresh token also succeeded through both the JSON body and preserved HTTP-only refresh cookie. Access was cleared before both paths; the body token matched the new HttpOnly access cookie, and each path passed a live profile check. Focused Cypress lint/type/format checks passed. Independent review found no material gap. Worker `authref03` is diagnostic only after review required a stronger body-path oracle.

Ledger rows `AUTH-REFRESH-001`, `AUTH-REFRESH-002` and `AUTH-REFRESH-003` are passed. Next, continue with BRANCH-OWN-001: browser-backed Public and Branch denial of foreign branch stock. Retain unresolved policy rows as blocked and preserve the attached development DB.

## Warehouse Admin-route role matrix — 2026-12-01

Final reviewed guarded worker wareauth02 passed **1 Cypress case and 34 PostgreSQL-backed route checks**, exit code 0. Public and Branch were each denied with 403 on all ten warehouse Admin routes after live identity verification. Admin rereads confirmed one exact warehouse and one stock row unchanged at quantity 7, and aggregate stock stayed 7. The denied create did not persist. Exact fixture cleanup and runner ownership audit passed. Worker wareauth01 is diagnostic only because its empty-list response assertion omitted the route's page and limit fields and failed before fixture creation.

Ledger row WARE-AUTH-001 is passed. Continue with the next unverified critical/high row; the ledger still contains many partial flows, and request/customer/cross-branch business policy rows remain blocked.

## Branch stock ownership browser matrix — 2026-12-01

Final guarded worker brstock09 passed **1 Cypress case and 34 PostgreSQL-backed route checks**, exit code 0. Branch A edited its own quantity from 6 to 9 and the UI retained it after reload and tab navigation. Live profiles were checked for Branch A and Public; both received 403 for all four Branch B stock operations (GET, POST, PUT and DELETE). Admin exact reads confirmed A=9, B=11 and total=20. Cleanup and the runner ownership audit passed. Independent review found no material gap.

Workers brstock06–brstock08 are diagnostic only: the first two stopped before fixture creation at the login hydration check, and the third reached the branch route but hit the default four-second page assertion. The final worker uses real API login/profile checks and a bounded route render wait. BRANCH-OWN-001 is passed; continue with the next critical/high ledger row while preserving policy blockers.

## Task 5 cross-branch invoice authorization — 2026-12-01

Final reviewed guarded worker invbfix05 passed **1 Cypress case and 34 PostgreSQL-backed route checks**, exit code 0. Branch A's verified live identity received 403 when it attempted to post a valid sale against Branch B's test stock. An independent Admin reread found no invoice for the exact test buyer/user; Branch B stock stayed at 13.

The test removed and verified only its invoice, stock, product and category fixtures. It disables retries on writes, validates invoice ownership against an Admin read before deletion, recovers setup IDs through unique slugs, and reports cleanup errors without suppressing Cypress failures. The independent re-review approved it after two fix rounds. invbrw01 and invbfix01 are diagnostics; invbfix05 verifies the final state.

Prisma printed that dotenv files were loaded during client generation. I did not inspect them; runner source supplies generate_only for generation and a separately provisioned environment to the isolated app child. No development database was used.

INV-BRANCH-001, BRANCH-DETAIL-001, INV-DETAIL-AUTH-001, BRANCH-AGG-001, PROD-WRITE-AUTH-001, PROD-EDIT-AUTH-001, PROD-DETAIL-AUTH-001 and ADM-FAQ-ROLE-001 are passed. Next, continue critical admin authorization with ADM-LIMIT-ROLE-001. Invoice stock-restoration policy, broader warranty lifecycle, customer follow-up delivery, and the integrated Task 7 journey remain open or blocked.

## Branch and invoice read authorization — 2026-12-01

Final reviewed guarded worker `brread01` passed 1 Cypress case and 34 PostgreSQL-backed route checks, exit code 0. Anonymous callers received 401; Public and foreign Branch A received 403 without buyer/phone disclosure; Branch B and Admin read the exact Branch B record, invoice list and invoice detail. Authenticated profiles were checked against seeded identities, and stock remained at quantity 3.

Focused ESLint, Cypress E2E types and Prettier passed. The test cleaned and verified its exact fixtures. Independent review approved after correcting the report to distinguish Branch B's product name/type assertions from Admin's product ID and amount assertions. The attached development DB was not used.

## Branch aggregate authorization — 2026-12-01

Final independently reviewed guarded worker `bragg06` passed 1 Cypress case and 34 PostgreSQL-backed route checks, exit code 0. Anonymous received 401; Public and Branch A received 403 on both Admin endpoints without test product or populated branch identity disclosure. Admin verified live identities and exact Branch A/B quantities 4 and 7, aggregate 11, and unchanged exact stock after denials.

Cleanup verified both stock rows and the exact product/category hierarchy absent; runner teardown succeeded. `bragg01`–`bragg05` are diagnostics only; their findings were corrected and the final cleanup behavior was re-reviewed. Focused ESLint, E2E types and Prettier passed.

## Product content write authorization — 2026-12-01

Final independently reviewed guarded worker `prodw03` passed 1 Cypress case and 34 PostgreSQL-backed route checks, exit code 0. Anonymous received 401; Public and Branch received 403 for specs, overview and FAQ writes, with no unique payload leakage and no persisted denied content. Admin wrote and independently read back the exact three content types.

Cleanup deleted the owned product and category, then verified product absence, empty specifications/FAQs, overview 404 and category absence. `prodw01` and `prodw02` are diagnostics only; the test SEO title length and cleanup timeout were corrected. Focused ESLint, E2E types and Prettier passed.

## Product specification and FAQ edit authorization — 2026-12-01

Final independently reviewed guarded worker `proded01` passed 1 Cypress case and 34 PostgreSQL-backed route checks, exit code 0. Anonymous received 401 and Public/Branch received 403 on both edit endpoints. Independent reads after each denial confirmed original specification/FAQ rows unchanged. Admin's exact edits were visible through Public reads; old values were absent.

Cleanup removed the owned product and category and verified product absence, empty specs/FAQs, overview 404 and category absence. Focused ESLint, E2E types and Prettier passed.

## Product overview detail authorization and storage — 2026-12-01

Final independently reviewed guarded worker `proddet03` passed 1 Cypress case and 34 PostgreSQL-backed route checks, exit code 0. Anonymous received 401 and Public/Branch received 403 for association create/update and detail deletion. Exact association reads showed no denied mutation; the two exact objects remained byte-identical.

Admin added B, changed the product's exact association set to B only, and deleted unassociated A. Direct object reads verified A returned 404 after Admin deletion and B returned 404 after cleanup. The exact product, association, details and objects were absent at cleanup. `proddet01`/`proddet02` are diagnostics; review findings were fixed and re-reviewed. Focused lint, E2E types and Prettier passed.

## Admin FAQ authorization — 2026-12-01

Final independently reviewed guarded worker `faqrole01` passed 1 Cypress case and 34 PostgreSQL-backed route checks, exit code 0. Anonymous received 401 and Public/Branch received 403 on FAQ list, create, detail, update and delete. After every denied matrix, exact Admin reads confirmed the original FAQ unchanged and the attempted FAQ absent.

Admin create/update/list/detail/delete persisted exact values; cleanup deleted only the exact FAQ and verified detail 404 and list absence. Focused ESLint, E2E types and Prettier passed. Next: ADM-LIMIT-ROLE-001; remaining critical/high rows and policy blockers stay open or blocked.

## Product amount-limits authorization — 2026-12-01

Final independently reviewed guarded Chrome worker `limauth03` passed 1 Cypress case and 34 PostgreSQL-backed route checks, exit code 0. Anonymous received 401; Public and Branch A received 403 on the exact product amount-limit PATCH. Exact Admin list/by-slug reads confirmed denied calls left minimum/maximum at 2/9; Admin persisted 4/12.

Cleanup verified the exact product and category/subcategory hierarchy absent. Review findings about captured-ID discovery/absence and NaN-permissive ID validation were fixed and re-reviewed. `limauth01` and `limauth02` are diagnostics; `limauth03` is the final evidence. Focused ESLint, E2E types and Prettier passed. No production edits, staging, commits, or attached development DB access.

Next: `ADM-PAGES-ROLE-001`. Remaining critical/high rows and policy blockers remain open or blocked.

## Admin page-manager authorization — 2026-12-01

Final independently reviewed guarded Chrome worker `pagesrole01` passed 1 Cypress case and 34 PostgreSQL-backed route checks, exit code 0. Anonymous received 401; Public and Branch A received 403 without `rowNames` or `subPages`; Admin received 200 with all seven expected editor types and blog/member/project collections. Focused ESLint, E2E types and Prettier passed. This read-only spec created no fixtures and did not access the attached development DB.

Next: `MEMBER-DELETE-AUTH-001`. Remaining critical/high rows and policy blockers remain open or blocked.

## Member deletion authorization — 2026-12-01

Final independently reviewed guarded worker `memdel7e2a4` passed 1 Cypress case and 34 PostgreSQL-backed route checks, exit code 0. Anonymous received 401; Public and Branch A received 403 for the exact member DELETE. Independent Admin reads showed the exact image-free member remained unchanged after denials. Admin deletion returned 200; the exact ID returned 404 and the public list omitted its ID and slug.

The test and cleanup use exact fixture identity; cleanup requires a verified Admin and empty image before deletion. Runner teardown, focused ESLint, E2E types and Prettier passed. No production edits, staging, commits, or attached development DB access.

Next: the home editor slider delete, showcase delete and showcase order authorization rows. Remaining critical/high rows and policy blockers remain open or blocked.

## Home editor mutation authorization — 2026-12-01

Final independently reviewed guarded Chrome worker `homefix02` passed 1 Cypress case and 34 PostgreSQL-backed route checks, exit 0. All nine anonymous/Public/Branch denials returned 401/403 with exact rows and PNGs unchanged. Admin slider and showcase deletion each removed the exact row and image; direct object reads returned 404. Admin showcase order persisted 71301→71303 with independent readback. Focused Vitest 31/31, ESLint and Prettier passed. Exact cleanup and runner teardown passed. The slider route handles current full keys and legacy filenames; showcase deletes its exact stored key and preserves the row on S3 failure. Canonical safe-ID validation prevents mismatched row/object deletes. Independent review approved. HOME-SLIDER-DELETE-AUTH-001, HOME-SHOWCASE-DELETE-AUTH-001 and HOME-SHOWCASE-ORDER-AUTH-001 are passed. Next: PROD-GRADE-UPDATE-AUTH-001 and PROD-GRADE-DELETE-AUTH-001; other Task 4–8 and policy rows remain open or blocked.

## Product grade update/delete authorization — 2026-12-01

Final independently reviewed guarded worker `gradeau02` passed 1 Cypress case and 34 PostgreSQL-backed route checks, exit 0. Cypress's Node-side HTTP client used the isolated app origin; no browser-issued fetch or CORS claim is made. Anonymous received 401; Public and Branch A received 403 for both grade PUT and DELETE. After all six denials, independent Admin grade-list reads showed the exact A/210000.25/0 row unchanged. Admin PUT persisted B/250000.75/5 with separate readback. Admin DELETE removed the exact ProductGradeId, confirmed absent by fresh list read. Exact fixtures and runner teardown passed. The `gradeau01` cleanup failure was a diagnostic 404-empty-list oracle mismatch, fixed and independently re-reviewed before `gradeau02`. Ledger rows PROD-GRADE-UPDATE-AUTH-001 and PROD-GRADE-DELETE-AUTH-001 are passed. Next: PROD-MEDIA-DELETE-AUTH-001; other Task 4–8 and policy rows remain open or blocked.

## Product creation recovery — 2026-12-02

Guarded Chrome worker `prodrec07` passed 2 Cypress cases and 34 PostgreSQL-backed route checks, exit code 0. The persisted partial-save journey created a product, uploaded and saved its images, persisted its overview, then received an injected 503 for the specification save. Independent reads confirmed the product and overview persisted while the specification list remained empty. The Admin wizard showed the exact incomplete product ID, retained the draft, disabled Create, and rejected another form submission. Exact product-image, product and category cleanup passed.

The second journey let the real product-create route commit and changed only the browser-facing response to a delayed 503. The test dispatched another submit while creation was pending, observed one create POST, verified the unconfirmed-state warning and retained draft, read the created product independently, and proved later submissions did not trigger another create or subsequent writes. `PROD-PARTIAL-001` is passed. `PROD-RETRY-001` remains partial: diagnostic `forceNetworkError` attempts produced a later create request, so this final post-commit 503 test does not establish literal dropped-connection behavior. `prodrec07` teardown passed; its worker artifact is absent and no runner process remains. Admin E2E types, focused zero-warning ESLint, Prettier, and application TypeScript checks passed. Next: `PROD-SPEC-INTEGRITY-001`.

## Product specification integrity — 2026-12-02

Final guarded Chrome worker `prodspec03` passed 3 Cypress cases and 34 PostgreSQL-backed route checks, exit code 0. The Admin edit form submitted a foreign product's exact specification ID; Cypress changed only that request field and forwarded it to the real endpoint, which returned 400. The form stayed open with the draft. Separate API reads and a read-only task scoped to the two exact runner-owned product IDs/slugs confirmed both original specs remained active and unchanged.

The same UI then submitted the valid existing spec update followed by an overlong title. PostgreSQL rejected the 1,001-character title against the 1,000-character column after the valid update was attempted; the route returned 500 and the direct database snapshot confirmed the transaction preserved both products' original specification rows. Exact product/category delete requests and guarded runner teardown passed; no worker artifact or runner process remains.

`prodspec01` and `prodspec02` are diagnostics only: Cypress evaluated request IDs before queued fixture-creation callbacks ran. Those test-only capture issues were deferred into Cypress callbacks and re-reviewed before `prodspec03`. Focused Cypress types, zero-warning ESLint and Prettier passed. `PROD-SPEC-INTEGRITY-001` is passed. Next: `PROD-FAQ-INTEGRITY-001`; other Task 4–8 work and policy rows remain open or blocked.

## Task 6 comments database and editorial replies — 2026-12-02

- The guarded runner now creates a separate `farabak_comments_test_*` database inside its newly initialized PostgreSQL cluster. It passes that exact loopback URL and the provisioned `psql` executable to `src/lib/comments/schema.test.ts`; the Admin app keeps its distinct `farabak_app_test_admin_*` database. Both databases are removed with the owned cluster.
- Final guarded Chrome worker `modreply02` passed 1 Cypress case, 34 PostgreSQL-backed route checks and all 4 comments migration/service tests. `MOD-DB-001` verified idempotent migration, constraints, legacy backfill and rollback. `MOD-DB-002` verified concurrent quota enforcement and the parent-hide/editorial-reply race. `MOD-DB-003` verified tied-timestamp cursor ordering, approved-only pagination, private-target denial and public projection without audit fields. These invariants were tested against real PostgreSQL through migration/service operations, not HTTP.
- The browser journey created an exact test article and alias parent comment, submitted an editorial reply from the Admin's public page, observed the pending reply hidden in a fresh anonymous page/API session, verified the parent link in the Admin queue, approved it, and confirmed the public reply projection contains no actor/reviewer/audit fields. Hiding the parent through Admin removed both parent and reply from anonymous page and API reads.
- `modreply01` is diagnostic only: Cypress passed, but teardown correctly refused to delete a tracked parent with a reply that the manifest did not describe. The manifest now records each exact `parentId`; cleanup verifies child and parent identities and deletes the tracked reply before its parent. `modreply02` teardown passed; its artifact directory is absent and no runner/browser process remains.
- `MOD-DB-001/002/003` and `MOD-EDITORIAL-REPLY-001` are passed. Product-request delivery remains blocked. The old 200 with a fabricated ID was false success; 501 is the correct interim fail-closed response. A durable Admin inbox is a candidate if this feature is intended, but receiver, access, retention and privacy rules need a product decision first.

## Partner price pagination — 2026-12-02

`PRICE-500-001` passed with guarded Chrome worker `pricepag01`: 1 Cypress case, 34 PostgreSQL-backed route checks, 4 comments migration/service tests, exit code 0. The runner created one exact category and 501 products in its fresh database. The category-scoped API returned 500 rows on page 1 without the oldest target and that exact target on page 2. The Branch and Admin partner-price pages each requested page 1 and page 2, and searching for the target displayed it on both screens. Cleanup verified and deleted exactly the 501 product IDs and the exact category; teardown passed, `.admin-e2e-artifacts/pricepag01` is absent, and no guarded runner process remains.

The shared all-pages loader has 3 passing Vitest cases. Admin E2E TypeScript, focused zero-warning ESLint and application TypeScript passed. This entry's next-step note was superseded by the warehouse policy evidence below; product-request delivery remains blocked on receiver/privacy policy.

## Product creation response loss after commit — 2026-12-02

`PROD-RETRY-001` passed with guarded Chrome worker `prodrec13`: 3 Cypress cases, 34 PostgreSQL-backed route checks and 4 comments migration/service tests, exit code 0. The Cypress Admin browser submitted an exact `e2enetworkdrop<suffix>` product. A runner-local proxy forwarded its authenticated POST to the isolated Next app, awaited the real response after the database commit, consumed the response body and destroyed the browser-facing TCP socket without sending HTTP bytes. The browser observed a network error; an independent read found the exact committed product. The wizard displayed its unconfirmed warning, retained the exact name/slug, stayed disabled and issued no repeated create or follow-up image/overview writes after a second submit attempt.

The loopback proxy accepts only POST `/drop-after-commit` with the exact test slug pattern and forwards to the runner manifest's local app origin. Exact product, images and category cleanup passed. Runner teardown passed; `.admin-e2e-artifacts/prodrec13` is absent and no guarded runner process remains. The earlier `prodrec11` is diagnostic for accessing config values through disabled `Cypress.env()`, and `prodrec12` is diagnostic for the runner's Cypress environment allowlist; both were cleaned. Admin E2E types and focused zero-warning ESLint passed. The warehouse row named as next in this dated entry is completed in the later update.

## Execution update — 2026-12-02: home editor consumers and warehouse deletion policy

- [x] `HOME-CONSUMER-001` and `HOME-LEGACY-DATA-CONSUMER-001`: guarded Chrome worker `homelegacy02` passed 2 Cypress cases, 34 PostgreSQL-backed route checks and 4 comments tests, exit 0. The Admin editor displayed the exact test slider and showcase product; the active public homepage omitted both unique markers from visible content and server-rendered HTML. This verifies current data consumption without deciding whether the legacy editor should be reconnected or retired.
- [x] `WARE-USED-DELETE-001`: the user chose to block deletion while stock remains. `warefinal01` passed 1 focused Cypress case, 35 PostgreSQL-backed route checks and 4 comments tests, exit 0. Cypress stubbed the documented 409 response for the Admin interaction and verified the confirm action, localized error and visible rows; a separate real DELETE request returned `WAREHOUSE_HAS_STOCK`. Independent DB reads verified target/sibling quantities 5/7 and aggregate 12. A row lock and inventory check run in one transaction; the run verified sequential behavior and makes no separate concurrent-race claim. Exact cleanup and teardown passed; `.admin-e2e-artifacts/warefinal01` is absent and no runner process remains.
- `wareblock01`, `warepolcy01` and `waretrace01` are diagnostics only: the full inventory spec exceeded the runner's Cypress timeout, then the first focused interaction stalled at the browser delete step. `waretrace01` confirmed login, fixture setup and page load completed before the modal/request step. The final focused case separated the UI contract check from its real route request. `wareapipol01` separately passed API-only with 35 PostgreSQL route checks and 4 comments tests.
- Focused warehouse Vitest tests passed 7/7; Admin E2E types, focused zero-warning ESLint, Prettier and application TypeScript passed. Continue with open Task 4–8 scenarios and unresolved product-request, warranty, invoice, role-revocation and cross-branch decisions. Overall admin assurance remains partial.

## Task 4 blog lifecycle and cache invalidation — 2026-12-02

- [x] `BLOG-LIFECYCLE-001` and `BLOG-HTML-SANITIZATION-001`: final guarded Chrome worker `bloglife16` passed 4 Cypress cases, 35 PostgreSQL-backed route checks, 4 comments migration/service tests and the runner HTTP access suite, exit 0. Admin created a Draft and category, published, edited metadata and HTML, republished, then unpublished and deleted the exact article. Anonymous browser and raw HTML checks verified the published content was visible, then checked for absence of the article, SEO title/description and content markers after deletion and again after exact category cleanup. The sanitizer preserved benign content, removed scripts, event handlers and `javascript:` links, and the execution sentinel remained unset.
- The run isolated stale article metadata after category deletion: its delete route used the `"max"` stale-while-revalidate profile. Both category-delete branches now expire `TAGS.blogs` and `TAGS.sitemap` immediately, matching the article update/delete routes. Focused category/update/delete route tests passed 27/27. App TypeScript, Admin E2E TypeScript, focused zero-warning ESLint and Prettier passed.
- Exact article/category cleanup and teardown passed; `.admin-e2e-artifacts/bloglife16` is absent and no runner process remains. `bloglife13` is a diagnostic only: the unrelated comments PostgreSQL concurrency check failed before Cypress; a fresh runner passed all suites. Next: `BLOG-QR-ACCESS-001`. Product-request delivery and broader Task 4–8 scenarios/policies remain open or blocked; overall assurance remains partial.

## Task 4 blog QR access — 2026-12-02

- [x] `BLOG-QR-ACCESS-001`: final guarded Chrome worker `blogqr03` passed 5 Cypress cases, 35 PostgreSQL-backed route checks, 4 comments migration/service tests and the runner HTTP access suite, exit 0. Admin created a unique no-limit key for a Draft article. Missing and wrong keys returned 404; the matching key served exact Draft content through anonymous API and page routes without echoing the key. Admin's modal displayed the no-expiry state. Removing the key cleared exact fields and immediately denied the old key through API and page routes.
- The UI sends `"never"`; the API now stores null for no expiry while older `"never"` values remain valid. A shared policy gate keeps Draft articles private without a matching key, permits a valid matching QR key, and rejects malformed/expired dates in both the API and page. QR create/delete expires blog and sitemap tags immediately. Focused QR/API/page/blog-data tests passed 31/31; app/Cypress TypeScript, focused zero-warning ESLint and Prettier passed.
- Exact blog/category cleanup and teardown passed; `.admin-e2e-artifacts/blogqr03` is absent and no runner process remains. `blogqr01` and `blogqr02` are diagnostics only: assertions targeted a read model without QR fields and a modal button needed scrolling; corrected test passed in `blogqr03`. Product-request delivery remains blocked; Task 4–8 and overall assurance remain partial.

## Shared Admin fixture repair and warranty follow-up — 2026-12-05

The guarded full Electron rerun fulladmin7 completed 55 specs and 112 cases: 102 passed, 10 failed across 8 specs. PostgreSQL route checks passed 41/41 and comments checks 4/4. The settings spec passed 4/4 after it began restoring the seeded Admin password and second Admin role. Warehouse deletion and warranty code/detail/expiry checks passed. The suite remains red; project-lifecycle, warehouse-authorization and warehouse-legacy-authorization are confirmed among the failures, with five other failing specs still to triage.

WARRANTY-TRANSFER-BRANCH-001 passed in wtran02: a Branch cannot transfer its owned warranty to another Branch. The request returns 403 and PostgreSQL readback confirms the warranty and both stock quantities remain unchanged. WARRANTY-CODE-BRANCH-PREFIX-001 passed in wcode03: Branch prefix ownership is enforced on single and batch code generation, Public is denied, Admin generation remains available, and 100/101-code requests return 100 distinct codes. Both guarded workers passed 41 route checks and 4 comments checks; the focused warranty single-code route suite passed 7/7.

The ledger now has 199 scenarios (195 passed, 2 blocked, 2 not applicable) and zero unmapped handler methods. Product-request delivery remains intentionally unavailable. Task 5 warranty deletion/restoration and additional invoice/warranty consistency cases, Task 7 journeys, the remaining full-suite failures, CI, repeatability, accessibility/resilience and independent review remain open. Do not report the Admin panel as fully assured.

## Admin warranty transfer positive path — 2026-12-05

Guarded worker wtran03 passed 3 Cypress cases, 41 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. In the exact fixture, Branch B's attempt to transfer its warranty to Branch A returned 403 and left the warranty and stock unchanged. Admin's transfer returned 200, changed the warranty's branch to Branch A, and moved exactly one unit: Branch A 3→2 and Branch B 4→5. Independent database reads verified the final warranty and both stock rows; exact fixture cleanup and runner teardown passed. Branch-denial evidence from wtran02 is retained in the ledger. This closes the authorized Admin transfer path; warranty deletion/restoration and other Task 5 cases remain open.

## Final-gate reconciliation — 2026-12-05

Guarded `fulladmin12` passed 119/120 cases; the template-step readiness race was fixed. Focused `specorder14` passed 2/2, but `fulladmin13` then passed the template cases and had one category-hierarchy failure (119/120). The ordered category group `catord03` passed all 15 cases, with PostgreSQL route and comments checks green. The full Admin suite remains red and repeatability is not established.

The full Vitest run reported 1,833 passed, 119 failed and 5 skipped across 315 files. A separate direct route-test command reached Prisma through the test environment instead of the intended mock and reported a missing `Client.AuthVersion` column. It returned before route mutations; the target database is unverified, so no additional direct Vitest run is safe until the mock/runner boundary is repaired. The focused proxy-auth suite had passed 9/9 before this isolation finding.

Application TypeScript, Admin E2E types/lint, targeted formatting, coverage unit tests (6/6), strict route-to-ledger reconciliation (147 route files, 56 Admin specs, 89 API references, zero unmapped handler methods), and default `pnpm lint:ci` passed. Before the new Branch quote-value row, the ledger had 200 scenarios: 195 passed, 3 blocked and 2 not applicable. Overall assurance remains partial; the reversed full-suite run, safe full Vitest recovery, remaining resilience/accessibility work, CI integration, independent review and warranty deletion policy remain open.

Guarded Chrome worker `invquote02` passed 2 Cypress cases, 41 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. Its Branch sale journey changed only the outgoing invoice values after the UI displayed its catalog quote; the real POST and independent Branch invoice history reads preserved the submitted total of 7654321 and detail price/total_price of 543211. `INV-BRANCH-CLIENT-VALUES-001` is passed. This verifies the selected client-value behavior and does not claim price or arithmetic integrity. The strict coverage rerun passes at 201 scenarios, 147 route files, 56 Admin specs and 89 API references, with zero unmapped handler methods. The ledger totals 196 passed, 3 blocked and 2 not applicable.
