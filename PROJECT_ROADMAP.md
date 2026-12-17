# Talent Hunt — Detailed Implementation Roadmap

> **Reference:** Companion execution checklist to [PROJECT_MEMORY.md](PROJECT_MEMORY.md) and [`.agent/rules/talent-hunt-design-and-continuity.md`](.agent/rules/talent-hunt-design-and-continuity.md).
>
> **UI Protection Constraint:** Every frontend task below MUST strictly follow the approved **black-and-white UI design system** (`#FFFFFF`, `#111111`, `#000000`, `#737373`, `#FAFAFA`, `#E5E5E5`, `#F5F5F5`, Inter/Geist typography) while **preserving natural colours on all user-uploaded talent photos, videos, artworks, and competition banners**.

---

## Already Completed (Excluded from Remaining Build Schedule)

- **Phase 0 (Completed 2026-12-16):** Created `PROJECT_MEMORY.md` and `.agent/rules/talent-hunt-design-and-continuity.md`.
- **Task 0.1 (Completed 2026-12-16):** Audited `d:\Talent Hunt Production` (confirmed greenfield workspace), categorized all 17 features as _Not implemented_, and documented baseline findings in `PROJECT_MEMORY.md`.
- **Task 0.2 (Completed 2026-12-16):** Created this detailed implementation checklist (`PROJECT_ROADMAP.md`).
- **Task 1.1 & Task 1.2 Scaffolding Foundation (Completed 2026-12-16):** Initialized isolated `.git` (`main`), `.gitignore`, `.env.example`, root scripts (`package.json`, `tsconfig.base.json`, Prettier), `apps/web` (Next.js 16 + React 19 + TypeScript + Tailwind 4 + shadcn/ui starter), and `apps/api` (NestJS 12 + TypeScript + Prisma 6 PostgreSQL + Zod env + `GlobalHttpExceptionFilter` + `GET /api/health`). _(Note: Vitest/Playwright runner setup and live PostgreSQL DB migration baseline remain pending under `Task 1.2b / 1.6`.)_
- **Task 1.3 Protected B&W Design System Tokens & Typography (Completed 2026-12-16):** Codified approved monochrome tokens (`#FFFFFF`, `#111111`, `#000000`, `#737373`, `#FAFAFA`, `#E5E5E5`, `#F5F5F5`) in `apps/web/src/lib/design-tokens.ts` and Tailwind v4 `@theme inline` (`globals.css`), established Inter typography hierarchy (`th-display`..`th-overline`), added `.talent-media` natural-colour protection, added `/design-system` preview, and verified via `test:tokens` (`3/3`), `typecheck`, `lint`, and `next build`.
- **Task 1.4 Core Monochrome UI Primitives & Natural-Colour `TalentMedia` Container (Completed 2026-12-16):** Built accessible monochrome UI primitive library (`apps/web/src/components/ui/*`) powered by `radix-ui`, implemented `TalentMedia` (`apps/web/src/components/media/talent-media.tsx`) with natural colour preservation + CLS prevention + loading/error states, added Vitest + React Testing Library (`7/7` passing tests), and expanded `/design-system` preview.
- **Task 1.5 Responsive Application Shell, Navigation & Public Landing Page (Completed 2026-12-16):** Implemented `AppShell`, sticky desktop/mobile-drawer `Navbar`, fixed mobile bottom `MobileNav`, `Footer`, and public Talent Hunt landing page (`/`) featuring natural-colour `TalentMedia` showcase compositions, interactive category `Tabs`, Talent Arena pillars, and Opportunities Marketplace overview. Verified via Vitest (`11/11`), token tests (`3/3`), `typecheck`, `lint`, `format:check`, and `next build`.
- **Task 1.6 Database Connection, ORM Setup & Health-Check Baseline (Completed 2026-12-16):** Connected local PostgreSQL 19.0 (`postgresql-x64-19`, `talent_hunt_dev`), added `SystemMetadata` foundation model, applied initial migration `20261216121837_init_foundation`, verified `PrismaService` connect/disconnect lifecycle, verified live `GET /api/health` (`200` connected / `503` simulated unavailable / `200` recovery), and passed `test:api` (`3/3`), `lint`, `typecheck`, and `build:api`.
- **Task 2.1 User Registration & Secure Password Hashing (Completed 2026-12-16):** Added `User`, `UserRole`, and `AccountStatus` models (`20261216124325_add_users_registration`), `AuthModule` with `PasswordService` (`argon2` Argon2id) and `POST /api/auth/register` (`201` safe DTO, `409` duplicate + `P2002` protection), `/register` monochrome page, `apiFetch` validation-array fix, and automated API (`8/8`) + Web (`15/15` + `3/3`) tests.
- **Task 2.2 Authentication Sessions & Secure HTTP-Only Cookies (Completed 2026-12-16):** Added `Session` (`sessions`) model (`20261216125317_add_auth_sessions`), `SessionService` (SHA-256 hashed 32-byte CSPRNG tokens), `cookie.utils.ts`, `OriginCsrfGuard`, `LoginDto`, `POST /api/auth/login` (`PENDING_VERIFICATION`/`SUSPENDED` rejection + generic `401` + HTTP-only `th_session` cookie), `GET /api/auth/me`, `POST /api/auth/logout`, `/login` monochrome page, `AuthProvider` (`useAuth`), `Navbar`/`Footer` auth actions, and live PostgreSQL HTTP session verification.
- **Task 2.3 Email Verification & Password Reset (Completed 2026-12-16):** Added `AuthToken` (`auth_tokens`) & `AuthTokenType` (`20261216133834_add_auth_tokens`), `EmailModule` (`disabled`/`smtp`/`resend` + monochrome HTML/text `email.templates.ts`), `AuthTokenService` (atomic single-use SHA-256 tokens + session revocation on reset), `AuthRateLimitService`, verification & reset endpoints (`/api/auth/verify-email/*`, `/api/auth/password-reset/*`), `/verify-email`, `/forgot-password`, `/reset-password` UIs, registration resend + login links, backend (`11/11`) + frontend (`24/24` + `3/3`) tests, and live PostgreSQL HTTP verification.
- **Task 2.4 Role-Based Access Control (RBAC) & Authorization Architecture (Completed 2026-12-16):** Extended `UserRole` (`SUPER_ADMIN`) & added `Role`, `Permission`, `RolePermission`, `UserRoleAssignment`, `RoleAuditLog` (`20261216135417_add_rbac_roles_and_permissions`), catalog seed (`apps/api/prisma/seed.cjs` / `npm run prisma:seed`), `RbacCoreModule`/`RbacModule`, `RbacService`, `RbacGuard`, `SessionAuthGuard`, `/api/rbac/*` endpoints, `apps/web/src/lib/rbac.ts`, `RoleGuard`, `AuthorizedOnly`, role-aware `Navbar`, backend (`14/14`) + frontend (`27/27` + `3/3`) tests, and live PostgreSQL RBAC verification.
- **Task 2.5 Multi-Step User Onboarding & Profile Setup (Completed 2026-12-16 — Stage 2 Complete):** Added `UserProfile`, `TalentCategory`, `Skill`, `TalentProfile`, `TalentProfileCategory`, `TalentProfileSkill`, and `RecruiterProfile` (`20261216141038_add_onboarding_and_taxonomy`), seeded 12 categories + 26 starter skills, built `MediaModule` (`MediaStorageService` + magic-byte validation), implemented `/api/onboarding/*` endpoints & `onboardingComplete` session status, built adaptive monochrome `/onboarding` multi-step wizard, added `RoleGuard requireOnboarding`, and verified backend (`18/18`), frontend (`31/31` + `3/3`), and live PostgreSQL onboarding flows.
- **Task 3.1 Public Creator Profiles & Shareable Profile Pages (Completed 2026-12-16):** Added `ProfileVisibility` (`PRIVATE` default, `PUBLIC`) to `UserProfile` (`20261216142653_add_profile_visibility`), implemented `ProfilesModule` (`GET /api/users/:username/public-profile` with `Cache-Control: no-store`, normalized/reserved username handling, strict eligibility rules restricting public pages to verified active completed `TALENT` profiles, and explicit public allowlist excluding emails/hashes/tokens/IDs), built `/u/[username]` dynamic route (`apps/web/src/app/u/[username]/page.tsx`, `not-found.tsx`, `PublicCreatorProfileView`, `buildPublicProfileMetadata` SEO/Open Graph) with restrained empty Portfolio/Achievements placeholders and natural-colour avatar rendering, and verified backend (`27/27`), frontend (`38/38` + `3/3`), and live PostgreSQL HTTP flows.
- **Task 3.2 Profile Editing, Visibility Controls & Profile Management (Completed 2026-12-16):** Implemented `GET`/`PATCH /api/profiles/me` (`MyProfileController`/`MyProfileService`, `UpdateMyProfileDto`, shared `profile-mapper.utils.ts`) enforcing `TALENT` RBAC, CSRF/auth, mass-assignment rejection, partial saves, preserved `avatarUrl`, username uniqueness, and server-side public eligibility; built monochrome `/settings/profile` (`ProfileSettingsManager` + confirmation `Dialog` + live `PublicCreatorProfileView` preview) + `Navbar` link; verified via backend (`31/31`), frontend (`42/42` + `3/3`), and live PostgreSQL HTTP checks. (Avatar/cover & general media uploads remain scoped to `Task 3.3`.)
- **Task 3.3 Media Upload, Storage & Processing Infrastructure (Completed 2026-12-16):** Added `MediaAsset`, `MediaResourceType`, `MediaCategory`, `MediaProcessingStatus`, and `UserProfile` cover/asset columns (`20261216151715_add_media_assets_and_profile_cover`); extended magic-byte, MIME, size, duration, and dimension validation (JPEG/PNG/WebP/MP4/WebM); built signed upload authz/completion/failure/multipart/list/delete endpoints (`/api/media/*`) with Cloudinary SHA-1 signature verification (`timingSafeEqual`), natural-colour delivery variants, and profile avatar/cover replacement & deletion cleanup; built `ProfileMediaUploader` (progress, cancel, retry, remove) on `/settings/profile` and cover rendering on `/u/[username]`; verified via backend (`36/36`), frontend (`46/46` + `3/3`), live PostgreSQL HTTP checks, and **Pre-Task 3.4** live external Cloudinary API integration tests.
- **Task 3.4 Portfolio Gallery CRUD & Natural-Colour Showcase Grid (Completed 2026-12-16):** Added `PortfolioItem` (`portfolio_items`, migration `20261216155724_add_portfolio_items`), `PortfolioModule` (`/api/portfolio/me`, `/api/portfolio/me/:id`, `POST /api/portfolio`, `PATCH /api/portfolio/reorder`, `PATCH /api/portfolio/:id`, `DELETE /api/portfolio/:id`) enforcing `TALENT` + `portfolio:manage_self`, CSRF, owner-scoped `READY` media verification, non-whitelisted field rejection, and two-way media reference protection (`MediaService.deleteAsset` returns `409 Conflict` while referenced; `PortfolioService.deleteItem` cleans up unreferenced assets only); integrated `PUBLIC` portfolio items into `ProfilesModule` and `/u/[username]` (`PublicCreatorProfileView` gallery + natural-aspect modal); built monochrome `/settings/portfolio` (`PortfolioManager`) + `Navbar` & profile-settings navigation; verified via backend (`43/43`), frontend (`50/50` + `3/3`), and live PostgreSQL HTTP checks (Playwright E2E pending Stage 10).
- **Task 3.5 Achievements, Recognition & Official Platform Badges (Completed 2026-12-16 — Stage 3 Complete):** Added `Achievement`, `AchievementVerificationAudit`, `Badge`, and `UserBadge` (`20261216162248_add_achievements_and_badges`), expanded `rbac.catalog.ts` (`achievement:manage_self`, `achievement:verify`, `badge:issue`) and seeded 6 official badge milestones (`seed.cjs`); built `RecognitionModule` (`/api/achievements/*`, `/api/badges/*`) enforcing `UNVERIFIED`/`PRIVATE` defaults, immutable verification audit logs, reviewer verification separation, anti-tamper reset on post-approval claim edits, self-award & duplicate-award prevention, and two-way achievement media reference protection; integrated `AchievementsManager` inside `/settings/profile` and distinct platform badges + verified/unverified achievements on `/u/[username]`; verified via backend (`48/48`), frontend (`53/53` + `3/3`), and live PostgreSQL HTTP checks (Admin verification UI console scheduled in Stage 8; Playwright E2E pending Stage 10).
- **Task 4.1 Post Creation, Editing & Deletion (Completed 2026-12-17):** Added `Post` & `PostMedia` (`20261217050813_add_social_posts`), `PostsModule` (`POST /api/posts`, `GET /api/posts/me`, `GET /api/posts/:id`, `PATCH /api/posts/:id`, `DELETE /api/posts/:id`) enforcing `TALENT` + `content:publish_self`, CSRF, owner-scoped `READY` media verification, active category checks, `PUBLIC`/`PRIVATE` visibility (deferring `FOLLOWERS_ONLY` to `Task 4.5`), and soft deletion (`deletedAt`), extended `MediaService` two-way reference protection for active posts (`409` on direct delete; safe cleanup on post edit/delete), built monochrome `/settings/posts` (`PostComposerManager` with existing media picker, inline signed upload, attachment ordering, natural-colour `TalentMedia` previews, edit & delete confirmation) + `Navbar` link, and verified via backend (`53/53`), frontend (`55/55` + `3/3`), and live PostgreSQL HTTP checks (Playwright E2E pending Stage 10).
- **Task 4.2 Public Discovery Feed (Completed 2026-12-17 — Following Feed Deferred to Task 4.5):** Added `FeedModule` (`GET /api/feed`, `GET /api/feed/categories` with `Cache-Control: no-store`, keyset cursor pagination, active category filtering, strict `PUBLIC`/non-deleted/verified-onboarded-`TALENT`/`READY`-media filtering, and `400` rejection for malformed cursors or `tab=following`), built monochrome `/feed` (`FeedView`, `FeedCard` with natural-colour `TalentMedia`, creator `/u/[username]` links, category pills, `Load More`, skeletons, empty/error states, and disabled Following tab), updated `Discover` nav link to `/feed`, and verified via backend (`56/56`), frontend (`57/57` + `3/3`), and live PostgreSQL HTTP checks (Playwright E2E pending Stage 10; `tab=following` pending Task 4.5).
- **Task 4.3 Likes & Saved Posts (Bookmarks) (Completed 2026-12-17):** Added `PostLike` & `PostBookmark` (`20261217060750_add_post_likes_and_bookmarks` + `BEFORE DELETE ON users` like-count reconciliation trigger), seeded `content:engage` permission across all 6 roles, built `EngagementModule` (`POST`/`DELETE /api/posts/:id/like`, `POST`/`DELETE /api/posts/:id/bookmark`, `GET /api/saved`), added 2-query batched `viewerHasLiked` / `viewerHasBookmarked` to `FeedModule`, added optimistic Like/Bookmark + rollback & guest prompt to `FeedView`/`FeedCard`, built `/saved` (`SavedPostsView`) + `Navbar` link, and verified via backend (`59/59`), frontend (`61/61` + `3/3`), and live PostgreSQL HTTP + concurrent `Promise.all` checks (Playwright E2E pending Stage 10).
- **Task 4.4 Comments System (Completed 2026-12-17):** Added `PostComment` (`20261217062941_add_post_comments` + combined `BEFORE DELETE ON users` like & comment reconciliation trigger), extended `AuthRateLimitService` (`enforceUserActionLimit`), built `CommentsModule` (`GET`/`POST /api/posts/:id/comments`, `PATCH`/`DELETE /api/posts/:id/comments/:commentId` with `1–1000` char validation, newest-first cursor pagination, author-only edit, comment-author/post-owner/moderator soft-delete + private moderation audit, and atomic `commentCount` updates), built monochrome `PostCommentsDialog` integrated into `FeedCard`, `FeedView`, and `SavedPostsView`, and verified via backend (`62/62`), frontend (`63/63` + `3/3`), and live PostgreSQL HTTP + concurrent `Promise.all` checks (Playwright E2E pending Stage 10).
- **Task 4.5 Follow / Unfollow System & Follower Lists (Completed 2026-12-17 — Stage 4 Complete):** Added `Follow` (`20261217065144_add_follows` + DB `CHECK ("follower_id" <> "following_id")`), built `FollowsModule` (`POST`/`DELETE /api/users/:username/follow`, `GET /follow-status`, `GET /followers`, `GET /following` with consistent public-eligibility counts & lists and deterministic cursors), enabled `GET /api/feed?tab=following` (`401` for guests), built `FollowProfileSection` + Followers/Following dialogs on `/u/[username]`, enabled the `Following` tab on `/feed`, and verified via backend (`65/65`), frontend (`66/66` + `3/3`), and live PostgreSQL HTTP + concurrent `Promise.all` checks (Playwright E2E pending Stage 10).

