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

### Task 3.1 — Talent Profile Schema, API & Public Profile View

- **Feature name:** User Profiles
- **Objective:** Provide public and authenticated talent profile pages displaying bio, location, categories/skills, follower counts, and portfolio tabs.
- **Dependencies:** Task 2.5.
- **Files or modules likely to be affected:** DB schema (`profiles`), `src/app/api/profiles/[username]/*`, `src/app/u/[username]/*` (or `/profile/[username]`).
- **Backend requirements:** `GET /api/profiles/:username` returning public profile details, skills, stats (followers, following, posts, achievements), and viewer follow state.
- **Frontend requirements:** Editorial B&W profile header (aligned with approved mockup aesthetic), tabular stats, skill tags, and mobile/desktop responsive layout.
- **Database requirements:** `profiles` table (`user_id` PK/FK, `display_name`, `bio`, `location`, `avatar_url`, `cover_url`, `primary_category_id`, `website_url`, `social_links_json`, `is_public`).
- **Acceptance criteria:**
  - Public profiles load for Guests and authenticated users; unknown usernames return `404`.
  - Private/suspended profiles respect visibility rules.
- **Testing requirements:** API integration tests for profile retrieval (`200`, `404`) and UI render tests across mobile/desktop breakpoints.

### Task 3.2 — Profile Editing & Avatar/Cover Upload

- **Feature name:** Profile Management
- **Objective:** Allow authenticated users to edit their profile bio, display name, skills, links, and natural-colour avatar/cover images.
- **Dependencies:** Task 3.1, Task 3.3.
- **Files or modules likely to be affected:** `src/app/settings/profile/*`, `src/app/api/profiles/me/*`.
- **Backend requirements:** `PATCH /api/profiles/me` validating field lengths, URLs, and ownership; updating profile atomically.
- **Frontend requirements:** Profile settings form with clean `#E5E5E5` inputs, live preview, and natural-colour avatar/cover previews.
- **Database requirements:** Updates to `profiles` and `profile_skills`.
- **Acceptance criteria:**
  - Only the profile owner can update their profile.
  - Invalid URLs or oversized bio inputs return clear `400` validation errors.
- **Testing requirements:** Integration tests for owner update (`200`), unauthenticated rejection (`401`), and input validation errors.

### Task 3.3 — Media Upload Pipeline & Storage Service

- **Feature name:** Natural-Colour Media Uploads
- **Objective:** Implement secure photo and video upload handling (direct-to-object-storage presigned URLs or validated server upload) while preserving original natural colours.
- **Dependencies:** Task 2.4.
- **Files or modules likely to be affected:** DB schema (`media_assets`), `src/lib/storage/*`, `src/app/api/media/*`.
- **Backend requirements:**
  - Enforce allowlisted MIME types (JPEG, PNG, WebP, MP4, WebM), file size caps, and magic-byte/header validation.
  - Generate storage keys scoped by user ID; do **not** apply any monochrome/desaturation image transforms.
- **Frontend requirements:** Reusable uploader component with drag-and-drop, progress state, and natural-colour preview.
- **Database requirements:** `media_assets` table (`id`, `owner_id`, `media_type`, `storage_key`, `public_url`, `mime_type`, `size_bytes`, `width`, `height`, `duration_sec`, `created_at`).
- **Acceptance criteria:**
  - Disallowed file types or oversized files are rejected with `400`/`413`.
  - Uploaded images/videos render in full original colour.
- **Testing requirements:** Unit/integration tests for MIME validation, size limits, ownership checks on media deletion, and upload flow.

### Task 3.4 — Portfolio Gallery CRUD & Natural-Colour Showcase Grid

- **Feature name:** Talent Portfolios
- **Objective:** Let creators curate structured portfolio items (title, category, description, photo/video/link) displayed in a gallery-grade grid.
- **Dependencies:** Task 3.1, Task 3.3.
- **Files or modules likely to be affected:** DB schema (`portfolio_items`), `src/app/api/portfolio/*`, `src/components/portfolio/*`.
- **Backend requirements:** CRUD endpoints (`GET`, `POST`, `PATCH`, `DELETE`) with strict creator ownership verification and ordering support.
- **Frontend requirements:** Clean `#FAFAFA` / `#FFFFFF` portfolio grid with natural-colour thumbnails, lightbox/detail modal, and reorder/edit UI for the owner.
- **Database requirements:** `portfolio_items` table (`id`, `user_id`, `title`, `description`, `category_id`, `media_asset_id`, `external_url`, `sort_order`, `created_at`).
- **Acceptance criteria:**
  - Portfolio items display original colours without grayscale filters.
  - Non-owners cannot edit or delete another creator's portfolio items (`403`).
- **Testing requirements:** API integration tests for full CRUD + ownership checks, and UI tests for empty state, grid display, and modal detail view.

### Task 3.5 — Profile Achievements, Competition Badges & External Links

- **Feature name:** Recognition Display on Profiles
- **Objective:** Display verified competition placements, certificates, and curated external links on creator profiles.
- **Dependencies:** Task 3.1 (badge data populated dynamically once Stage 6 certificates exist).
- **Files or modules likely to be affected:** `src/components/profile/AchievementsSection.*`, `src/app/api/profiles/[username]/achievements/*`.
- **Backend requirements:** Read endpoint returning verified badges/certificates linked to the user (read-only; users cannot forge badges).
- **Frontend requirements:** Monochromatic badge chips (`#F5F5F5` / `#111111` / `#E5E5E5`) and structured achievement list on profile pages.
- **Database requirements:** Reads from `certificates` / `user_badges` (defined in Stage 6, gracefully empty before Stage 6).
- **Acceptance criteria:**
  - Profiles render achievements cleanly when present and omit/collapse gracefully when empty.
  - No user-editable endpoint exists to self-grant verified competition badges.
