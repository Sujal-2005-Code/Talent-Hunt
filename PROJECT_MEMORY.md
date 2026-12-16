# Talent Hunt — Permanent Project Memory

> **Single Source of Truth** for the **Talent Hunt** platform.
> All AI development sessions and contributors must read this file alongside [`.agent/rules/talent-hunt-design-and-continuity.md`](.agent/rules/talent-hunt-design-and-continuity.md) before starting work, and update this file after every meaningful change.
>
> **Verification Principle:** Never describe a planned feature, stack choice, schema, or endpoint as implemented unless verified in the repository source code.

---

## A. Project Overview

- **Project Name:** Talent Hunt
- **Tagline:** Discover. Showcase. Get Recognized.
- **Product Vision & Mission:**
  - **Vision:** Build the definitive global platform where emerging and established creators across performing arts, visual arts, sports, digital media, and specialized skills can showcase authentic work, compete fairly, gain credible recognition, and connect directly with real-world opportunities.
  - **Mission:** Empower talented individuals from any background to build verifiable portfolios, participate in transparent online competitions (Talent Arena), earn recognized credentials, and be discovered by recruiters, organizations, and audiences without algorithmic noise or visual clutter.
- **Target Audience:**
  - **Creators & Talent:** Dancers, singers, musicians, athletes, visual artists, painters, photographers, filmmakers, designers, performers, and multi-disciplinary creators seeking visibility, community feedback, competition experience, and career opportunities.
  - **Recruiters & Organizations:** Talent agencies, casting directors, production houses, studios, sports academies, brands, event organizers, and employers seeking verified talent for jobs, internships, auditions, and freelance gigs.
  - **Judges & Mentors:** Domain experts evaluating competition entries with structured criteria and constructive scoring.
  - **Audiences & Enthusiasts:** Viewers discovering curated talent, following creators, engaging with posts, and tracking competitions.
  - **Future Sponsors & Partners:** Brands and institutions sponsoring competitions, prizes, and talent grants.
- **Problems the Platform Solves:**
  - Talent discovery on generic social networks is fragmented, buried under viral trends, and lacks structured skill categorization.
  - Creators lack a dedicated space combining social engagement, portfolio credibility, formal competitions, and career opportunities.
  - Online talent competitions often lack transparent evaluation criteria, structured judging workflows, and verifiable certificates/recognition.
  - Recruiters and casting teams struggle to filter authentic, skill-verified talent from unorganized social feeds.
- **Core Value Proposition:**
  - **For Talent:** A distraction-free, gallery-grade showcase where natural-colour talent media stands out, paired with competitions, verifiable recognition, and direct opportunity pipelines.
  - **For Recruiters & Organizations:** Structured discovery by talent category, skill filters, portfolio depth, and competition track record.
  - **For Judges & Organizers:** Purpose-built competition management (Talent Arena) with clear registration, submission, rubric-based scoring, and result publication.
- **Long-Term Product Vision:**
  - Evolve from a core social talent showcase and Talent Arena into a full-lifecycle talent ecosystem encompassing verified credentials/certificates, audition and hiring marketplaces, sponsored global championships, creator monetization/promotions, and enterprise recruiter tooling.

---

## B. Product Features and Requirements

> **Current Codebase Reality (Verified 2026-12-16):** The repository at `d:\Talent Hunt Production` is currently an **empty greenfield directory** with no application source code, UI screens, backend services, or database schemas implemented yet. All product features below are therefore **Planned** (none are implemented or in active code development yet).

### Status Legend

- **Implemented:** Verified present and functional in repository source code and tests.
- **In Development:** Actively being built in the current working tree.
- **Planned (Core MVP):** Target for initial platform releases.
- **Planned (Post-MVP):** Scheduled after core showcase, feed, and competition foundations.
- **Future Enhancement:** Long-term roadmap capabilities.

### Feature Breakdown

| #   | Feature Area                                               | Scope & Requirements                                                                                                                                                                                         | Current Status                           |
| --- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| 1   | **User Registration, Authentication & Onboarding**         | Account sign-up/sign-in, email/password or OAuth verification, role selection (Talent/Creator vs. Recruiter/Organization), onboarding flow for profile basics, primary talent categories, and skills.        | **Planned** (Not implemented)            |
| 2   | **User Profiles & Talent Portfolios**                      | Public creator profiles, bio, location, talent tags/categories, curated portfolio gallery (images, videos, external links), competition badges/achievements, follower/following counts, and profile editing. | **Planned** (Not implemented)            |
| 3   | **Social Feed & Content Publishing**                       | Home and discovery feed displaying creator posts, captions, category tags, media previews, publishing composer, edit/delete own posts, and clean editorial card layouts.                                     | **Planned** (Not implemented)            |
| 4   | **Photos, Videos & Media Uploads**                         | Upload, validation, storage, thumbnail generation, and playback/display for photos and videos while strictly preserving original natural colours (no grayscale filters).                                     | **Planned** (Not implemented)            |
| 5   | **Likes, Comments, Follows & Saved Posts**                 | Post likes/reactions, threaded or flat comments with moderation controls, follow/unfollow creators, and personal bookmarks/saved posts collection.                                                           | **Planned** (Not implemented)            |
| 6   | **Talent Categories & Skill Discovery**                    | Structured taxonomy of talent domains (e.g., Dance, Singing & Music, Sports, Art & Painting, Photography, Acting, Digital Media) and curated category browse views.                                          | **Planned** (Not implemented)            |
| 7   | **Search, Filters & Recommendations**                      | Global search across talent, posts, competitions, and opportunities; filtering by category, skill, location, and popularity; personalized or curated discovery recommendations.                              | **Planned** (Not implemented)            |
| 8   | **Online Competitions (Talent Arena)**                     | Dedicated Talent Arena section listing active, upcoming, and past competitions with rules, timelines, eligibility, prizes, natural-colour banners, and leaderboards.                                         | **Planned** (Not implemented)            |
| 9   | **Competition Registration & Submissions**                 | Entry registration workflow, submission upload (video/photo/portfolio piece), entry deadline enforcement, submission status tracking, and disqualification/withdrawal handling.                              | **Planned** (Not implemented)            |
| 10  | **Judges, Evaluation Criteria, Scoring & Results**         | Judge assignment to competitions, structured scoring rubrics/criteria, private judge review queue, score aggregation, tie-breaking/audit trail, and official result publication.                             | **Planned** (Not implemented)            |
| 11  | **Certificates, Achievements & Recognition**               | Digital certificates for winners/finalists/participants, verifiable recognition badges on creator profiles, and achievement history.                                                                         | **Planned** (Not implemented)            |
| 12  | **Jobs, Internships, Auditions & Freelance Opportunities** | Opportunity board for jobs, internships, auditions, and freelance gigs; detailed opportunity pages; application/submission flows using creator portfolios; application status tracking.                      | **Planned** (Not implemented)            |
| 13  | **Organization & Recruiter Accounts**                      | Verified organization/recruiter profiles, opportunity posting and management, applicant review pipeline, talent bookmarking/shortlisting, and direct outreach.                                               | **Planned** (Not implemented)            |
| 14  | **Messaging & Notifications**                              | Direct messaging (creator–recruiter, creator–creator with privacy controls) and real-time/in-app/email notifications for likes, comments, follows, competition updates, and opportunity statuses.            | **Planned** (Not implemented)            |
| 15  | **Subscriptions, Paid Promotions & Payment Integration**   | Creator/recruiter subscription tiers, promoted posts or featured talent placements, competition entry fees (if applicable), billing history, and secure payment gateway webhooks.                            | **Planned (Post-MVP)** (Not implemented) |
| 16  | **Admin Dashboard & Moderation**                           | Platform administration console for user/organization verification, content & comment moderation queues, competition governance, dispute resolution, and platform analytics.                                 | **Planned** (Not implemented)            |
| 17  | **Security, Privacy & Reporting**                          | Content/user reporting workflows, block/mute controls, privacy settings, RBAC enforcement, rate limiting, secure media handling, and audit logging.                                                          | **Planned** (Not implemented)            |