---

## Stage 1: Foundation and Design System

### Task 1.1 — Workspace Git Isolation, Tech Stack Lock & Project Scaffolding

- **Feature name:** Repository Foundation & Application Scaffold
- **Objective:** Isolate Talent Hunt in its own Git repository, lock the technology stack with founder approval, and scaffold the base project directory structure.
- **Dependencies:** Task 0.1, Task 0.2, Founder confirmation of tech stack.
- **Files or modules likely to be affected:** `.git/`, `.gitignore`, `package.json` (and lockfile), `README.md`, `src/` (or `app/`, `server/`), `PROJECT_MEMORY.md`.
- **Backend requirements:** Initialize server/API project skeleton matching the approved stack.
- **Frontend requirements:** Initialize frontend project skeleton matching the approved stack with TypeScript strict mode enabled.
- **Database requirements:** None yet (placeholder directory/module reserved for ORM/migrations).
- **Acceptance criteria:**
  - `git status` inside `d:\Talent Hunt Production` points strictly to a local `.git` repository (not `D:\.git`).
  - `.gitignore` excludes `node_modules/`, `.env*` (except `.env.example`), build artifacts, and local OS/IDE caches.
  - Project builds and boots a minimal starter route without errors.
  - `PROJECT_MEMORY.md` Section C is updated with the confirmed stack and folder structure.
- **Testing requirements:** Smoke test confirming dev server start, production build exit code `0`, and `git rev-parse --show-toplevel` resolves to `d:\Talent Hunt Production`.

### Task 1.2 — Environment Configuration, Linting, Type-Checking & Test Harness

- **Feature name:** Developer Tooling & Quality Gates
- **Objective:** Establish environment variable validation, code formatting, linting, TypeScript checks, and unit/integration test runners.
- **Dependencies:** Task 1.1.
- **Files or modules likely to be affected:** `.env.example`, `src/config/env.*`, `.eslintrc*` / `eslint.config.*`, `tsconfig.json`, `vitest.config.*` / `jest.config.*`, `package.json`.
- **Backend requirements:** Schema-validated environment loader that fails fast on missing required secrets/URLs without logging secret values.
- **Frontend requirements:** Strict lint rules (including accessibility checks and disallowing hardcoded non-approved UI hex colours where feasible).
- **Database requirements:** Connection string placeholder (`DATABASE_URL`) documented in `.env.example`.
- **Acceptance criteria:**
  - `lint`, `typecheck`, and `test` scripts run and pass.
  - Missing required env vars trigger explicit, non-leaking startup errors.
- **Testing requirements:** Unit tests for env config validation (valid config passes; missing required var throws safe error).

### Task 1.3 — Protected Black-and-White Design System Tokens & Typography

- **Feature name:** Protected Design System Tokens
- **Objective:** Codify the approved monochrome palette, typography scale (Inter/Geist), spacing, border, and radius tokens as the single styling source of truth.
- **Dependencies:** Task 1.1.
- **Files or modules likely to be affected:** `src/styles/tokens.css` (or `globals.css`), `tailwind.config.*` (if Tailwind is used), `src/app/layout.*`.
- **Backend requirements:** None.
- **Frontend requirements:**
  - Define exact tokens: `#FFFFFF` (primary bg), `#111111` (primary text), `#000000` (primary button), `#FFFFFF` (button text), `#737373` (secondary text), `#FAFAFA` (card bg), `#E5E5E5` (border), `#F5F5F5` (muted bg).
  - Load Inter or Geist font cleanly across desktop and mobile.
  - Enforce subtle borders, minimal shadows, and restrained corner radii.
- **Database requirements:** None.
- **Acceptance criteria:**
  - All colour tokens match `PROJECT_MEMORY.md` Section E verbatim.
  - Zero colourful UI gradients or non-approved UI accent colours exist in global styles.
- **Testing requirements:** Automated token/CSS check or snapshot test verifying approved hex values and font configuration.

