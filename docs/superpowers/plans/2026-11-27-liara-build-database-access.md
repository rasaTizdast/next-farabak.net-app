# Liara Build Database Access Fix

> **For agentic workers:** Execute this plan in the current approved task; preserve unrelated working-tree edits.

**Goal:** Let Liara build the app in Germany without requiring the build container to reach DBaaS, while preserving database-backed content at runtime.

**Architecture:** Production `generateStaticParams` returns one placeholder per dynamic catalog route so Cache Components can validate the route without querying Prisma. Placeholder renders stop before data access; real catalog params remain request-time. Public static pages that read Prisma call `io()` within an existing loading/Suspense boundary. Database-backed API handlers and sitemap routes use request-time APIs so failed build-time queries are not baked into their output.

**Tech Stack:** Next.js 16 App Router, Cache Components, Prisma, Liara.

**Spec:** The failed `liara deploy --debug` logs and the repository's current `AGENTS.md` instructions.

## Global Constraints

- Preserve unrelated working-tree edits.
- Keep the database hostname and credentials unchanged.
- Do not add or run tests unless requested; the deploy build is the verification for this task.
- Keep the app serving from its existing runtime location.
- Keep `liara.json` build location set to `germany`.

---

### Task 1: Remove build-time database access from catalog routes

**Files:**
- Modify `src/lib/data/catalog-static-params.ts` to supply production build placeholders while retaining the existing development path behavior.
- Modify category, subcategory, and product route pages to short-circuit placeholder metadata/page renders before Prisma calls.
- Reuse existing route `loading.tsx` boundaries and product skeletons so runtime params render under Suspense.
- Defer database reads on public activity, member, project, FAQ, and blog index pages until requests.
- Keep the database-backed public GET handlers and both sitemap endpoints request-time.

**Interfaces:**
- Catalog pages keep their existing URL params and runtime data functions.
- Sitemap output continues to use `getSitemapUrls()` and its cache tags/lifetime.

- [x] Use the installed Next.js 16 docs for `generateStaticParams`, dynamic routes, `io`/request-time rendering, metadata, and sitemap behavior.
- [x] Defer build-time database access from catalog static params and public static data pages.
- [x] Keep Liara build location in Germany and leave database host and credentials unchanged.
- [x] Deploy successfully; Liara completed all 163 static pages and created an active release.
- [x] Verify the live homepage, DB-backed public APIs/pages, and both sitemap endpoints return HTTP 200.

## Diagnosis

The configured PostgreSQL service was `ON / OK`, and the existing app remained active. The Germany build container could not connect to its configured database endpoint. Next.js prerendering then invoked `generateStaticParams` and several public database-backed page/route handlers during deployment. This was build-time network access, not a database outage or an error in the uncommitted HTML sanitizer changes.
