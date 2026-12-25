# Admin API coverage reconciliation — 2026-12-03

## First strict scan

The new checker validates the scenario ledger, test-path existence, referenced API route handlers and methods, and focused/skipped Cypress markers. Its six unit tests pass. The first repository scan found 147 API route files, 54 Admin Cypress specs and 182 ledger scenarios. It found no duplicate IDs, unclassified statuses, missing test files, unmapped ledger paths, or focused/skipped spec markers.

At the initial scan, `pnpm test:admin:e2e:coverage` exited nonzero because 27 discovered handler methods did not map to a scenario row. The listed endpoints were candidates for review; the inventory did not establish that each was an active, intended Admin action. The latest review and disposition are below.

## Handler methods from the initial scan

This is the original 27-method list from the initial scan. See the latest reconciliation below for current dispositions.

| Route method                                    | Initial disposition                                               |
| ----------------------------------------------- | ----------------------------------------------------------------- |
| `GET /api/activities`                           | Needs caller and read-outcome review                              |
| `POST /api/admin/branches`                      | Needs Branch lifecycle coverage or legacy classification          |
| `GET /api/admin/branches/check-product`         | Needs caller and result review                                    |
| `GET /api/admin/branches/list`                  | Needs caller and result review                                    |
| `GET /api/admin/branches/my/invoices`           | Needs Branch invoice-list persistence/readback coverage           |
| `GET /api/admin/branches/my/requests`           | Needs caller review; product-request delivery remains unavailable |
| `GET /api/admin/branches/my/stock`              | Needs Branch self-service stock read coverage                     |
| `GET /api/admin/branches/product-quantity/{}`   | Needs aggregate quantity read review                              |
| `DELETE /api/admin/branches/{}`                 | Needs deletion ownership and dependent-row coverage               |
| `GET /api/admin/products/all`                   | Needs caller and pagination/read-outcome review                   |
| `GET /api/admin/products/{}/branches`           | Needs branch-association read coverage                            |
| `GET /api/admin/warehouses/product-quantity/{}` | Needs warehouse quantity read coverage                            |
| `DELETE /api/admin/warehouses/{}/products/{}`   | Needs exact assignment deletion coverage                          |
| `POST /api/admin/warranty/generate`             | Needs single-code generation coverage                             |
| `GET /api/admin/warranty/requests`              | Needs warranty request queue mapping                              |
| `GET /api/admin/warranty/statistics`            | Needs statistics persistence/readback coverage                    |
| `PATCH /api/auth/profile`                       | Needs profile-update lifecycle mapping                            |
| `GET /api/contact-us`                           | Needs caller and read-only outcome review                         |
| `PUT /api/contact-us`                           | Needs caller and mutation outcome review                          |
| `GET /api/exchangeRate`                         | Needs caller and unavailable-state mapping                        |
| `POST /api/invoice/clear`                       | Needs caller and exact deletion/clear semantics review            |
| `GET /api/invoice/retrieve`                     | Needs caller and exact read outcome review                        |
| `POST /api/invoice/save`                        | Needs caller and persistence outcome review                       |
| `GET /api/landingPage/showcase_products`        | Needs Admin editor readback mapping                               |
| `POST /api/landingPage/showcase_products`       | Needs active-editor mutation mapping                              |
| `GET /api/landingPage/sliders`                  | Needs Admin editor readback mapping                               |
| `GET /api/products/getProductType/{}`           | Needs caller and result review                                    |

## Gate status

The checker implementation and structural ledger reconciliation are in place. The strict completion gate remains open until each candidate is mapped to a passed or explicitly blocked scenario and the strict command is green. Human review is still required for dynamic UI calls and routes that may be legacy or unreachable.

## Final coverage gate — 2026-12-03

The Branch invoice history read is now exercised in the guarded Chrome journey. Worker `brlist02` passed both Cypress cases, 36 PostgreSQL route checks, 4 comments checks, and HTTP/password-reset integration. As Branch, the test read the exact newly created invoice, its submitted lines, and the exact warranty codes; as Admin, the same endpoint returned 401. The related journey row now maps `GET /api/admin/branches/my/invoices`.

The existing warranty queue test already asserts the exact request in the GET response, resolves it through PUT, and confirms the code disappears after reload. Its ledger row now maps both methods.

Existing passed browser evidence also closes seven additional method mappings: Admin activity GET/PUT; Branch aggregate product quantity GET; warehouse product quantity GET and exact warehouse assignment DELETE; and home editor GET/POST for slider and showcase rows. The exact test rows are `ACTIVITY-UPDATE-ADMIN-001`, `BRANCH-STOCK-OWNERSHIP-001`, `WARE-GRADE-MERGE-ROW-IDENTITY-001`, and `HOME-CONSUMER-001`.

## Latest reconciliation — 2026-12-03

The guarded Branch lifecycle flow now covers POST `/api/admin/branches` and DELETE `/api/admin/branches/{branchId}`. Final worker `brlife06` passed 1 Cypress case, 36 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. It verified the exact empty branch and owner association, the Public → Branch → Public role transition, and exact absence after deletion. Earlier diagnostics were due to a test expectation assigned to the wrong role-transition phase; no product change was required.

The Branch invoice product check now verifies invoice ownership before revealing whether its details contain a ProductId. The foreign-invoice case failed before the fix and now returns 403; the owned invoice returns the expected product result. Focused route tests passed 3/3 and guarded worker `brcheck01` passed 36 PostgreSQL route checks, 4 comments checks and HTTP/password-reset integration. Warranty candidate-code generation now has six focused route-contract tests, covering Admin/Branch access, collision retry and error cases.

Source review found no current `src/` or Cypress caller for `/api/admin/branches/list` or `/api/admin/products/{productId}/branches`. Current UI callers use the paginated branch endpoint, `/api/admin/branches/product-stock`, or the existing Branch stock journey. These two source-reviewed legacy paths are explicitly marked `not-applicable` for current in-repository flows; the endpoints remain exported and role-gated.

The final strict checker passes: 147 API route files, 55 Admin Cypress specs, 89 API references in Admin/shared source, 196 ledger scenarios (187 passed, 7 blocked, 2 not applicable), and zero handler methods without a mapped scenario. The six checker unit tests pass. This closes API-to-ledger mapping only. Product-request delivery remains blocked under the user's decision; resilience/accessibility, full repeatability, CI, guarded production build and independent review remain open.

## Latest reconciliation — 2026-12-05

The ledger now contains 204 scenarios (199 passed, 3 blocked, 2 not applicable). Strict reconciliation passes with 147 API route files, 56 Admin Cypress specs, 89 Admin/shared API references and zero handler methods without a scenario. New mapped rows cover orphan Branch denial on `/api/admin/branches/list`, atomic rollback of last-branch deletion when role revocation fails, and Admin warranty deletion with unchanged stock. The coverage checker unit suite passes 6/6. This closes the route-to-ledger mapping gate only; broader flow completeness and final assurance gates remain open.

## Latest reconciliation — 2026-12-10

Strict reconciliation now passes for 211 ledger scenarios (206 passed, 3 blocked, 2 not applicable), 147 API route files, 57 Admin Cypress specs, 89 Admin/shared API references and zero unmapped handler methods. This verifies API-to-ledger mapping and no focused/skipped Admin specs; it does not close the broader flow-completeness gates. Product-request delivery remains unavailable by user choice, and outbound warranty follow-up remains unverified. Domain-isolated suites, remaining Task 1–8 scenarios, accessibility/resilience, safe full Vitest recovery, CI and final independent review remain open.