### Task 1.4 — Core Monochrome UI Primitives & Natural-Colour Media Container

- **Feature name:** Reusable UI Component Library
- **Objective:** Build foundational UI primitives and a dedicated media wrapper that strictly preserves natural colours on talent photos and videos.
- **Dependencies:** Task 1.3.
- **Files or modules likely to be affected:** `src/components/ui/Button.*`, `Input.*`, `Card.*`, `Badge.*`, `Modal.*`, `Tabs.*`, `Avatar.*`, `TalentMedia.*`.
- **Backend requirements:** None.
- **Frontend requirements:**
  - Monochromatic buttons (`#000000`/`#FFFFFF` primary, `#F5F5F5`/`#111111` secondary), inputs, cards (`#FAFAFA` with `#E5E5E5` border), and icon sizing.
  - `TalentMedia` component for photos/videos/artworks/banners with **zero** `grayscale`, `saturate(0)`, or tint overlays so natural colours always render intact.
- **Database requirements:** None.
- **Acceptance criteria:**
  - Components render cleanly across mobile and desktop viewports with keyboard focus states and ARIA attributes.
  - `TalentMedia` renders colour assets without CSS colour-stripping filters.
- **Testing requirements:** Component unit tests covering accessibility attributes, variants, and verifying `TalentMedia` applies no grayscale CSS filter.

### Task 1.5 — Responsive Application Shell, Navigation & Public Landing Page

- **Feature name:** App Shell & Landing Experience
- **Objective:** Implement intentional desktop and mobile responsive navigation shells and the public Talent Hunt landing page aligned with the four-screen mockup direction.
- **Dependencies:** Task 1.4.
- **Files or modules likely to be affected:** `src/components/layout/Navbar.*`, `MobileNav.*`, `Footer.*`, `src/app/page.*` (or Landing page route).
- **Backend requirements:** None (public static/SSR shell; dynamic counts wired in later stages).
- **Frontend requirements:**
  - Desktop top/side navigation + intentional mobile bottom/drawer navigation (not a shrunken desktop layout).
  - Landing page showcasing Talent Hunt ("Discover. Showcase. Get Recognized.") with crisp B&W typography, generous whitespace, and natural-colour showcase photography slots.
- **Database requirements:** None.
- **Acceptance criteria:**
  - Responsive across mobile (`375px`), tablet (`768px`), and desktop (`1280px+`) without horizontal overflow.
  - Strictly adheres to B&W UI + natural-colour showcase imagery.
- **Testing requirements:** Viewport/responsive render tests and navigation link integrity tests.

### Task 1.6 — Database Connection, ORM Setup & Health-Check Endpoint

- **Feature name:** Database & API Health Baseline
- **Objective:** Configure the relational database client, migration workflow, and a non-sensitive `/api/health` endpoint.
- **Dependencies:** Task 1.2.
- **Files or modules likely to be affected:** `prisma/schema.prisma` (or ORM equivalent), `src/lib/db.*`, `src/app/api/health/route.*` (or backend route).
- **Backend requirements:** Implement `GET /api/health` checking app liveness and database connectivity without exposing credentials or internal stack traces.
- **Frontend requirements:** None.
- **Database requirements:** Initial migration pipeline configured and tested against local/dev DB.
- **Acceptance criteria:**
  - `GET /api/health` returns `200 OK` when DB is reachable and `503` with a sanitized message when unreachable.
  - Migrations run cleanly from a fresh database.
- **Testing requirements:** Integration test for `GET /api/health` (DB up and DB error cases) and migration idempotency check.

---

## Stage 2: Authentication and Onboarding

### Task 2.1 — User Account Model, Password Hashing & Registration API/UI

- **Feature name:** User Registration
- **Objective:** Enable new users to register an account securely with validated email, username/handle, and strong password hashing.
- **Dependencies:** Task 1.4, Task 1.6.
- **Files or modules likely to be affected:** DB schema (`users`), `src/lib/auth/password.*`, `src/app/api/auth/register/*`, `src/app/(auth)/register/*`.
- **Backend requirements:**
  - Validate email format, unique handle/email, and password strength.
  - Hash passwords using Argon2id or bcrypt (never store plaintext).
  - Return sanitized user DTO (never password hash).
- **Frontend requirements:** Monochrome registration form with inline validation, clear error states, and `#000000` submit CTA.
- **Database requirements:** `users` table (`id`, `email` unique, `username` unique, `password_hash`, `role`, `email_verified_at`, `status`, `created_at`, `updated_at`).
- **Acceptance criteria:**
  - Duplicate email/username returns `409 Conflict` with safe messaging.
  - New account is persisted with hashed password and default role.
- **Testing requirements:** Unit tests for password hashing & validation; integration tests for successful registration, duplicate email rejection, and invalid payload rejection.

### Task 2.2 — Sign-In, Session/JWT Handling & Sign-Out

- **Feature name:** Authentication Sessions
- **Objective:** Authenticate registered users via HTTP-only secure cookies/sessions and support explicit sign-out.
- **Dependencies:** Task 2.1.
- **Files or modules likely to be affected:** `src/lib/auth/session.*`, `src/app/api/auth/login/*`, `src/app/api/auth/logout/*`, `src/app/(auth)/login/*`.
- **Backend requirements:**
  - Verify credentials in constant time; reject suspended/banned accounts.
  - Issue HTTP-only, `SameSite=Lax` (or `Strict`), `Secure` (in prod) session cookies; support session revocation on logout.
- **Frontend requirements:** Clean B&W sign-in page, auth state hydration in navigation shell, and sign-out action.
- **Database requirements:** `sessions` table (if DB-backed sessions are used: `id`, `user_id`, `token_hash`, `expires_at`, `created_at`).
- **Acceptance criteria:**
  - Valid login sets authenticated session and redirects appropriately.
  - Invalid credentials return generic `401` without user enumeration.
  - Logout invalidates session and clears cookie.
- **Testing requirements:** Integration tests for login success, wrong password, suspended user block, and session invalidation after logout.

### Task 2.3 — Email Verification & Password Reset Flows

- **Feature name:** Account Verification & Recovery
- **Objective:** Verify user email ownership and provide secure, time-limited password reset tokens.
- **Dependencies:** Task 2.2.
- **Files or modules likely to be affected:** DB schema (`verification_tokens`), `src/lib/mail/*`, `src/app/api/auth/verify/*`, `src/app/api/auth/forgot-password/*`, `reset-password/*`.
- **Backend requirements:** Generate cryptographically random single-use expiring tokens stored hashed in DB; invalidate active sessions upon password reset.
- **Frontend requirements:** Verification status screens, forgot-password form, and reset-password form in B&W UI.
- **Database requirements:** `verification_tokens` table (`id`, `user_id`, `token_hash`, `purpose`, `expires_at`, `consumed_at`).
- **Acceptance criteria:**
  - Expired or reused tokens are rejected (`400`).
  - Forgot-password endpoint returns consistent generic response regardless of whether email exists.
- **Testing requirements:** Integration tests for valid token verification, expired token rejection, token reuse rejection, and password reset invalidating old password.

### Task 2.4 — Role-Based Access Control (RBAC) Middleware & Auth Guards

- **Feature name:** Authorization & Role Enforcement
- **Objective:** Enforce server-side authentication and role permissions across all protected routes and UI gates.
- **Dependencies:** Task 2.2.
- **Files or modules likely to be affected:** `src/lib/auth/rbac.*`, `src/middleware.*`, `src/lib/auth/guards.*`.
- **Backend requirements:** Implement `requireAuth`, `requireRole(roles[])`, and `requireOwnership(resourceUserId)` helpers covering Guest, Talent/Creator, Recruiter/Organization, Competition Judge, Moderator, and Administrator.
- **Frontend requirements:** Route-level auth guards and role-aware navigation items (without trusting client checks as security).
- **Database requirements:** Role enum/column on `users` (and `user_roles` join table if multi-role support is needed).
- **Acceptance criteria:**
  - Unauthenticated requests to protected APIs return `401`.
  - Authenticated requests lacking required role or ownership return `403`.
- **Testing requirements:** Unit/integration tests matrix covering every role against permitted and forbidden actions.

### Task 2.5 — Multi-Step User Onboarding Flow

- **Feature name:** Creator & Recruiter Onboarding
- **Objective:** Guide newly registered users through selecting account intent (Talent/Creator vs. Recruiter/Organization), basic identity details, and primary talent categories/skills.
- **Dependencies:** Task 2.4.
- **Files or modules likely to be affected:** DB schema (`talent_categories`, `user_skills`), `src/app/onboarding/*`, `src/app/api/onboarding/*`.
- **Backend requirements:** Endpoint to persist onboarding step data, set `onboarding_completed_at`, and enforce allowed self-selectable roles (never allowing self-assignment of `Admin`, `Moderator`, or `Judge`).
- **Frontend requirements:** Multi-step monochrome wizard with progress indicator, category/skill pill selectors (`#F5F5F5` / `#000000` active), and skip/complete handling.
- **Database requirements:** `onboarding_completed_at` on `users` / `profiles`, initial `talent_categories` seed, and `profile_skills` join table.
- **Acceptance criteria:**
  - Newly registered users are directed to onboarding once and cannot self-escalate to privileged roles.
  - Completed onboarding persists selected categories/skills and redirects to feed/profile.
- **Testing requirements:** Integration test confirming role-escalation rejection (`Admin` payload rejected) and onboarding completion persistence.

---

## Stage 3: User Profiles and Portfolios

### Task 3.1 — Public Creator Profiles & Shareable Profile Pages _(Completed 2026-12-16)_

- **Feature name:** Public Creator Profiles
- **Objective:** Provide public, shareable, SEO-friendly creator profile pages (`/u/[username]`) displaying identity, location, bio, categories, skills, introduction, external website, and future-ready empty Portfolio/Achievements sections while enforcing explicit `PRIVATE` default visibility and `TALENT`-only eligibility.
- **Dependencies:** Task 2.5.
- **Files implemented:** `apps/api/prisma/schema.prisma` (`ProfileVisibility`), `apps/api/prisma/migrations/20261216142653_add_profile_visibility/*`, `apps/api/src/profiles/*`, `apps/api/src/app.module.ts`, `apps/api/test/public-profiles.test.mjs`, `apps/web/src/lib/public-profiles.ts`, `apps/web/src/components/profiles/public-creator-profile-view.tsx`, `apps/web/src/app/u/[username]/page.tsx`, `apps/web/src/app/u/[username]/not-found.tsx`, `apps/web/src/components/__tests__/public-profile.test.tsx`.
- **Implemented behaviour:** `GET /api/users/:username/public-profile` returns allowlisted public fields (`200`, `Cache-Control: no-store`) only for `ACTIVE`, email-verified, `UserRole.TALENT` accounts with completed common + TALENT onboarding and `visibility === PUBLIC`, returning `404` otherwise. Profile visibility editing UI & portfolio CRUD remain scheduled in `Tasks 3.2–3.4`.