- **Testing requirements:** Unit/integration tests confirming verified achievements render accurately and empty states behave cleanly.

---

## Stage 4: Social Networking

### Task 4.1 — Post Creation, Editing & Deletion

- **Feature name:** Content Publishing
- **Objective:** Allow authenticated creators to publish, edit, and delete talent posts containing captions, category tags, and natural-colour photos/videos.
- **Dependencies:** Task 3.3.
- **Files or modules likely to be affected:** DB schema (`posts`, `post_media`), `src/app/api/posts/*`, `src/components/feed/PostComposer.*`.
- **Backend requirements:** `POST /api/posts`, `PATCH /api/posts/:id`, `DELETE /api/posts/:id` with validation, category linkage, and strict ownership enforcement.
- **Frontend requirements:** Minimal B&W post composer modal/card with natural-colour media preview and `#000000` Publish button.
- **Database requirements:** `posts` table (`id`, `author_id`, `caption`, `category_id`, `visibility`, `like_count`, `comment_count`, `created_at`, `updated_at`, `deleted_at`) and `post_media` join table.
- **Acceptance criteria:**
  - Users can publish text+media posts and edit/delete only their own posts.
  - Deleted posts no longer appear in feeds.
- **Testing requirements:** Integration tests for post CRUD, media attachment, and `403` on non-owner edit/delete.

### Task 4.2 — Home & Discovery Feed

- **Feature name:** Social Feed
- **Objective:** Render paginated home (following) and discovery (latest/featured) feeds with editorial cards and natural-colour media playback.
- **Dependencies:** Task 4.1, Task 4.5.
- **Files or modules likely to be affected:** `src/app/api/feed/*`, `src/app/feed/*`, `src/components/feed/FeedCard.*`.
- **Backend requirements:** Cursor-paginated `GET /api/feed` supporting `tab=discover|following` and `category` filters without N+1 queries.
- **Frontend requirements:** High-whitespace B&W feed cards (`#FAFAFA` / `#FFFFFF`, `#E5E5E5` border) with vibrant natural-colour photos/videos and infinite/load-more pagination.
- **Database requirements:** Composite indexes on `posts(created_at, id)` and `posts(category_id, created_at)` for fast cursor pagination.
- **Acceptance criteria:**
  - Feed loads fast with cursor pagination (no duplicate items across pages).
  - Guests can view the public discovery feed; `following` requires authentication.
- **Testing requirements:** Integration tests for cursor pagination, `following` vs `discover` filtering, and UI feed card rendering.

### Task 4.3 — Likes & Saved Posts (Bookmarks)

- **Feature name:** Post Engagement & Bookmarks
- **Objective:** Enable users to like/unlike posts and save/unsave posts to a private bookmarks view.
- **Dependencies:** Task 4.1.
- **Files or modules likely to be affected:** DB schema (`post_likes`, `saved_posts`), `src/app/api/posts/[id]/like/*`, `save/*`, `src/app/saved/*`.
- **Backend requirements:** Idempotent toggle/POST+DELETE endpoints updating `like_count` transactionally; private `GET /api/saved` endpoint.
- **Frontend requirements:** Monochrome heart/bookmark icon toggles with instant accessible state and dedicated Saved Posts page.
- **Database requirements:** `post_likes(post_id, user_id, created_at)` PK `(post_id, user_id)` and `saved_posts(user_id, post_id, created_at)` PK `(user_id, post_id)`.
- **Acceptance criteria:**
  - Repeated like requests never double-increment `like_count`.
  - Saved posts list is strictly private to the authenticated user.
- **Testing requirements:** Concurrency/idempotency integration tests for like/save toggles and privacy check on `/api/saved`.

### Task 4.4 — Comments System

- **Feature name:** Post Comments
- **Objective:** Support viewing, creating, and deleting comments on talent posts.
- **Dependencies:** Task 4.1.
- **Files or modules likely to be affected:** DB schema (`comments`), `src/app/api/posts/[id]/comments/*`, `src/components/feed/CommentsDrawer.*`.
- **Backend requirements:** Paginated `GET`, `POST` (length-validated, rate-limited), and `DELETE` (allowed for comment author, post author, or Moderator/Admin) updating `comment_count` transactionally.
- **Frontend requirements:** Clean monochrome comment thread and input bar inside post detail/drawer.
- **Database requirements:** `comments` table (`id`, `post_id`, `author_id`, `parent_id` nullable, `body`, `created_at`, `deleted_at`) with index on `(post_id, created_at)`.
- **Acceptance criteria:**
  - Comment counts stay consistent on create and delete.
  - Unauthorized users cannot delete others' comments.
- **Testing requirements:** Integration tests for comment creation, pagination, and authorization rules on deletion.

### Task 4.5 — Follow / Unfollow System & Follower Lists

- **Feature name:** Creator Network Graph
- **Objective:** Allow users to follow and unfollow creators and view follower/following lists on profiles.
- **Dependencies:** Task 3.1.
- **Files or modules likely to be affected:** DB schema (`follows`), `src/app/api/users/[id]/follow/*`, `followers/*`, `following/*`.
- **Backend requirements:** Prevent self-following; enforce idempotent follow/unfollow and accurate follower/following counts.
- **Frontend requirements:** `#000000` Follow / `#F5F5F5` Following button states and clean modal/page lists.
- **Database requirements:** `follows(follower_id, following_id, created_at)` PK `(follower_id, following_id)`, check constraint `follower_id <> following_id`.
- **Acceptance criteria:**
  - Users cannot follow themselves (`400`).
  - Following feed immediately reflects newly followed creators' posts.
- **Testing requirements:** Integration tests for follow/unfollow idempotency, self-follow rejection, and follower list pagination.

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