### Explicitly Classified Future Enhancements

- Sponsored branded challenges and multi-round live/regional championship brackets (Future Sponsor role).
- AI-assisted talent tagging, smart portfolio highlights, and semantic talent-to-opportunity matching.
- Native mobile apps (iOS/Android) complementing the responsive web platform.
- Public verification API/URLs for certificates and third-party portfolio embeds.

---

## C. Technology Stack and Architecture

> **Verified Repository Inspection (2026-12-16 — Task 1.2):**
> Monorepo workspace scaffolded with independent frontend (`apps/web`, Next.js `16.5.2`) and backend (`apps/api`, NestJS `12.7.1`) applications. Because Windows without Developer Mode blocks `npm` workspace directory symlinks (`EPERM`), dependencies are installed per-app (`apps/web/node_modules`, `apps/api/node_modules`) and orchestrated from root `package.json` via `npm --prefix`.
>
> **Git Isolation:** Dedicated Git repository inside `d:\Talent Hunt Production\.git\` (`main` branch). `.env`, `.env.local`, `node_modules/`, `.next/`, and `dist/` are excluded via `.gitignore`.

| Layer                                | Approved Stack (Founder-Confirmed)                             | Implementation Status                                   | Notes                                                                                                                                                                                                    |
| ------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend Framework & Libraries**   | **Next.js (`16.5.2`), React (`19.3.1`), TypeScript (`5.8.3`)** | **Scaffolded & Verified (`apps/web`)**                  | App Router, strict TypeScript, Zod public env validation, reusable API client (`apiFetch`), ESLint 9 flat config.                                                                                        |
| **Styling & UI Components**          | **Tailwind CSS (`4.3.5`) + shadcn/ui + `radix-ui`**            | **Primitives & `TalentMedia` Complete (`apps/web`)**    | `@tailwindcss/postcss`, `@theme inline`, `design-tokens.ts`, `radix-ui` (`1.8.4`), full UI primitive suite (`apps/web/src/components/ui/*`), natural-colour `TalentMedia`, and `/design-system` preview. |
| **Backend Framework & Architecture** | **NestJS (`12.7.1`) + Node.js (`v25.2.1`)**                    | **Scaffolded & Verified (`apps/api`)**                  | Modular NestJS app with `/api` global prefix, CORS, `ValidationPipe`, `GlobalHttpExceptionFilter`, `enableShutdownHooks()`, Zod env validation, `GET /api/health`.                                       |
| **Database & ORM**                   | **PostgreSQL (`19.0`) + Prisma (`6.19.3`)**                    | **Connected & Initial Migration Applied (`apps/api`)**  | `postgresql-x64-19` running on `localhost:5432` (`talent_hunt_dev`); `20261216121837_init_foundation` applied; `PrismaModule` & `PrismaService` lifecycle verified (`Connected` / `Disconnected`).       |
| **Authentication System**            | **Secure cookie-based sessions + RBAC**                        | **Approved — Not yet implemented (Stage 2)**            | Planned HTTP-only cookies + multi-role RBAC.                                                                                                                                                             |
| **Media Storage**                    | **Cloudinary**                                                 | **Approved — Not yet integrated (Stage 3)**             | `res.cloudinary.com` image remotePattern pre-allowed in `next.config.ts`; preserves natural colours.                                                                                                     |
| **Background Jobs**                  | **Redis + BullMQ**                                             | **Approved — Not yet configured**                       | Placeholder `REDIS_URL` in root `.env.example`.                                                                                                                                                          |
| **Real-Time Communication**          | **Socket.IO**                                                  | **Approved — Not yet configured (Stage 7)**             | Placeholder `NEXT_PUBLIC_SOCKET_URL` in `.env.example`.                                                                                                                                                  |
| **Testing**                          | **Vitest (`5.1.2`) + Playwright**                              | **Vitest Configured (`apps/web`) — Playwright Pending** | `@testing-library/react`, `jsdom`, and `node --test` token checks active in `apps/web`; Playwright E2E pending Stage 10 / Task 1.5+.                                                                     |
| **Payment Gateway**                  | Not yet selected                                               | **Pending (Stage 9)**                                   | Planned for subscriptions, paid promotions, and competition fees.                                                                                                                                        |
| **Deployment Infrastructure**        | **Vercel (Frontend) + Render (Backend)**                       | **Approved — Not yet configured (Stage 10)**            | `apps/web/tsconfig.json` kept self-contained for standalone Vercel root-directory builds.                                                                                                                |
| **Environment Variables & Config**   | **Root & App `.env.example` + Zod**                            | **Configured & Validated**                              | Root `.env.example`, `apps/web/.env.example` + `.env.local` (ignored), `apps/api/.env.example` + `.env` (ignored).                                                                                       |

### Current Folder Structure (`d:\Talent Hunt Production`)

```text
d:\Talent Hunt Production\
├── .agent\
│   └── rules\
│       └── talent-hunt-design-and-continuity.md   # Permanent AI development & continuity rules
├── .git\                                          # Dedicated local Git repo (branch: main)
├── apps\
│   ├── api\                                       # NestJS + Prisma + PostgreSQL backend (port 4000)
│   │   ├── prisma\
│   │   │   ├── migrations\                        # Initial foundation migration (20261216121837_init_foundation)
│   │   │   └── schema.prisma                      # PostgreSQL datasource & SystemMetadata foundation model
│   │   ├── src\
│   │   │   ├── common\                            # ApiResponse DTO & GlobalHttpExceptionFilter
│   │   │   ├── config\env.ts                      # Zod-validated backend env schema
│   │   │   ├── health\                            # GET /api/health endpoint
│   │   │   ├── prisma\                            # Global PrismaModule & PrismaService
│   │   │   ├── app.module.ts
│   │   │   └── main.ts                            # Shutdown hooks, CORS, ValidationPipe, GlobalFilter
│   │   ├── test\health.test.mjs                   # Unit tests for HealthController & env validation
│   │   ├── .env.example
│   │   ├── eslint.config.mjs
│   │   ├── nest-cli.json
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── web\                                       # Next.js + Tailwind + shadcn/ui frontend (port 3000)
│       ├── public\
│       │   ├── samples\color-calibration.svg      # Geometric natural-colour media verification asset
│       │   └── showcase\*.svg                     # Natural-colour creative discipline showcase compositions
│       ├── src\
│       │   ├── app\                               # App Router layout (AppShell), globals.css, public landing page (/), /design-system
│       │   ├── components\
│       │   │   ├── design-system\                 # PrimitivesPreview client showcase for /design-system
│       │   │   ├── layout\                        # AppShell, Navbar (+ mobile drawer), MobileNav, Footer, nav-items
│       │   │   ├── media\talent-media.tsx         # Natural-colour TalentMedia component (image/video)
│       │   │   ├── ui\                            # Monochrome shadcn/ui & Radix primitives (button..tooltip, states)
│       │   │   └── __tests__\                     # Vitest component, shell/navigation, landing & TalentMedia tests
│       │   └── lib\                               # Zod public env, design-tokens.ts (+ test), cn(), ApiError, apiFetch
│       ├── .env.example
│       ├── components.json
│       ├── eslint.config.mjs
│       ├── next.config.ts
│       ├── package.json
│       ├── postcss.config.mjs
│       ├── tsconfig.json
│       ├── vitest.config.ts
│       └── vitest.setup.ts
├── .env.example                                   # Root stack environment template
├── .gitignore                                     # Excludes node_modules, .env*, .next, dist, coverage
├── .prettierignore
├── .prettierrc
├── package.json                                   # Root scripts orchestrating apps/web & apps/api
├── PROJECT_MEMORY.md                              # Single source of truth (this file)
├── PROJECT_ROADMAP.md                             # Detailed 10-stage implementation checklist
└── tsconfig.base.json                             # Shared strict TypeScript baseline
```

---

## D. Database and API Documentation

> **Current Verified State (2026-12-16):** PostgreSQL 19.0 (`postgresql-x64-19`) is running on `localhost:5432` with database `talent_hunt_dev`. Prisma Client (`6.19.3`) is generated, initial migration `20261216121837_init_foundation` is applied, `prisma migrate status` reports `Database schema is up to date!`, and `GET /api/health` verifies live connectivity (`SELECT 1`).

### Local Database Setup & Migration Commands (`talent_hunt_dev`)

- **Env configuration (`apps/api/.env`):** `DATABASE_URL` configured for local PostgreSQL `talent_hunt_dev` (gitignored; never commit real credentials).
- **Database creation:** `psql -U postgres -c "CREATE DATABASE talent_hunt_dev;"`
- **Prisma commands:**
  - `npm run prisma:validate` — Validate `apps/api/prisma/schema.prisma`
  - `npm run prisma:generate` — Generate Prisma Client
  - `npm run prisma:migrate:dev` — Create/apply migrations locally
  - `npm run prisma:migrate:status` — Inspect migration status

### 1. Database Models and Relationships

- **`SystemMetadata` (`system_metadata`):** Minimal non-product foundation model establishing the initial Prisma Migrate baseline (`20261216121837_init_foundation`). No domain/product tables (`users`, `profiles`, `posts`, `competitions`, `opportunities`, etc.) exist yet.

### 2. Important Tables and Fields

| Table             | Model            | Columns                                                                                                  | Notes                                   |
| ----------------- | ---------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `system_metadata` | `SystemMetadata` | `key` (TEXT PK), `value` (TEXT NOT NULL), `created_at` (TIMESTAMP DEFAULT now), `updated_at` (TIMESTAMP) | Initial foundation baseline table only. |

### 3. API Routes and Responsibilities

| Method & Path     | Auth / Role | Controller / Module                                             | Responsibility                                                                                                                                                                                                                                                                       | Status          |
| ----------------- | ----------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| `GET /api/health` | Public      | `HealthController` (`apps/api/src/health/health.controller.ts`) | Checks API liveness and PostgreSQL connectivity via `PrismaService.isDatabaseHealthy()`. Returns `200` (`status: "ok"`, `database: "connected"`) when DB is connected, or `503` (`status: "degraded"`, `database: "disconnected"`, safe non-leaking `error`) when DB is unreachable. | **Implemented** |

### 4. Authentication and Authorization Rules

_None implemented yet._ Planned rules to enforce in code:

- Default-deny authorization on protected mutations and private data.
- Strict ownership checks for editing/deleting profiles, posts, portfolios, and submissions.
- Role-gated access for Recruiter/Organization actions, Judge scoring endpoints, Moderator queues, and Admin routes.
- Blind/conflict-of-interest checks for competition judging where required.

### 5. External Integrations

_None implemented yet._

### 6. Important Business Logic

_None implemented yet._ Key planned invariants to enforce upon implementation:

- Media uploads preserve natural colour fidelity (no forced grayscale processing).
- Competition submission windows enforce open/close timestamps server-side.
- Judge scores map strictly to configured competition evaluation criteria and are locked/audited upon result publication.
- Certificates link to verifiable competition and user records.

---

## E. UI/UX Design System — STRICTLY PROTECTED

> **STRICT PROTECTION NOTICE:** This design system is founder-approved and **strictly protected**. Do not alter the colour palette, introduce random accents, or redesign approved screens without explicit founder approval.

### Core Visual Direction

**Minimal, premium, modern black-and-white interface with naturally coloured talent photography.**

The entire platform must consistently follow this visual identity across desktop and mobile.

### Approved Colour System

| Token / Role           | Hex Value | Usage                                                 |
| ---------------------- | --------- | ----------------------------------------------------- |
| **Primary Background** | `#FFFFFF` | Page canvas, main surfaces                            |
| **Primary Text**       | `#111111` | Headings, body copy, primary icons                    |
| **Primary Button**     | `#000000` | Primary CTAs, active primary controls                 |
| **Button Text**        | `#FFFFFF` | Text and icons on `#000000` primary buttons           |
| **Secondary Text**     | `#737373` | Captions, metadata, muted labels, secondary icons     |
| **Card Background**    | `#FAFAFA` | Elevated cards, containers, feed/opportunity cards    |
| **Border**             | `#E5E5E5` | Hairline dividers, card borders, input borders        |
| **Muted Background**   | `#F5F5F5` | Secondary pills, subtle hover states, input/tag fills |

Use black, white, and neutral greys strictly as the interface's visual foundation.

### Non-Negotiable Design Rules

1. Keep the overall interface **strictly black and white**.
2. Do **not** introduce colourful themes, gradients, or colourful UI backgrounds.
3. Do **not** change the approved colour palette without explicit founder permission.
4. Do **not** introduce random accent colours into buttons, navigation, cards, sidebars, or interface components.
5. Keep buttons, icons, borders, navigation elements, typography, and other UI elements **monochromatic**.
6. Use clean, modern typography such as **Inter** or **Geist**.
7. Maintain generous whitespace and clear visual hierarchy.
8. Use subtle borders (`#E5E5E5`), minimal shadows, and restrained corner radii.
9. Avoid unnecessary animations, excessive rounded cards, and visual clutter.
10. Maintain consistent spacing, typography, icon sizes, and component styles.
11. Keep desktop and mobile layouts visually consistent.
12. Design responsive layouts intentionally instead of simply shrinking desktop layouts.

### IMPORTANT EXCEPTION: Talent Photographs and Visual Content

**Images and videos must NOT be forced into black and white.**

Talent Hunt is a platform for showcasing creativity and talent. Therefore:

- Dance photographs can retain their natural colours.
- Singing and music photographs can retain their natural colours.
- Sports photographs can retain their natural colours.
- Artworks and paintings must retain their original colours.
- Photography portfolios must display their original colours.
- Competition banners and thumbnails can use vibrant natural photography.
- User-uploaded images and videos must preserve their original appearance.

**Never apply CSS or server-side grayscale filters (`grayscale`, desaturation, monochrome overlays) to talent photographs or videos by default.**

> **The Golden Rule:** **BLACK AND WHITE UI + NATURALLY COLOURED TALENT CONTENT.**

### Approved Design Reference & Governed Screens

- **Approved Visual Reference:** The founder-approved **four-screen Talent Hunt mockup** (two mobile screens and two desktop screens).
  - _Verification Note (2026-12-16):_ The mockup image asset itself is not currently stored inside `d:\Talent Hunt Production`, so its specific layout details could not be directly inspected from disk. If the mockup file is later added to the repository (e.g., under `docs/design/`), inspect and document its exact layout specifications here.
- **Screens Governed by This Reference & Design System:**
  - Landing page
  - Home and discovery feed
  - Competition pages (Talent Arena)
  - Talent profiles
  - Portfolio galleries
  - Opportunities (jobs, internships, auditions, freelance)
  - Admin dashboard
  - All future screens
- **Change Control:**
  - Do **not** redesign existing approved pages unless explicitly requested by the founder.
  - Every new screen required by a feature must strictly reuse the existing black-and-white design system, tokens, typography, and component language.

### Implemented UI Primitives & `TalentMedia` Conventions (`apps/web/src/components/`)

- **UI Primitives (`src/components/ui/`):**
  - `button.tsx` (`Button`: `variant` = `default` | `secondary` | `outline` | `ghost`, `size` = `default` | `sm` | `lg` | `icon`, `asChild` via `Slot.Root`)
  - `input.tsx` (`Input`) & `textarea.tsx` (`Textarea`)
  - `select.tsx` (`Select`, `SelectGroup`, `SelectValue`, `SelectTrigger`, `SelectContent`, `SelectItem`, `SelectLabel`, `SelectSeparator`)
  - `checkbox.tsx` (`Checkbox`)
  - `card.tsx` (`Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`)
  - `badge.tsx` (`Badge`: `default` | `secondary` | `outline`)
  - `avatar.tsx` (`Avatar`, `AvatarImage` with `.talent-media` natural colour, `AvatarFallback`)
  - `dialog.tsx` (`Dialog`, `DialogTrigger`, `DialogContent`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription`, `DialogClose`)
  - `dropdown-menu.tsx` (`DropdownMenu`, `DropdownMenuTrigger`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuCheckboxItem`, `DropdownMenuLabel`, `DropdownMenuSeparator`, `DropdownMenuShortcut`)
  - `tabs.tsx` (`Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`)
  - `tooltip.tsx` (`TooltipProvider`, `Tooltip`, `TooltipTrigger`, `TooltipContent`)
  - `spinner.tsx` (`LoadingIndicator`: `label`, `showLabel`, `size`) & `skeleton.tsx` (`Skeleton`)
  - `empty-state.tsx` (`EmptyState`: `icon`, `title`, `description`, `action`) & `error-state.tsx` (`ErrorState`: `title`, `message`, `onRetry`, `retryLabel`)
- **Natural-Colour Media Component (`src/components/media/talent-media.tsx`):**
  - `TalentMedia`: props `type` (`'image' | 'video'`), `src`, `alt` (required), `poster`, `aspectRatio` (`'1:1' | '4:3' | '4:5' | '16:9' | '3:2' | 'auto'`), `objectFit` (`'cover' | 'contain'`), `caption`, `controls`, `autoPlay`, `muted`, `loop`, `playsInline`, `priority`, `errorTitle`, `errorMessage`, `onLoadComplete`, `onMediaError`.
  - **Behaviour:** Enforces `.talent-media` + inline `filter: none` with zero overlays, locks frame dimensions with aspect-ratio classes + `<Skeleton>` placeholder to avoid layout shift, supports SSR/cached image ref detection, and renders a retryable monochrome fallback on error.

---

## F. User Roles and Permissions

> **Implementation Status (2026-12-16):** Role definitions below represent the planned RBAC specification. No authentication or role enforcement is implemented in code yet.

| Role                               | Planned Access & Capabilities                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Guest**                          | Browse public landing page, public discovery feed, public talent profiles/portfolios, public Talent Arena competition listings/results, and public opportunity listings. Cannot publish, like, comment, follow, apply, submit competition entries, or message; prompted to sign up/sign in for interactive actions.                                                                                |
| **Talent / Creator**               | Manage own profile and portfolio; upload natural-colour photos/videos; publish, edit, and delete own posts; like, comment, follow, and save posts; register and submit entries to Talent Arena competitions; view personal scores/certificates; browse and apply to opportunities; send/receive messages and notifications; report abusive content; manage subscription/promotions (when enabled). |
| **Recruiter / Organization**       | Maintain verified organization profile; post, edit, and close jobs, internships, auditions, and freelance opportunities; search/filter talent portfolios; review and shortlist applicants; message candidates; sponsor or host organization-backed opportunities (subject to approval); manage recruiter subscription/promoted listings.                                                           |
| **Competition Judge**              | Access assigned competitions in Talent Arena; review eligible submissions; score entries against defined evaluation criteria and submit feedback; view judge schedule/progress. Cannot alter competition rules, view unrelated private user data, or publish final official results unilaterally if admin/organizer approval is required.                                                          |
| **Moderator**                      | Review reported posts, comments, profiles, and competition entries; hide/remove policy-violating content; issue warnings or temporary suspensions; escalate severe cases to Administrators. Cannot modify platform billing, system settings, or admin permissions.                                                                                                                                 |
| **Administrator**                  | Full platform governance: manage users, roles, and organization/judge verification; configure talent categories; create/manage/publish official Talent Arena competitions and results; oversee certificates; access moderation queues, audit logs, payment/subscription oversight, and platform analytics.                                                                                         |
| **Future Sponsor** _(Future Role)_ | Co-brand approved competitions or talent grants, view aggregate sponsor campaign metrics and branded challenge submissions, without accessing private creator credentials or moderation powers.                                                                                                                                                                                                    |

---

## G. Development Roadmap

> **Detailed Execution Checklist:** See [`PROJECT_ROADMAP.md`](PROJECT_ROADMAP.md) for the complete 10-stage, task-by-task implementation plan (`Tasks 1.1` through `10.4`), including dependencies, affected modules, backend/frontend/database requirements, acceptance criteria, and testing requirements.

### Completed Phases

- **Phase 0 — Project Initialization & Permanent Documentation (Completed 2026-12-16):**
  - Inspected workspace (`d:\Talent Hunt Production`).
  - Established `PROJECT_MEMORY.md` as the single source of truth.
  - Established `.agent/rules/talent-hunt-design-and-continuity.md` with mandatory continuity and UI protection rules.
- **Task 0.1 — Complete Project Audit (Completed 2026-12-16):**
  - Re-verified full repository tree (`Test-Path ".git"` = `False`; only `PROJECT_MEMORY.md` and `.agent/rules/talent-hunt-design-and-continuity.md` exist).
  - Verified that no frontend/backend code, database/ORM schema, auth logic, API routes, UI components, dependencies, or configuration files exist yet.
  - Categorized all 17 Talent Hunt product feature areas as **Not implemented** and flagged repository/security baseline gaps (parent `D:\.git` risk, missing `.gitignore`, missing `.env.example`, missing design mockup asset in workspace).
- **Task 0.2 — Implementation Plan & Roadmap Creation (Completed 2026-12-16):**
  - Created `PROJECT_ROADMAP.md` breaking all remaining work into independently testable tasks across the 10-stage sequence (Foundation & Design System → Auth & Onboarding → Profiles & Portfolios → Social Networking → Talent Discovery → Talent Arena → Opportunities Marketplace → Notifications & Admin → Payments & Monetization → Security, Testing & Deployment), excluding completed Phase 0/Task 0.1 items.
- **Task 1.1 & Task 1.2 — Workspace Scaffolding & Development Foundation (Completed 2026-12-16):**
  - Initialized dedicated `.git` (`main`), `.gitignore`, and `.env.example` templates.
  - Scaffolded `apps/web` (Next.js `16.5.2`, React `19.3.1`, TypeScript, Tailwind CSS `4.3.5`, shadcn/ui `components.json` + starter `Button`/`Card` using B&W palette + Inter font, Zod env, `apiFetch` + `ApiError`).
  - Scaffolded `apps/api` (NestJS `12.7.1`, TypeScript, Prisma `6.19.3` for PostgreSQL, Zod env validation, `GlobalHttpExceptionFilter`, `PrismaModule`/`PrismaService`, `GET /api/health`).
  - Configured Prettier, ESLint, strict TypeScript, and root convenience scripts (`npm --prefix`).
  - Verified `prisma validate`, `prisma generate`, `tsc --noEmit`, `eslint`, `prettier --check`, `nest build`, `next build`, and live dev server startup for both apps (`apps/web` HTTP `200`, `apps/api` `/api/health` HTTP `503` with PostgreSQL disconnected locally).
- **Task 1.3 — Protected Black-and-White Design System Tokens & Typography (Completed 2026-12-16):**
  - Implemented typed token registry (`apps/web/src/lib/design-tokens.ts`) and Tailwind v4 `@theme inline` + `:root` semantic variables (`apps/web/src/app/globals.css`) locked strictly to `#FFFFFF`, `#111111`, `#000000`, `#737373`, `#FAFAFA`, `#E5E5E5`, `#F5F5F5`.
  - Standardized Inter font hierarchy (`th-display`, `th-h1`, `th-h2`, `th-h3`, `th-body`, `th-body-sm`, `th-caption`, `th-overline`), restrained radii (`0.25rem`/`0.375rem`/`0.5rem`), subtle monochrome shadows, and `.talent-media` natural-colour preservation rule (`filter: none`).
  - Updated `layout.tsx`, `page.tsx`, `button.tsx`, and `card.tsx` to consume unified semantic tokens, added `/design-system` verification preview, and added automated token/CSS guard tests (`src/lib/design-tokens.test.ts`).
- **Task 1.4 — Core Monochrome UI Primitives & Natural-Colour `TalentMedia` Container (Completed 2026-12-16):**
  - Installed `radix-ui` (`1.8.4`) and built accessible monochrome shadcn/ui primitives (`button`, `input`, `textarea`, `select`, `checkbox`, `card`, `badge`, `avatar`, `dialog`, `dropdown-menu`, `tabs`, `tooltip`, `spinner`, `skeleton`, `empty-state`, `error-state`).
  - Built `TalentMedia` (`src/components/media/talent-media.tsx`) supporting images and videos with zero grayscale filters, aspect-ratio CLS prevention, skeleton loading, and retryable error states.
  - Installed Vitest (`5.1.2`) + React Testing Library + `jsdom`, expanded `/design-system` interactive preview, and verified all component, keyboard, and `TalentMedia` tests.
- **Task 1.5 — Responsive Application Shell, Navigation & Public Landing Page (Completed 2026-12-16):**
  - Built shared navigation config (`nav-items.ts`), sticky desktop/mobile-drawer `Navbar`, fixed mobile bottom `MobileNav`, `Footer`, and `AppShell` integrated into `RootLayout` (`layout.tsx`).
  - Built the public Talent Hunt landing page (`apps/web/src/app/page.tsx`) featuring the monochrome hero, natural-colour `TalentMedia` showcase compositions (`public/showcase/*.svg`), interactive category `Tabs`, Talent Arena pillars, and Opportunities Marketplace overview.
  - Verified shell, mobile drawer keyboard handling, navigation link integrity, and landing page natural-colour media in Vitest (`shell-and-landing.test.tsx`).
- **Task 1.6 — Database Connection, ORM Setup & Health-Check Baseline (Completed 2026-12-16):**
  - Verified local PostgreSQL 19.0 (`postgresql-x64-19` Running on `localhost:5432`, database `talent_hunt_dev`) and `apps/api/.env` configuration.
  - Added minimal `SystemMetadata` (`system_metadata`) foundation model, ran `prisma migrate dev --name init_foundation` (`20261216121837_init_foundation`), and verified `prisma migrate status` reports `Database schema is up to date!`.
  - Enabled NestJS shutdown hooks (`app.enableShutdownHooks()`) and verified `PrismaService` `Connected` / `Disconnected` lifecycle via `NestFactory.createApplicationContext` + `app.close()`.
  - Verified live `GET /api/health` HTTP `200` (`database: "connected"`), simulated DB unavailability HTTP `503` (`database: "disconnected"`, safe non-leaking `error`), recovery HTTP `200`, `npm run test:api` (`3/3`), `npm run lint`, `npm run typecheck`, and `npm run build:api`.

### Current Development Phase

- **Stage 1 — Foundation and Design System (Completed 2026-12-16 — Tasks `1.1`–`1.6` Complete; Next: Stage 2):**
  - Stage 1 foundation is complete across frontend (`apps/web`) and backend (`apps/api` + PostgreSQL 19.0 + Prisma). Ready to begin **Stage 2 — Authentication and Onboarding** upon founder approval.

### Pending Tasks (Ordered)

1. **Stage 2 — Authentication & Onboarding (`Tasks 2.1–2.5`):** Registration, password hashing, secure cookie sessions, email verification/reset, RBAC guards, and onboarding wizard.
2. **Core MVP Implementation (`Stages 2–5`):**
   - Auth & Onboarding (secure cookie sessions + RBAC)
   - Profiles & Talent Portfolios (Cloudinary natural-colour media)
   - Social Feed, Media Uploads & Engagement (likes, comments, follows, saves)
   - Talent Categories, Search & Filters
3. **Talent Arena (Competitions MVP — `Stage 6`):** Competition listing, registration, submissions, judge scoring, results, and certificates.
4. **Opportunities & Recruiter Flow (`Stage 7`):** Organization accounts, job/audition/freelance listings, applications, Socket.IO messaging.
5. **Admin, Moderation, Monetization & Hardening (`Stages 8–10`):** Admin dashboard, reporting/moderation, Redis/BullMQ jobs, payments, security & E2E verification, Vercel/Render deployment.

### Bugs and Known Issues

- **Mockup visual asset absent from workspace:** The founder-approved four-screen mockup referenced in requirements is not yet present as an image file inside `d:\Talent Hunt Production`.
- **Node/npm sandbox & Windows symlink constraints:** `node.exe` / `npm` live at `D:\` outside the standard sandbox root (requiring unsandboxed execution for Node/npm commands), and Windows without Developer Mode blocks `npm` workspace symlinks (`EPERM`), solved by using independent per-app installs (`apps/web`, `apps/api`) orchestrated with `npm --prefix`.
- **Non-elevated Windows service control note:** Stopping/starting the `postgresql-x64-19` Windows service requires Administrator elevation, so Task 1.6 DB unavailability (`503`) was verified via an isolated NestJS instance with an unreachable `DATABASE_URL` (`localhost:59999`) alongside live recovery against `talent_hunt_dev` (`200`).
- _(Resolved 2026-12-16)_ Dedicated `.git` repository initialized inside `d:\Talent Hunt Production`, resolving parent `D:\.git` traversal.
- _(Resolved 2026-12-16)_ PostgreSQL 19.0 (`postgresql-x64-19`) installed and running with `talent_hunt_dev` and initial Prisma migration `20261216121837_init_foundation` applied.

### Upcoming Features & Technical Improvements

- Automated unit/integration testing (`Vitest`) and E2E testing (`Playwright`) setup.
- Media validation, compression/transcoding pipeline via Cloudinary preserving original colour profiles without monochrome filters.
- CI/CD pipeline and Vercel/Render deployment configuration.

### Testing and Deployment Status

- **Testing Status:** `apps/web` runs Vitest (`11/11`) + `node --test` (`3/3`); `apps/api` runs `node --test` (`3/3` `HealthController` + `validateEnv`), `prisma validate`, `prisma migrate status`, `nest build`, live `/api/health` (`200` connected, `503` simulated unavailable, `200` recovery), and NestJS `Connected`/`Disconnected` lifecycle verification; typecheck, lint, and format:check pass. Playwright E2E pending later stages.
- **Deployment Status:** Not deployed yet (Vercel & Render configurations pending Stage 10).

---

## H. Important Decisions and Change History

| Date                                                    | Summary of Change                                                                                                                                                                                                                    | Rationale                                                                                                                                                                                                                                                                                                                                         | Files / Modules Affected                                                                                                                                                                                                                                                                                                                                                                                          | Dependencies / Integrations                                                                                                                             | Testing & Remaining Issues                                                                                                                                                                                                                 |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **2026-12-16**                                          | Initialized permanent project documentation (`PROJECT_MEMORY.md`) and AI continuity/design rules (`.agent/rules/talent-hunt-design-and-continuity.md`).                                                                              | Establish a single source of truth for future AI sessions, lock the approved black-and-white + natural-colour-media UI design system, and record the verified empty initial state of the repository.                                                                                                                                              | `PROJECT_MEMORY.md`, `.agent/rules/talent-hunt-design-and-continuity.md`                                                                                                                                                                                                                                                                                                                                          | None                                                                                                                                                    | Verified workspace contents (`0` existing files/dirs) and saved both Markdown files. Remaining: initialize dedicated Git repo inside `d:\Talent Hunt Production` and select tech stack before coding.                                      |
| **2026-12-16 (Task 0.1)**                               | Executed complete repository audit across structure, stack, DB/ORM, auth, pages/components, placeholders, dependencies/config, security posture, and product requirements; updated `PROJECT_MEMORY.md`.                              | Establish a verified audit baseline before writing any application code. Confirmed `Test-Path ".git"` is `False` (parent `D:\.git` hazard), zero app files exist, and all 17 product features are Not implemented.                                                                                                                                | `PROJECT_MEMORY.md`                                                                                                                                                                                                                                                                                                                                                                                               | None                                                                                                                                                    | Audited full workspace tree via recursive listing and file inspection. Remaining: initialize dedicated Git repo, add `.gitignore`/`.env.example`, confirm stack, and resolve missing mockup asset reference.                               |
| **2026-12-16 (Task 0.2)**                               | Created detailed 10-stage implementation plan (`PROJECT_ROADMAP.md`) and linked it in `PROJECT_MEMORY.md`.                                                                                                                           | Break all unimplemented features into small, independently testable tasks (Stages 1–10, Tasks 1.1–10.4) with explicit dependencies, backend/frontend/DB requirements, acceptance criteria, and testing requirements.                                                                                                                              | `PROJECT_ROADMAP.md`, `PROJECT_MEMORY.md`                                                                                                                                                                                                                                                                                                                                                                         | None                                                                                                                                                    | Verified workspace still contains no app code so completed Phase 0 / Task 0.1 items are excluded from remaining implementation schedule. Next: Stage 1 (`Task 1.1` Git isolation, stack lock, and scaffolding).                            |
| **2026-12-16 (Task 1.1 — Workspace Prep)**              | Locked founder-approved technology stack, initialized local Git repo (`main`), created `.gitignore` and `.env.example`, and updated `PROJECT_MEMORY.md`.                                                                             | Isolate Talent Hunt from parent `D:\.git`, guard future secrets/artifacts, and record approved stack (Next.js/React/TS, Tailwind/shadcn/ui, NestJS/Node, PostgreSQL/Prisma, cookie sessions+RBAC, Cloudinary, Redis/BullMQ, Socket.IO, Vitest/Playwright, Vercel/Render). Held back app scaffolding per explicit instruction not to scaffold yet. | `.git/`, `.gitignore`, `.env.example`, `PROJECT_MEMORY.md`                                                                                                                                                                                                                                                                                                                                                        | None installed yet                                                                                                                                      | Verified `git init` & `git rev-parse --show-toplevel` (`D:/Talent Hunt Production`). Remaining: resolve Node/npm sandbox access and scaffold frontend/backend apps when approved.                                                          |
| **2026-12-16 (Task 1.2 — Scaffolding & Foundation)**    | Scaffolded `apps/web` (Next.js 16 + Tailwind 4 + shadcn/ui) and `apps/api` (NestJS 12 + Prisma 6 + PostgreSQL), configured TypeScript, ESLint, Prettier, Zod env validation, `GlobalHttpExceptionFilter`, and `GET /api/health`.     | Establish independent frontend/backend workspaces avoiding Windows symlink `EPERM` via per-app installs (`npm --prefix`), validate environment & error handling, and verify both servers boot cleanly.                                                                                                                                            | Root `package.json`, `tsconfig.base.json`, `.prettierrc*`, `apps/web/*`, `apps/api/*`, `PROJECT_MEMORY.md`, `PROJECT_ROADMAP.md`                                                                                                                                                                                                                                                                                  | Next.js `16.5.2`, React `19.3.1`, Tailwind `4.3.5`, NestJS `12.7.1`, Prisma `6.19.3`, Zod `3.25.0`, Prettier `3.10.3`                                   | Passed: `prisma validate`, `prisma generate`, `typecheck`, `lint`, `format:check`, `nest build`, `next build`, `apps/web` HTTP `200`, `apps/api` `/api/health` HTTP `503` (local PostgreSQL not running at `localhost:5432`).              |
| **2026-12-16 (Task 1.3 — Design Tokens & Typography)**  | Implemented protected B&W `@theme inline` tokens, Inter typography hierarchy, `.talent-media` natural-colour rule, typed `design-tokens.ts`, `/design-system` preview, and token verification tests.                                 | Lock the founder-approved monochrome palette (`#FFFFFF`, `#111111`, `#000000`, `#737373`, `#FAFAFA`, `#E5E5E5`, `#F5F5F5`) and Inter scale across Tailwind v4 & shadcn/ui without duplicating configs or introducing colourful UI accents.                                                                                                        | `apps/web/src/lib/design-tokens.ts`, `apps/web/src/lib/design-tokens.test.ts`, `apps/web/src/app/globals.css`, `apps/web/src/app/layout.tsx`, `apps/web/src/app/page.tsx`, `apps/web/src/app/design-system/page.tsx`, `apps/web/src/components/ui/button.tsx`, `apps/web/src/components/ui/card.tsx`, `apps/web/tsconfig.json`, `apps/web/package.json`, `PROJECT_MEMORY.md`, `PROJECT_ROADMAP.md`                | None added                                                                                                                                              | Verified `test:tokens` (`3/3` pass), `typecheck`, `lint`, `format:check`, and `next build` (`/` and `/design-system`). Unresolved env dep: local PostgreSQL still not running (`localhost:5432`).                                          |
| **2026-12-16 (Task 1.4 — UI Primitives & TalentMedia)** | Created 16 reusable monochrome UI primitives (`ui/*`) powered by `radix-ui`, built natural-colour `TalentMedia` (`media/talent-media.tsx`), added Vitest + Testing Library suite, and expanded `/design-system` interactive preview. | Provide accessible, consistent shadcn/ui primitives strictly aligned to the B&W palette while guaranteeing zero grayscale filters, CLS prevention, and loading/error handling for creator photos and videos.                                                                                                                                      | `apps/web/src/components/ui/*`, `apps/web/src/components/media/talent-media.tsx`, `apps/web/src/components/design-system/primitives-preview.tsx`, `apps/web/src/components/__tests__/primitives-and-media.test.tsx`, `apps/web/public/samples/color-calibration.svg`, `apps/web/vitest.config.ts`, `apps/web/vitest.setup.ts`, `apps/web/package.json`, `package.json`, `PROJECT_MEMORY.md`, `PROJECT_ROADMAP.md` | `radix-ui@1.8.4`, `vitest@5.1.2`, `@vitejs/plugin-react`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `jsdom` | Verified `test:web` (`7/7` Vitest + `3/3` token tests), `typecheck`, `lint`, `format:check`, and `next build`. Unresolved: local PostgreSQL (`localhost:5432`) and four-screen mockup asset absent from workspace.                         |
| **2026-12-16 (Task 1.5 — App Shell & Landing Page)**    | Built responsive `AppShell`, `Navbar` (desktop bar + mobile drawer), `MobileNav` (fixed bottom bar), `Footer`, and public Talent Hunt landing page (`/`), plus natural-colour showcase SVG compositions and shell/landing tests.     | Deliver intentional desktop and mobile navigation alongside a distraction-free monochrome landing page showcasing natural-colour talent frames with zero dead links or fake product features.                                                                                                                                                     | `apps/web/src/components/layout/*`, `apps/web/src/app/layout.tsx`, `apps/web/src/app/page.tsx`, `apps/web/public/showcase/*.svg`, `apps/web/src/components/__tests__/shell-and-landing.test.tsx`, `PROJECT_MEMORY.md`, `PROJECT_ROADMAP.md`                                                                                                                                                                       | None added                                                                                                                                              | Verified `test:web` (`11/11` Vitest + `3/3` token tests), `typecheck`, `lint`, `format:check`, `next build`, and live `next dev` HTTP `200` on `/` & `/design-system`. Remaining: Task 1.6 PostgreSQL setup, Playwright E2E, mockup asset. |
| **2026-12-16 (Task 1.6 — DB Baseline Partial)**         | Checked local PostgreSQL (not installed), configured `talent_hunt_dev` in `.env*`, enabled NestJS shutdown hooks, refined `/api/health` `503` error payload, added Prisma migration scripts & `apps/api/test/health.test.mjs`.       | Establish Prisma/PostgreSQL foundation & clean lifecycle disconnection without silently installing software or falsely marking DB integration complete while PostgreSQL is absent.                                                                                                                                                                | `.env.example`, `package.json`, `apps/api/.env.example`, `apps/api/package.json`, `apps/api/src/main.ts`, `apps/api/src/health/health.controller.ts`, `apps/api/test/health.test.mjs`, `PROJECT_MEMORY.md`, `PROJECT_ROADMAP.md`                                                                                                                                                                                  | None added                                                                                                                                              | Verified `test:api` (`3/3`), `prisma validate`, `typecheck`, `lint`, `build:api`, and live `/api/health` (`503` disconnected). Blocked: PostgreSQL install, `talent_hunt_dev` creation, `migrate dev`, and live `200` probe.               |
| **2026-12-16 (Task 1.6 — Completed)**                   | Added `SystemMetadata` foundation model, applied initial Prisma migration (`20261216121837_init_foundation`) to `talent_hunt_dev`, added `PrismaService` disconnect logging, and verified live DB connectivity & lifecycle.          | Complete Stage 1 database baseline against local PostgreSQL 19.0 without creating future product tables yet.                                                                                                                                                                                                                                      | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261216121837_init_foundation/migration.sql`, `apps/api/src/prisma/prisma.service.ts`, `PROJECT_MEMORY.md`, `PROJECT_ROADMAP.md`                                                                                                                                                                                                                    | PostgreSQL `19.0` (`postgresql-x64-19`)                                                                                                                 | Verified `prisma migrate status` up to date, NestJS `Connected`/`Disconnected` lifecycle, live `/api/health` `200` connected, `503` simulated unavailable, `200` recovery, `test:api` (`3/3`), `lint`, `typecheck`, `build:api`.           |

---

## I. Current Development Status

- **Completed:**
  - Phase 0, Task 0.1, Task 0.2: Project documentation (`PROJECT_MEMORY.md`, `PROJECT_ROADMAP.md`, `.agent/rules/talent-hunt-design-and-continuity.md`) and baseline audit.
  - **Stage 1 Complete (`Tasks 1.1`–`1.6`):**
    - **Task 1.1 & 1.2:** Isolated `.git` (`main`), `.gitignore`, `.env.example`, root scripts, `apps/web`, `apps/api`.
    - **Task 1.3:** Protected B&W `@theme inline` tokens, `design-tokens.ts`, Inter typography scale, `.talent-media` rule.
    - **Task 1.4:** Complete monochrome UI primitive library (`ui/*`), natural-colour `TalentMedia`, Vitest suite.
    - **Task 1.5:** Responsive `AppShell`, `Navbar`, `MobileNav`, `Footer`, and public landing page (`/`).
    - **Task 1.6:** PostgreSQL 19.0 (`talent_hunt_dev`) connected, `20261216121837_init_foundation` migration applied (`system_metadata`), `PrismaService` lifecycle verified, and live `GET /api/health` (`200` connected / `503` disconnected / `200` recovery) verified.
- **Currently Being Developed:**
  - None — Stage 1 (`Task 1.6`) complete and stopped for founder review.
- **Pending:**
  - Clarify/provide the four-screen visual mockup asset (e.g., under `docs/design/`).
  - Begin **Stage 2 — Authentication & Onboarding** (`Tasks 2.1–2.5`) upon founder approval.
- **What Should Be Developed Next:**
  1. **Task 2.1 — User Account Model, Password Hashing & Registration API/UI:** Add `User` schema/migration, Argon2id/bcrypt password hashing, registration endpoint, and monochrome register form.
  2. **Task 2.2 — Sign-In, Session Handling & Sign-Out:** Secure HTTP-only cookie sessions and auth state hydration.
  3. **Task 2.4 & 2.5 — RBAC Guards & Multi-Step Onboarding:** Role enforcement and Talent/Recruiter onboarding flow.