### Task 3.2 — Profile Editing, Visibility Controls & Profile Management _(Completed 2026-12-16)_

- **Feature name:** Profile Management
- **Objective:** Allow authenticated verified `TALENT` users to edit basic profile details, categories/skills/introduction, control explicit `PRIVATE`/`PUBLIC` visibility with confirmation, and preview their public `/u/[username]` page while keeping full avatar/cover and portfolio media upload pipelines in `Task 3.3`.
- **Dependencies:** Task 3.1 (`Task 3.3` deferred for media/cover upload pipeline).
- **Files implemented:** `apps/api/src/profiles/dto/update-my-profile.dto.ts`, `apps/api/src/profiles/profile-mapper.utils.ts`, `apps/api/src/profiles/my-profile.service.ts`, `apps/api/src/profiles/my-profile.controller.ts`, `apps/api/src/profiles/profiles.module.ts`, `apps/api/test/profile-management.test.mjs`, `apps/web/src/app/settings/profile/page.tsx`, `apps/web/src/components/profiles/profile-settings-manager.tsx`, `apps/web/src/components/profiles/public-creator-profile-view.tsx`, `apps/web/src/components/layout/navbar.tsx`, `apps/web/src/lib/my-profile.ts`, `apps/web/src/lib/validations/profile-settings.ts`, `apps/web/src/components/__tests__/profile-settings.test.tsx`.
- **Implemented behaviour:** `GET /api/profiles/me` and `PATCH /api/profiles/me` enforce `SessionAuthGuard`, `RbacGuard` (`TALENT`), `OriginCsrfGuard`, non-whitelisted field rejection (`400`), username normalization/uniqueness (`409`), transactional partial updates preserving existing `avatarUrl`, and server-side public eligibility gating; `/settings/profile` provides Basic Info, Talent & Skills, Visibility (`PRIVATE`/`PUBLIC` + confirmation dialog), and live Public Profile Preview.

### Task 3.3 — Media Upload, Storage & Processing Infrastructure _(Completed 2026-12-16)_

- **Feature name:** Natural-Colour Media Uploads
- **Objective:** Build a secure, reusable media upload, storage, and processing infrastructure supporting profile avatars, profile covers, talent photos, artwork, portfolio images, and short-form videos while preserving original natural colours.
- **Dependencies:** Task 2.4, Task 3.2.
- **Files implemented:** `apps/api/prisma/schema.prisma` (`MediaAsset`, `MediaResourceType`, `MediaCategory`, `MediaProcessingStatus`, `UserProfile` cover/asset columns), `apps/api/prisma/migrations/20261216151715_add_media_assets_and_profile_cover/*`, `apps/api/src/config/env.ts`, `apps/api/src/media/*`, `apps/api/src/onboarding/onboarding.service.ts`, `apps/api/src/profiles/*`, `apps/api/test/media-pipeline.test.mjs`, `apps/web/src/lib/media-upload.ts`, `apps/web/src/components/media/profile-media-uploader.tsx`, `apps/web/src/components/profiles/*`, `apps/web/src/components/__tests__/media-uploader.test.tsx`.
- **Implemented behaviour:** `/api/media/*` (`capabilities`, `authorize`, `:id/complete`, `:id/fail`, `upload`, `my`, `:id`, `DELETE :id`) enforce `TALENT` RBAC, CSRF/auth, binary magic-byte + MIME + size/dimension/duration limits, Cloudinary SHA-1 signature validation (`timingSafeEqual`), natural-colour delivery variants, and atomic `UserProfile` avatar/cover replacement & deletion cleanup; live external Cloudinary calls remain unverified while `CLOUDINARY_*` credentials are unset.

### Task 3.4 — Portfolio Gallery CRUD & Natural-Colour Showcase Grid _(Completed 2026-12-16)_

- **Feature name:** Talent Portfolios
- **Objective:** Let verified `TALENT` creators curate ordered portfolio items (title, description, category, tags, owned `READY` image/video asset, and `PRIVATE`/`PUBLIC` visibility) managed via `/settings/portfolio` and rendered publicly on `/u/[username]`.
- **Dependencies:** Task 3.1, Task 3.3.
- **Files implemented:** `apps/api/prisma/schema.prisma` (`PortfolioItem`), `apps/api/prisma/migrations/20261216155724_add_portfolio_items/*`, `apps/api/src/portfolio/*`, `apps/api/src/media/media.service.ts`, `apps/api/src/profiles/*`, `apps/api/src/app.module.ts`, `apps/api/test/portfolio.test.mjs`, `apps/api/test/public-profiles.test.mjs`, `apps/web/src/app/settings/portfolio/page.tsx`, `apps/web/src/components/portfolio/portfolio-manager.tsx`, `apps/web/src/components/profiles/public-creator-profile-view.tsx`, `apps/web/src/components/profiles/profile-settings-manager.tsx`, `apps/web/src/components/layout/navbar.tsx`, `apps/web/src/lib/portfolio.ts`, `apps/web/src/lib/validations/portfolio.ts`, `apps/web/src/lib/public-profiles.ts`, `apps/web/src/components/__tests__/portfolio-manager.test.tsx`, `apps/web/src/components/__tests__/public-profile.test.tsx`.
- **Implemented behaviour:** `/api/portfolio/*` endpoints enforce `SessionAuthGuard`, `RbacGuard` (`TALENT` + `portfolio:manage_self`), `OriginCsrfGuard`, strict `forbidNonWhitelisted` DTOs, owner-only `READY` `MediaAsset` attachment, full-set reorder validation (`PATCH /api/portfolio/reorder` before `:id`), and two-way media reference protection across avatar, cover, and other portfolio items; `/settings/portfolio` provides grid/list views, Add/Edit modal with existing-asset picker + inline Task 3.3 signed uploader, visibility toggle, reorder buttons, and delete confirmation; `/u/[username]` displays only `PUBLIC` + `READY` items in natural colours with a full-aspect inspection `Dialog`. Verified via API (`43/43`), Web (`50/50` + `3/3`), and live PostgreSQL HTTP tests; Playwright browser tests remain pending Stage 10.

### Task 3.5 — Achievements, Recognition & Official Platform Badges _(Completed 2026-12-16)_

- **Feature name:** Recognition, Verification & Platform Badges
- **Objective:** Allow eligible `TALENT` creators to manage credentials and achievements (`UNVERIFIED` by default), submit claims for authorized reviewer verification with audit logs, and display verified vs. self-reported achievements distinctly alongside official platform-issued badges on `/u/[username]`.
- **Dependencies:** Task 3.1, Task 3.3, Task 2.4.
- **Files implemented:** `apps/api/prisma/schema.prisma` (`Achievement`, `AchievementVerificationAudit`, `Badge`, `UserBadge`), `apps/api/prisma/migrations/20261216162248_add_achievements_and_badges/*`, `apps/api/prisma/seed.cjs`, `apps/api/src/rbac/rbac.catalog.ts`, `apps/api/src/recognition/*`, `apps/api/src/media/media.service.ts`, `apps/api/src/profiles/*`, `apps/api/src/app.module.ts`, `apps/api/test/recognition.test.mjs`, `apps/api/test/public-profiles.test.mjs`, `apps/web/src/lib/recognition.ts`, `apps/web/src/lib/validations/recognition.ts`, `apps/web/src/lib/my-profile.ts`, `apps/web/src/lib/public-profiles.ts`, `apps/web/src/components/profiles/*`, `apps/web/src/components/__tests__/*`.
- **Implemented behaviour:** `/api/achievements/*` (`me`, `me/:id`, `POST`, `PATCH :id`, `PATCH :id/visibility`, `DELETE :id`, `POST :id/submit-verification`, `POST :id/verify`) and `/api/badges/*` (`GET`, `GET me`, `POST award`, `PATCH awards/:awardId/revoke`) enforce ownership, RBAC (`achievement:manage_self`, `achievement:verify`, `badge:issue`), non-whitelisted DTO validation, two-way media reference protection, anti-tamper reset to `UNVERIFIED` on claim edits, self-verification/self-award rejection, duplicate award prevention, and strictly allowlisted `/u/[username]` serialization. Verified via API (`48/48`), Web (`53/53` + `3/3`), and live PostgreSQL HTTP tests; admin moderation UI console remains scheduled for Stage 8 and Playwright E2E for Stage 10.

---

## Stage 4: Social Networking

### Task 4.1 — Post Creation, Editing & Deletion _(Completed 2026-12-17)_

- **Feature name:** Content Publishing
- **Objective:** Allow authenticated creators to publish, edit, and delete talent posts containing captions, category tags, and natural-colour photos/videos.
- **Dependencies:** Task 3.3.
- **Files or modules affected:** DB schema (`posts`, `post_media`, migration `20261217050813_add_social_posts`), `apps/api/src/posts/*`, `apps/api/src/media/media.service.ts`, `apps/web/src/components/posts/post-composer-manager.tsx`, `apps/web/src/app/settings/posts/page.tsx`, `apps/web/src/components/layout/navbar.tsx`.
- **Backend requirements:** `POST /api/posts`, `GET /api/posts/me`, `GET /api/posts/:id`, `PATCH /api/posts/:id`, `DELETE /api/posts/:id` with strict DTO validation, active category linkage, owned `READY` media verification, two-way media reference protection, soft deletion, and strict ownership enforcement.
- **Frontend requirements:** Minimal B&W `/settings/posts` composer & management view with natural-colour `TalentMedia` previews, attachment ordering, existing media picker + inline signed upload, `PUBLIC`/`PRIVATE` toggle, and `#000000` Publish button.
- **Database requirements:** `posts` table (`id`, `author_id`, `caption`, `category_id`, `visibility`, `like_count`, `comment_count`, `created_at`, `updated_at`, `deleted_at`) and `post_media` join table.
- **Acceptance criteria:**
  - Users can publish text+media posts and edit/delete only their own posts.
  - Deleted posts (`deletedAt != null`) are excluded from retrieval and cannot be mutated.
- **Testing requirements:** Integration tests for post CRUD, media attachment ordering, `403` on non-owner edit/delete, and two-way media reference protection (`apps/api/test/posts.test.mjs`, `apps/web/src/components/__tests__/post-composer-manager.test.tsx`, plus live PostgreSQL HTTP verification).

### Task 4.2 — Home & Discovery Feed _(Public Discovery Completed 2026-12-17; Following Feed Deferred to Task 4.5)_

- **Feature name:** Social Feed
- **Objective:** Render paginated home (following, Task 4.5) and discovery (latest/featured) feeds with editorial cards and natural-colour media playback.
- **Dependencies:** Task 4.1, Task 4.5 (for `tab=following`).
- **Files or modules affected:** `apps/api/src/feed/*`, `apps/api/src/app.module.ts`, `apps/api/test/feed.test.mjs`, `apps/web/src/lib/feed.ts`, `apps/web/src/app/feed/page.tsx`, `apps/web/src/components/feed/*`, `apps/web/src/components/layout/nav-items.ts`, `apps/web/src/components/__tests__/feed.test.tsx`.
- **Backend requirements:** Cursor-paginated `GET /api/feed` (`discover` + `category` filter + strict public/privacy/media readiness filters + `Cache-Control: no-store`; `tab=following` deferred to Task 4.5) and `GET /api/feed/categories` without N+1 queries.
- **Frontend requirements:** High-whitespace B&W `/feed` cards (`#FAFAFA` / `#FFFFFF`, `#E5E5E5` border) with vibrant natural-colour `TalentMedia` photos/videos, category pills, `Load More` cursor pagination, creator `/u/[username]` links, and disabled Following tab referring to Task 4.5.
- **Database requirements:** Reused existing `Post` composite indexes `@@index([createdAt, id])`, `@@index([categoryId, createdAt])`, and `@@index([visibility, deletedAt, createdAt, id])` (no additional migration needed).
- **Acceptance criteria:**
  - Public discovery feed loads with cursor pagination (no duplicate or skipped items across pages) for guests and authenticated users.
  - Private/soft-deleted posts, ineligible creators, and unready media are excluded; `tab=following` remains cleanly disabled until Task 4.5.
- **Testing requirements:** Backend (`apps/api/test/feed.test.mjs`), frontend (`apps/web/src/components/__tests__/feed.test.tsx`), and live PostgreSQL HTTP verification.

### Task 4.3 — Likes & Saved Posts (Bookmarks) _(Completed 2026-12-17)_

- **Feature name:** Post Engagement & Bookmarks
- **Objective:** Enable users to like/unlike posts and save/unsave posts to a private bookmarks view.
- **Dependencies:** Task 4.1.
- **Files or modules affected:** DB schema (`post_likes`, `saved_posts`, migration `20261217060750_add_post_likes_and_bookmarks` + `BEFORE DELETE ON users` trigger), `apps/api/src/rbac/rbac.catalog.ts`, `apps/api/src/engagement/*`, `apps/api/src/feed/*`, `apps/web/src/components/feed/*`, `apps/web/src/app/saved/page.tsx`, `apps/web/src/components/layout/navbar.tsx`.
- **Backend requirements:** Idempotent `POST`/`DELETE /api/posts/:id/like` and `/bookmark` updating `like_count` transactionally with floor protection, private cursor-paginated `GET /api/saved`, `content:engage` RBAC across all 6 roles, and batched `viewerHasLiked`/`viewerHasBookmarked` on `GET /api/feed`.
- **Frontend requirements:** Monochrome heart/bookmark icon toggles with optimistic updates, rollback, guest sign-in prompt, and dedicated `/saved` page.
- **Database requirements:** `post_likes(post_id, user_id, created_at)` PK `(post_id, user_id)` and `saved_posts(user_id, post_id, created_at)` PK `(user_id, post_id)` plus `BEFORE DELETE ON users` trigger reconciling `like_count`.
- **Acceptance criteria:**
  - Repeated or concurrent like requests never double-increment `like_count` or go negative.
  - Saved posts list is strictly private to the authenticated user and excludes private/deleted/ineligible posts.
- **Testing requirements:** Concurrency/idempotency integration tests (`apps/api/test/engagement.test.mjs`), frontend optimistic/rollback tests (`feed.test.tsx`, `saved-posts.test.tsx`), and live PostgreSQL concurrent `Promise.all` HTTP checks.

### Task 4.4 — Comments System _(Completed 2026-12-17)_

- **Feature name:** Post Comments
- **Objective:** Support viewing, creating, editing, and soft-deleting flat comments on eligible public talent posts.
- **Dependencies:** Task 4.1.
- **Files or modules affected:** DB schema (`comments`, migration `20261217062941_add_post_comments` + combined `BEFORE DELETE ON users` trigger), `apps/api/src/comments/*`, `apps/api/src/auth/auth-rate-limit.service.ts`, `apps/web/src/lib/comments.ts`, `apps/web/src/components/feed/post-comments-dialog.tsx`, `apps/web/src/components/feed/feed-card.tsx`, `apps/web/src/components/feed/feed-view.tsx`, `apps/web/src/components/feed/saved-posts-view.tsx`.
- **Backend requirements:** Cursor-paginated `GET /api/posts/:id/comments`, rate-limited `POST`, author-only `PATCH`, and authorized `DELETE` (comment author, post author, or `moderation:moderate_content` recording private moderation audit) updating `comment_count` transactionally.
- **Frontend requirements:** Clean monochrome `PostCommentsDialog` modal with `1000`-char composer, edit/delete controls, optimistic create/delete + rollback, guest prompt, and live `commentCount` sync.
- **Database requirements:** `comments` table (`id`, `post_id`, `author_id`, `content`, `created_at`, `updated_at`, `deleted_at`, private moderation audit columns) with indexes on `(post_id, deleted_at, created_at, id)` and `(author_id, deleted_at, created_at)`.
- **Acceptance criteria:**
  - Comment counts stay consistent on create, concurrent delete, and physical user deletion.
  - Unauthorized users cannot edit or delete others' comments.
- **Testing requirements:** Integration tests (`apps/api/test/comments.test.mjs`, `apps/web/src/components/__tests__/comments.test.tsx`) and live PostgreSQL concurrent `Promise.all` HTTP checks.

### Task 4.5 — Follow / Unfollow System & Follower Lists _(Completed 2026-12-17 — Stage 4 Complete)_

- **Feature name:** Creator Network Graph
- **Objective:** Allow users to follow and unfollow creators, view follower/following lists on profiles, and browse the authenticated Following feed.
- **Dependencies:** Task 3.1.
- **Files or modules affected:** DB schema (`follows`, migration `20261217065144_add_follows` + DB `CHECK ("follower_id" <> "following_id")`), `apps/api/src/follows/*`, `apps/api/src/feed/*`, `apps/web/src/lib/follows.ts`, `apps/web/src/components/profiles/follow-profile-section.tsx`, `apps/web/src/components/profiles/public-creator-profile-view.tsx`, `apps/web/src/components/feed/feed-view.tsx`.
- **Backend requirements:** Prevent self-following (`400` + DB `CHECK`), enforce idempotent `:username`-scoped follow/unfollow, calculated consistent public-eligibility counts/lists with deterministic cursors, and `GET /api/feed?tab=following` (`401` for guests).
- **Frontend requirements:** `#000000` Follow / `#F5F5F5` Following button states on `/u/[username]`, monochrome Followers/Following dialogs with `Load More`, guest sign-in prompts, and enabled `Following` tab on `/feed`.
- **Database requirements:** `follows(follower_id, following_id, created_at)` PK `(follower_id, following_id)`, check constraint `follower_id <> following_id`, and indexes `(follower_id, created_at, following_id)` & `(following_id, created_at, follower_id)`.
- **Acceptance criteria:**
  - Users cannot follow themselves (`400` + DB constraint).
  - Following feed immediately reflects newly followed/unfollowed creators' posts and hides creators switched to `PRIVATE` while preserving follow rows.
- **Testing requirements:** Integration tests (`apps/api/test/follows.test.mjs`, `feed.test.mjs`, `apps/web/src/components/__tests__/follows.test.tsx`, `feed.test.tsx`) and live PostgreSQL concurrent `Promise.all` HTTP checks.

---

## Stage 5: Talent Discovery

### Task 5.1 — Talent Categories Taxonomy & Category Browse Pages

- **Feature name:** Talent Categories & Skill Discovery
- **Objective:** Provide structured talent category browsing (Dance, Singing & Music, Sports, Art & Painting, Photography, Acting, Digital Media, etc.).
- **Dependencies:** Task 4.2.
- **Files or modules likely to be affected:** DB schema (`talent_categories`, `skills`), `prisma/seed.*`, `src/app/explore/*`, `src/app/api/categories/*`.
- **Backend requirements:** Seeded taxonomy endpoints returning categories, skill tags, and active creator/post counts.
- **Frontend requirements:** Monochrome category filter pills and dedicated category discovery landing views with natural-colour creator showcases.
- **Database requirements:** `talent_categories` (`id`, `slug` unique, `name`, `description`, `sort_order`) and `skills` (`id`, `category_id`, `slug`, `name`).
- **Acceptance criteria:**
  - Categories load consistently across onboarding, post composer, profile editing, and discovery.
- **Testing requirements:** Seed idempotency test and API/UI tests for category filtering.

### Task 5.2 — Global Search API & Search Results Page

- **Feature name:** Global Search
- **Objective:** Enable fast keyword search across creators, posts, competitions, and opportunities.
- **Dependencies:** Task 4.2, Task 5.1.
- **Files or modules likely to be affected:** `src/app/api/search/*`, `src/app/search/*`, `src/components/search/SearchBar.*`.
- **Backend requirements:** Parameterized full-text / indexed search endpoint supporting `q` and `type=all|talent|posts|competitions|opportunities` with safe query sanitization.
- **Frontend requirements:** Monochrome search bar in header/explore view and tabbed search results page.
- **Database requirements:** Search indexes (e.g., PostgreSQL GIN `tsvector` or indexed `ILIKE` fields) on `profiles`, `posts`, `competitions`, and `opportunities`.
- **Acceptance criteria:**
  - Empty/malformed queries degrade gracefully; SQL injection attempts are safely parameterized.
  - Results respect visibility/published constraints.
- **Testing requirements:** Integration tests for multi-entity search, pagination, and unpublished/private record exclusion.

### Task 5.3 — Advanced Multi-Criteria Filtering

- **Feature name:** Structured Discovery Filters
- **Objective:** Allow creators, recruiters, and audiences to filter talent and posts by category, skill, location, and popularity/recency.
- **Dependencies:** Task 5.2.
- **Files or modules likely to be affected:** `src/app/api/discover/*`, `src/components/discover/FilterPanel.*`.
- **Backend requirements:** Composable query builder supporting combined filters (`category`, `skill`, `location`, `sort=trending|recent`).
- **Frontend requirements:** Collapsible B&W filter drawer/sidebar on mobile & desktop with URL-synced query parameters.
- **Database requirements:** Indexes supporting `(primary_category_id, location)` and engagement sorting.
- **Acceptance criteria:**
  - Filter combinations produce accurate intersection results and persist across page reloads via URL params.
- **Testing requirements:** Integration tests for combined filter permutations and UI URL-sync tests.

### Task 5.4 — Curated & Personalized Discovery Recommendations

- **Feature name:** Talent Recommendations
- **Objective:** Surface recommended creators and posts based on selected skills/interests, followed categories, and engagement signals.
- **Dependencies:** Task 4.3, Task 4.5, Task 5.1.
- **Files or modules likely to be affected:** `src/lib/recommendations/*`, `src/app/api/recommendations/*`, `src/components/discover/RecommendedCreators.*`.
- **Backend requirements:** Deterministic scoring service blending category affinity, recent quality engagement, and excluding already-followed/blocked users.
- **Frontend requirements:** Clean "Suggested Talent" rail/section in `#FAFAFA` cards with natural-colour portfolio thumbnails.
- **Database requirements:** Read queries over `follows`, `profile_skills`, `post_likes`, and `posts` (no extra heavy ML infra required initially).
- **Acceptance criteria:**
  - Recommendations exclude the requesting user and blocked accounts.
  - Cold-start guests receive curated category-diverse recommendations.
- **Testing requirements:** Unit tests for ranking/exclusion logic and integration test for guest vs. authenticated recommendations.

---

## Stage 6: Talent Arena Competitions

### Task 6.1 — Competition Data Model, Listing Page & Detail View

- **Feature name:** Online Competitions (Talent Arena)
- **Objective:** Launch the Talent Arena hub displaying active, upcoming, and past competitions with rules, timelines, eligibility, prizes, and natural-colour banners.
- **Dependencies:** Task 3.3, Task 5.1.
- **Files or modules likely to be affected:** DB schema (`competitions`), `src/app/arena/*`, `src/app/api/competitions/*`.
- **Backend requirements:** Public `GET /api/competitions` (filterable by `status=upcoming|open|judging|completed` and `category`) and `GET /api/competitions/:slug`.
- **Frontend requirements:** Editorial Talent Arena grid and detail page featuring vibrant natural-colour competition banners inside crisp B&W layout containers.
- **Database requirements:** `competitions` table (`id`, `slug` unique, `title`, `description`, `rules`, `category_id`, `banner_media_id`, `registration_start`, `registration_end`, `submission_end`, `judging_end`, `status`, `prize_summary`, `created_by`, `published_at`).
- **Acceptance criteria:**
  - Draft competitions are hidden from non-admins.
  - Competition banners preserve natural colours.
- **Testing requirements:** Integration tests for status filtering, slug lookup, and draft visibility protection.

### Task 6.2 — Competition Creation & Lifecycle Management

- **Feature name:** Competition Administration
- **Objective:** Enable Administrators to create, edit, publish, and transition competition lifecycle states.
- **Dependencies:** Task 2.4, Task 6.1.
- **Files or modules likely to be affected:** `src/app/admin/competitions/*`, `src/app/api/admin/competitions/*`.
- **Backend requirements:** Admin-only CRUD and state transition validation (`draft -> upcoming -> open -> judging -> completed`, or `cancelled`) with timestamp sanity checks.
- **Frontend requirements:** Admin competition builder form with banner uploader, rubric builder link, and lifecycle controls.
- **Database requirements:** Lifecycle status constraints and `audit_logs` entry on publish/status change.
- **Acceptance criteria:**
  - Invalid date sequences (`submission_end < registration_start`) or unauthorized edits (`403`) are rejected.
- **Testing requirements:** Integration tests for Admin lifecycle transitions, date validation, and non-admin `403` enforcement.

### Task 6.3 — Competition Registration & Entry Submission Workflow

- **Feature name:** Registration & Submissions
- **Objective:** Allow eligible Talent/Creators to register for open competitions and submit natural-colour media/portfolio entries before the deadline.
- **Dependencies:** Task 3.3, Task 6.1.
- **Files or modules likely to be affected:** DB schema (`competition_registrations`, `competition_submissions`), `src/app/arena/[slug]/submit/*`, `src/app/api/competitions/[id]/register/*`, `submissions/*`.
- **Backend requirements:**
  - Server-side check that competition is `open` and current UTC time is within deadline.
  - Prevent duplicate registrations per user per competition; allow draft/withdrawal before deadline.
- **Frontend requirements:** Registration confirmation modal, submission upload form, and "My Arena Entries" status tracker.
- **Database requirements:** `competition_registrations(id, competition_id, user_id, status, created_at)` unique `(competition_id, user_id)`; `competition_submissions(id, registration_id, competition_id, user_id, title, description, media_asset_id, status, submitted_at)`.
- **Acceptance criteria:**
  - Submissions after `submission_end` are strictly rejected (`400`/`403`).
  - Users can view only their own draft/withdrawn entries until/unless public gallery rules apply.
- **Testing requirements:** Integration tests for deadline boundary enforcement, duplicate entry prevention, and withdrawal flow.

### Task 6.4 — Judge Assignment & Evaluation Criteria Configuration

- **Feature name:** Judges & Rubrics
- **Objective:** Enable Administrators to assign Competition Judges and define weighted evaluation criteria for each competition.
- **Dependencies:** Task 2.4, Task 6.2.
- **Files or modules likely to be affected:** DB schema (`competition_judges`, `evaluation_criteria`), `src/app/api/admin/competitions/[id]/judges/*`, `criteria/*`.
- **Backend requirements:** Assign verified `Judge` users to a competition; configure criteria (`name`, `description`, `max_score`, `weight`) ensuring weights sum cleanly (e.g., 100%).
- **Frontend requirements:** Admin rubric & judge management panel in clean B&W table UI.
- **Database requirements:** `competition_judges(competition_id, judge_id, assigned_at)` PK `(competition_id, judge_id)` and `evaluation_criteria(id, competition_id, name, description, max_score, weight, sort_order)`.
- **Acceptance criteria:**
  - Cannot assign a judge to score their own submission (conflict-of-interest check).
  - Criteria cannot be modified after scoring has started without explicit reset/audit.
- **Testing requirements:** Integration tests for rubric weight validation, judge assignment, and self-judging guard.

### Task 6.5 — Judge Review Queue & Structured Scoring Interface

- **Feature name:** Judging & Scoring
- **Objective:** Provide assigned Competition Judges with a dedicated workspace to review entries and submit rubric-based scores and feedback.
- **Dependencies:** Task 6.3, Task 6.4.
- **Files or modules likely to be affected:** DB schema (`submission_scores`), `src/app/judge/*`, `src/app/api/judge/competitions/[id]/*`.
- **Backend requirements:**
  - Verify requester is an assigned judge for the competition and competition is in `judging` state.
  - Persist per-criterion numeric scores (`0..max_score`) and optional written feedback; lock scores once finalized/published.
- **Frontend requirements:** Split-pane B&W judging workspace displaying natural-colour submission media alongside structured rubric sliders/inputs.
- **Database requirements:** `submission_scores(id, submission_id, judge_id, criterion_id, score, feedback, finalized_at, updated_at)` unique `(submission_id, judge_id, criterion_id)`.
- **Acceptance criteria:**
  - Unassigned judges or non-judges receive `403`.
  - Out-of-range scores are rejected (`400`).
- **Testing requirements:** Integration tests for score bounds, assigned-judge authorization, and post-publication score lock.

### Task 6.6 — Score Aggregation, Tie-Breaking Audit & Official Results Publication

- **Feature name:** Results & Leaderboards
- **Objective:** Aggregate judge scores into weighted final standings, support deterministic tie-breaking, and publish official competition results.
- **Dependencies:** Task 6.5.
- **Files or modules likely to be affected:** DB schema (`competition_results`), `src/lib/arena/scoring.*`, `src/app/api/admin/competitions/[id]/publish-results/*`, `src/app/arena/[slug]/results/*`.
- **Backend requirements:** Transactional score aggregation verifying all assigned judges finalized (or explicit admin override logged in `audit_logs`), persist ranked results, and transition competition to `completed`.
- **Frontend requirements:** Public leaderboard & winners showcase on competition page (monochrome ranking table + natural-colour winning entries).
- **Database requirements:** `competition_results(id, competition_id, submission_id, user_id, rank, weighted_score, award_title, published_at)`.
- **Acceptance criteria:**
  - Published results are immutable without an audited admin correction.
  - Weighted score calculation is deterministic and reproducible.
- **Testing requirements:** Unit tests for weighted aggregation & tie-breaking; integration test for end-to-end judging -> result publication.

### Task 6.7 — Digital Certificates, Recognition Badges & Public Verification

- **Feature name:** Certificates & Recognition
- **Objective:** Issue verifiable digital certificates and profile badges to winners, finalists, and eligible participants upon official result publication.
- **Dependencies:** Task 3.5, Task 6.6.
- **Files or modules likely to be affected:** DB schema (`certificates`), `src/lib/certificates/*`, `src/app/certificates/[code]/*`, `src/app/api/certificates/*`.
- **Backend requirements:** Generate unique verification codes on result publication; provide public `GET /api/certificates/:code` verification endpoint and printable/PDF certificate generation.
- **Frontend requirements:** Crisp black-and-white printable certificate layout and public verification page showing recipient, competition, award, and issue date.
- **Database requirements:** `certificates(id, verification_code` unique, `competition_id`, `user_id`, `result_id`, `award_title`, `issued_at`, `revoked_at`).
- **Acceptance criteria:**
  - Any valid verification code resolves publicly; invalid/revoked codes show explicit verification failure.
  - Certificates appear automatically on the recipient's profile (Task 3.5).
- **Testing requirements:** Integration tests for certificate issuance, public verification lookup, and revocation status handling.

---

## Stage 7: Opportunities Marketplace

### Task 7.1 — Organization & Recruiter Account Verification & Profile Pages

- **Feature name:** Organization & Recruiter Accounts
- **Objective:** Enable Recruiters/Organizations to create organization profiles, submit verification details, and manage team access.
- **Dependencies:** Task 2.5, Task 3.1.
- **Files or modules likely to be affected:** DB schema (`organizations`, `organization_members`), `src/app/org/[slug]/*`, `src/app/api/organizations/*`.
- **Backend requirements:** CRUD for organization profiles (`name`, `type`, `website`, `description`, `verification_status`) and admin verification workflow.
- **Frontend requirements:** Organization profile page and recruiter dashboard shell in monochrome B&W design.
- **Database requirements:** `organizations(id, slug` unique, `name`, `description`, `logo_media_id`, `website_url`, `verification_status`, `verified_at`, `owner_id)` and `organization_members`.
- **Acceptance criteria:**
  - Unverified organizations are clearly distinguished from verified organizations (`Verified` monochrome badge).
  - Non-members cannot manage an organization (`403`).
- **Testing requirements:** Integration tests for org creation, membership authorization, and admin verification toggle.

### Task 7.2 — Opportunities CRUD (Jobs, Internships, Auditions, Freelance Gigs)

- **Feature name:** Opportunity Publishing
- **Objective:** Allow verified Recruiter/Organization accounts to create, edit, pause, and close talent opportunities.
- **Dependencies:** Task 7.1, Task 5.1.
- **Files or modules likely to be affected:** DB schema (`opportunities`), `src/app/recruiter/opportunities/*`, `src/app/api/opportunities/*`.
- **Backend requirements:** CRUD endpoints enforcing organization membership and verification policy, structured opportunity types (`job`, `internship`, `audition`, `freelance`), compensation/location mode, and deadlines.
- **Frontend requirements:** Clean structured opportunity creation form and recruiter listing table.
- **Database requirements:** `opportunities(id, organization_id, created_by, type, title, description, category_id, location, is_remote, compensation_text, deadline_at, status, created_at, updated_at)`.
- **Acceptance criteria:**
  - Only authorized org members can create/modify their organization's opportunities.
  - Closed or expired opportunities block new applications.
- **Testing requirements:** Integration tests for CRUD permissions, status transitions, and expired deadline handling.

### Task 7.3 — Opportunities Browse, Filter & Detail Pages

- **Feature name:** Opportunity Discovery
- **Objective:** Provide a public, searchable, filterable marketplace page for jobs, internships, auditions, and freelance gigs.
- **Dependencies:** Task 7.2.
- **Files or modules likely to be affected:** `src/app/opportunities/*`, `src/app/opportunities/[id]/*`, `src/app/api/opportunities/route.*`.
- **Backend requirements:** Paginated `GET /api/opportunities` supporting filters (`type`, `category`, `remote`, `q`) returning only `open` opportunities.
- **Frontend requirements:** B&W opportunity cards (`#FAFAFA`, `#E5E5E5` border) with clear metadata hierarchy and detailed view with Apply CTA (`#000000`).
- **Database requirements:** Indexes on `opportunities(status, type, category_id, created_at)`.
- **Acceptance criteria:**
  - Draft/closed listings never appear in public browse results.
  - Filters work smoothly on both mobile and desktop.
- **Testing requirements:** Integration tests for filters/pagination and UI render tests.

### Task 7.4 — Creator Application Flow

- **Feature name:** Opportunity Applications
- **Objective:** Allow Talent/Creators to apply to open opportunities by attaching their Talent Hunt profile, selected portfolio items, and a cover note.
- **Dependencies:** Task 3.4, Task 7.3.
- **Files or modules likely to be affected:** DB schema (`opportunity_applications`), `src/app/api/opportunities/[id]/apply/*`, `src/app/applications/*`.
- **Backend requirements:** Prevent duplicate applications per creator per opportunity; enforce `open` status and deadline; verify attached portfolio items belong to the applicant.
- **Frontend requirements:** Application modal/drawer letting creators pick portfolio highlights (natural-colour thumbnails) and track submitted applications.
- **Database requirements:** `opportunity_applications(id, opportunity_id, applicant_id, cover_note, portfolio_item_ids_json, status, created_at, updated_at)` unique `(opportunity_id, applicant_id)`.
- **Acceptance criteria:**
  - Creators cannot attach another user's portfolio items or apply twice to the same opportunity.
- **Testing requirements:** Integration tests for application submission, duplicate rejection (`409`), closed listing rejection, and portfolio ownership check.

### Task 7.5 — Recruiter Applicant Review Pipeline & Shortlisting

- **Feature name:** Applicant Tracking & Shortlisting
- **Objective:** Give Recruiters a structured pipeline to review applicants, inspect linked natural-colour portfolios, shortlist candidates, and update application statuses.
- **Dependencies:** Task 7.4.
- **Files or modules likely to be affected:** `src/app/recruiter/opportunities/[id]/applicants/*`, `src/app/api/recruiter/applications/[id]/*`.
- **Backend requirements:** Org-member-only endpoints to list applicants and update status (`submitted -> reviewing -> shortlisted -> accepted | rejected`) with audit timestamps.
- **Frontend requirements:** Monochrome applicant review table and side-by-side candidate portfolio viewer.
- **Database requirements:** Status enum/transitions and `reviewed_by`, `reviewed_at` fields on `opportunity_applications`.
- **Acceptance criteria:**
  - Only members of the owning organization can view applicants or update statuses (`403` otherwise).
- **Testing requirements:** Integration tests for status transitions and cross-organization isolation (`403`).

### Task 7.6 — Direct Messaging Between Users & Recruiters

- **Feature name:** Messaging System
- **Objective:** Enable direct 1:1 messaging between creators and recruiters/peers with privacy and block controls.
- **Dependencies:** Task 2.4, Task 7.1, Task 8.3 (block checks).
- **Files or modules likely to be affected:** DB schema (`conversations`, `conversation_participants`, `messages`), `src/app/messages/*`, `src/app/api/messages/*`.
- **Backend requirements:** Conversation creation/lookup, paginated message history, send message endpoint enforcing participant membership, block checks, and rate limits.
- **Frontend requirements:** Clean two-pane desktop / stacked mobile messaging UI in strict B&W styling.
- **Database requirements:** `conversations`, `conversation_participants(conversation_id, user_id, last_read_at)`, `messages(id, conversation_id, sender_id, body, created_at)`.
- **Acceptance criteria:**
  - Non-participants cannot read or post to a conversation (`403`).
  - Blocked users cannot initiate or send messages.
- **Testing requirements:** Integration tests for participant authorization, block enforcement, and unread tracking.

---

## Stage 8: Notifications and Administration

### Task 8.1 — In-App Notifications System

- **Feature name:** Notifications Center
- **Objective:** Deliver in-app notifications for likes, comments, follows, competition milestones, results, certificates, applications, and messages.
- **Dependencies:** Stages 4, 6, 7.
- **Files or modules likely to be affected:** DB schema (`notifications`), `src/lib/notifications/*`, `src/app/notifications/*`, `src/app/api/notifications/*`.
- **Backend requirements:** Event helper to enqueue notifications (suppressing self-notifications), `GET /api/notifications`, `PATCH /api/notifications/read` (single & mark-all-read).
- **Frontend requirements:** Header notification bell with unread indicator (monochrome black badge/dot) and notifications feed page.
- **Database requirements:** `notifications(id, user_id, actor_id, type, entity_type, entity_id, payload_json, read_at, created_at)` indexed on `(user_id, read_at, created_at)`.
- **Acceptance criteria:**
  - Users see only their own notifications and unread counts update accurately on read.
- **Testing requirements:** Integration tests for notification generation, self-action suppression, and mark-read isolation.

### Task 8.2 — Email Notification Preferences & Dispatch Worker

- **Feature name:** Email Digests & Preferences
- **Objective:** Allow users to configure notification preferences and dispatch transactional/important emails reliably.
- **Dependencies:** Task 2.3, Task 8.1.
- **Files or modules likely to be affected:** DB schema (`notification_preferences`), `src/app/settings/notifications/*`, `src/lib/mail/dispatcher.*`.
- **Backend requirements:** Preference storage per notification category; background/async dispatch respecting opt-out settings (excluding mandatory security emails).
- **Frontend requirements:** Monochrome toggle switches in Account Settings.
- **Database requirements:** `notification_preferences(user_id PK, email_marketing, email_social, email_competitions, email_opportunities, updated_at)`.
- **Acceptance criteria:**
  - Opted-out users do not receive optional category emails.
- **Testing requirements:** Unit/integration tests verifying preference persistence and dispatch gating logic.

### Task 8.3 — User Reporting, Block/Mute & Safety Controls

- **Feature name:** Reporting & User Safety
- **Objective:** Empower users to report abusive content/accounts and block or mute other users.
- **Dependencies:** Task 4.1, Task 4.4.
- **Files or modules likely to be affected:** DB schema (`reports`, `user_blocks`), `src/app/api/reports/*`, `src/app/api/users/[id]/block/*`, `src/components/safety/ReportModal.*`.
- **Backend requirements:** Create structured reports (`target_type`, `target_id`, `reason`, `details`) with duplicate-spam guard; block API filtering feeds, comments, search, and messaging.
- **Frontend requirements:** Report modal and Blocked Users settings view.
- **Database requirements:** `reports(id, reporter_id, target_type, target_id, reason, details, status, resolved_by, resolution_note, created_at, resolved_at)` and `user_blocks(blocker_id, blocked_id, created_at)`.
- **Acceptance criteria:**
  - Blocking hides the blocked user's content and prevents direct messaging/following.
- **Testing requirements:** Integration tests for report submission, block filtering across feeds/messages, and unblock behavior.

### Task 8.4 — Moderation Queue & Content Enforcement Actions

- **Feature name:** Content Moderation
- **Objective:** Provide Moderators and Administrators with a queue to review reported content and execute audited enforcement actions.
- **Dependencies:** Task 2.4, Task 8.3.
- **Files or modules likely to be affected:** `src/app/admin/moderation/*`, `src/app/api/moderation/*`.
- **Backend requirements:** Moderator/Admin-only endpoints to list open reports, hide/remove posts/comments/entries, suspend accounts, and write immutable `audit_logs`.
- **Frontend requirements:** Clean moderation workspace displaying reported item (with natural-colour media intact for accurate review), reporter context, and action controls.
- **Database requirements:** `audit_logs(id, actor_id, action, target_type, target_id, metadata_json, created_at)` and `moderation_status` columns on content tables.
- **Acceptance criteria:**
  - Non-moderators receive `403`.
  - Every moderation decision creates an audit log entry and updates report status.
- **Testing requirements:** Integration tests for RBAC enforcement, content hiding, and audit log creation.

### Task 8.5 — Admin Dashboard, User/Role Management & Platform Analytics

- **Feature name:** Admin Dashboard
- **Objective:** Deliver the central Admin Dashboard for platform metrics, user/role governance, organization verification, and category management.
- **Dependencies:** Task 2.4, Task 7.1, Task 8.4.
- **Files or modules likely to be affected:** `src/app/admin/*`, `src/app/api/admin/overview/*`, `users/*`.
- **Backend requirements:** Admin-only endpoints for aggregate metrics (users, posts, active competitions, open reports, applications), user role assignment, and account status management.
- **Frontend requirements:** Minimal B&W KPI cards (`#FAFAFA`, `#E5E5E5`), structured management tables, and zero colourful chart clutter (monochrome charts/tables).
- **Database requirements:** Read aggregations + `audit_logs` on role/status mutations.
- **Acceptance criteria:**
  - Strictly Admin-only (`403` for all lower roles).
  - Admin cannot accidentally demote/suspend the last active Administrator.
- **Testing requirements:** Integration tests for Admin metrics, role update audit logging, and last-admin protection.

---

## Stage 9: Payments and Monetization

### Task 9.1 — Payment Gateway Integration & Signed Webhook Verification

- **Feature name:** Payment Infrastructure
- **Objective:** Integrate the approved payment gateway (e.g., Stripe/Razorpay) with server-side checkout creation and cryptographically verified webhook ingestion.
- **Dependencies:** Task 1.2, Task 2.4.
- **Files or modules likely to be affected:** DB schema (`payment_events`, `payments`), `src/lib/payments/*`, `src/app/api/webhooks/payments/*`.
- **Backend requirements:** Verify webhook signatures strictly using raw request body + webhook secret; enforce idempotent event processing using gateway event IDs.
- **Frontend requirements:** None (backend foundation).
- **Database requirements:** `payment_events(id, provider, external_event_id` unique, `event_type`, `processed_at`, `payload_hash)` and `payments(id, user_id, amount_minor, currency, purpose, status, external_payment_id, created_at)`.
- **Acceptance criteria:**
  - Unsigned or tampered webhooks are rejected (`400`/`401`).
  - Duplicate webhook deliveries are processed idempotently without double-crediting.
- **Testing requirements:** Integration tests with signed/invalid webhook payloads and duplicate event replay.

### Task 9.2 — Subscription Plans & Checkout Flow

- **Feature name:** Creator & Recruiter Subscriptions
- **Objective:** Launch subscription tiers (e.g., Pro Creator, Recruiter Plan) with server-verified entitlements.
- **Dependencies:** Task 9.1.
- **Files or modules likely to be affected:** DB schema (`plans`, `subscriptions`), `src/app/pricing/*`, `src/app/api/billing/checkout/*`.
- **Backend requirements:** Server-side price lookup (never trust client-supplied prices), checkout session creation, and webhook-driven subscription lifecycle (`active`, `past_due`, `canceled`).
- **Frontend requirements:** Minimal B&W pricing comparison cards (`#FAFAFA` / `#FFFFFF`, `#000000` CTA) and entitlement indicators.
- **Database requirements:** `plans(id, slug, name, target_role, price_minor, currency, interval, features_json, is_active)` and `subscriptions(id, user_id, plan_id, status, current_period_end, external_subscription_id)`.
- **Acceptance criteria:**
  - Client cannot tamper with plan price or grant active subscription without verified webhook/provider confirmation.
- **Testing requirements:** Integration tests for checkout session creation, subscription activation via webhook, and cancellation handling.

### Task 9.3 — Paid Promotions & Competition Entry Fee Support

- **Feature name:** Promoted Talent / Listings & Paid Entries
- **Objective:** Support optional paid post/opportunity promotions and paid competition entry fees where configured.
- **Dependencies:** Task 6.3, Task 7.2, Task 9.1.
- **Files or modules likely to be affected:** DB schema (`promotions`), `src/app/api/promotions/*`, `src/app/api/competitions/[id]/checkout/*`.
- **Backend requirements:** Tie promotion activation / paid competition registration strictly to settled `payments` records; clearly label promoted items in feeds/listings.
- **Frontend requirements:** Monochrome "Promoted" label and clean boost/checkout UI.
- **Database requirements:** `promotions(id, user_id, target_type, target_id, payment_id, starts_at, ends_at, status)`.
- **Acceptance criteria:**
  - Unpaid promotions never activate; expired promotions automatically stop surfacing as boosted.
- **Testing requirements:** Integration tests for payment-to-promotion activation and expiry filtering.

### Task 9.4 — Billing History, Invoices & Subscription Management

- **Feature name:** Billing Portal & History
- **Objective:** Give users and organizations transparent access to payment history, invoice links, and subscription cancellation/renewal controls.
- **Dependencies:** Task 9.2.
- **Files or modules likely to be affected:** `src/app/settings/billing/*`, `src/app/api/billing/history/*`, `portal/*`.
- **Backend requirements:** Authenticated `GET /api/billing/history` scoped strictly to `session.userId` (or org billing owner) and secure provider portal session creation.
- **Frontend requirements:** Clean monochrome billing table and plan status card.
- **Database requirements:** Queries over `payments` and `subscriptions`.
- **Acceptance criteria:**
  - Users can view only their own billing records (`403`/`404` for others).
- **Testing requirements:** Integration tests for billing history ownership isolation and portal session generation.

---

## Stage 10: Security, Testing and Deployment

### Task 10.1 — Security Hardening & Compliance Audit

- **Feature name:** Application Security Hardening
- **Objective:** Apply production security controls across API routes, headers, rate limiting, input validation, and audit logging.
- **Dependencies:** Stages 1–9.
- **Files or modules likely to be affected:** `src/middleware.*`, `src/lib/security/rateLimit.*`, `next.config.*` / server headers, `.github/workflows/*`.
- **Backend requirements:**
  - Rate limiting on auth, upload, reporting, comments, and messaging endpoints.
  - Security headers (`CSP`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security`).
  - Secret-scanning check and dependency vulnerability audit (`npm audit` / equivalent).
- **Frontend requirements:** Verify no secrets exposed in client bundles and safe sanitization of user-rendered text/links.
- **Database requirements:** Verify indexes, parameterized queries (no raw string interpolation), and backup/retention policy.
- **Acceptance criteria:**
  - Security headers present on responses; rate-limit tests return `429` on abuse; zero high/critical unresolved dependency CVEs or leaked secrets.
- **Testing requirements:** Automated security test suite covering auth bypass attempts, RBAC matrix, rate limits, XSS/HTML escaping, and IDOR checks.

### Task 10.2 — Media Security & Natural-Colour Integrity Verification

- **Feature name:** Media Integrity & Safety Verification
- **Objective:** Audit the end-to-end upload, storage, CDN delivery, and UI rendering pipeline for media safety and colour preservation.
- **Dependencies:** Task 3.3, Task 4.2, Task 6.1.
- **Files or modules likely to be affected:** `src/lib/storage/*`, `src/components/ui/TalentMedia.*`, media processing configs.
- **Backend requirements:** Verify signed URLs/public read scoping, strip unsafe EXIF/metadata if needed without stripping colour profiles (sRGB), and confirm non-executable content headers.
- **Frontend requirements:** Confirm every talent photo, artwork, competition banner, and video renders in original natural colours across desktop and mobile.
- **Database requirements:** Orphaned media cleanup job/query verified safe (never deletes referenced active assets).
- **Acceptance criteria:**
  - Zero grayscale/desaturation filters on talent media anywhere in the codebase.
  - Uploaded images/videos serve safely with correct `Content-Type` and intact colours.
- **Testing requirements:** Automated CSS/DOM audit for media components + integration test for orphan cleanup safety.

### Task 10.3 — End-to-End (E2E) Test Suite & Responsive B&W Visual Checks

- **Feature name:** Full-Stack E2E & Visual Verification
- **Objective:** Build automated E2E user journeys and responsive layout/theme checks across mobile and desktop viewports.
- **Dependencies:** Task 10.1, Task 10.2.
- **Files or modules likely to be affected:** `tests/e2e/*` (Playwright or equivalent), `playwright.config.*`.
- **Backend requirements:** Isolated test database seed/reset harness for deterministic E2E runs.
- **Frontend requirements:** Verify desktop & mobile layouts on Landing, Feed, Profile/Portfolio, Talent Arena, Opportunities, and Admin screens match B&W tokens + natural-colour media rules.
- **Database requirements:** Ephemeral test DB teardown/seed scripts.
- **Acceptance criteria:**
  - All critical flows (Register -> Onboard -> Upload Portfolio -> Post/Like/Comment -> Competition Submit/Judge/Result -> Opportunity Apply -> Admin Moderate) pass E2E in CI.
- **Testing requirements:** Full Playwright E2E suite passing on both desktop (`1280x800`) and mobile (`390x844`) viewports.

### Task 10.4 — CI/CD Pipeline, Production Build, Monitoring & Deployment

- **Feature name:** Production Deployment & Observability
- **Objective:** Configure automated CI checks, zero-downtime production deployment, error tracking, structured logging, and database backups.
- **Dependencies:** Task 10.1, Task 10.3.
- **Files or modules likely to be affected:** `.github/workflows/ci.yml`, `Dockerfile` (if containerized), hosting config, `PROJECT_MEMORY.md`.
- **Backend requirements:** Structured JSON request/error logging (redacting tokens/passwords), graceful shutdown, and DB migration step in deploy pipeline.
- **Frontend requirements:** Optimized production asset bundle, font preloading, and error boundary fallbacks in B&W UI.
- **Database requirements:** Automated pre-deploy migration verification and scheduled encrypted backups.
- **Acceptance criteria:**
  - CI pipeline runs lint, typecheck, unit/integration tests, and E2E suite on every PR/push.
  - Staging/production health check returns `200 OK` post-deploy with error monitoring active.
- **Testing requirements:** Dry-run deployment verification, post-deploy `/api/health` probe, and rollback drill documented.
