# Talent Hunt — Permanent AI Development & Continuity Rules

These rules are **mandatory and persistent** across all AI development sessions on the **Talent Hunt** platform.

---

## 1. Core Continuity & Development Rules

1. **Read `PROJECT_MEMORY.md` first:** Always read `PROJECT_MEMORY.md` before starting any significant development task.
2. **Follow documented architecture & decisions:** Follow the documented architecture, product requirements, user roles, and technical decisions recorded in `PROJECT_MEMORY.md`.
3. **Never change the approved black-and-white UI theme:** Keep the interface strictly black, white, and neutral greys using the approved palette (`#FFFFFF`, `#111111`, `#000000`, `#737373`, `#FAFAFA`, `#E5E5E5`, `#F5F5F5`) and clean modern typography (Inter or Geist). Do not introduce colourful UI themes, gradients, or random accent colours.
4. **Never redesign approved screens without explicit founder approval:** Treat the founder-approved four-screen mockup (two mobile, two desktop) and any existing approved screens as protected. Build new screens strictly within the existing design system.
5. **Preserve the natural colours of user-uploaded talent photographs and videos:** Never apply grayscale filters or forced monochrome styling to talent photos, artworks, competition banners, thumbnails, or videos. Follow the rule: **Black and white UI + naturally coloured talent content.**
6. **Reuse existing components and design tokens:** Check existing UI primitives, styles, utilities, and services before creating new ones; reuse components and design tokens wherever possible.
7. **Avoid unnecessary dependencies or duplicate functionality:** Do not add redundant libraries or duplicate existing logic across modules.
8. **Never ship fake or non-functional features:** Never create fake buttons, dummy integrations, mocked success flows, or non-functional placeholders and present them as complete.
9. **Protect all secrets and credentials:** Never expose, hardcode, commit, or log API keys, passwords, tokens, secrets, or private credentials.
10. **Test before marking complete:** Test every major feature (and verify builds/checks) before marking it complete, and report exact test scope and results accurately.
11. **Keep documentation synchronized:** Update `PROJECT_MEMORY.md` after every significant implementation, schema/API update, or configuration change.
12. **Do not delete existing functionality blindly:** Never remove existing features, files, or configurations without understanding their purpose and obtaining founder approval when necessary.
13. **Surface conflicts early:** If a new requirement conflicts with an existing architectural decision, design rule, or product scope in `PROJECT_MEMORY.md`, explain the conflict clearly before making major changes.
14. **Ask before major changes:** Ask for explicit founder approval before making major changes to the design system, system architecture, database foundations, or product direction.

---

## 2. Automatic Documentation Update Policy (Mandatory)

Whenever you perform development work in Talent Hunt:

- Update `PROJECT_MEMORY.md` after completing every meaningful task—**do not wait to be asked**.
- Record new features and accurately update their implementation status (`Implemented`, `In Development`, `Planned`, `Future Enhancement`).
- Record modified files and modules.
- Record database schema, model, migration, and API route changes.
- Record new packages, dependencies, environment variables, and external integrations.
- Record important bugs, fixes, and known limitations.
- Update the Development Roadmap (Section G) and Current Development Status (Section I).
- Add a dated entry to Important Decisions and Change History (Section H).
- Keep documentation accurate and remove or mark superseded information clearly.
- Before ending a task, verify that `PROJECT_MEMORY.md` reflects the actual state of the code on disk. Never claim documentation was updated unless the update has been written and verified.

---

## 3. Session Startup Checklist (Every New Session)

At the beginning of every new development session:

1. Read this rule file (`.agent/rules/talent-hunt-design-and-continuity.md`).
2. Read `PROJECT_MEMORY.md`.
3. Inspect the current Git working tree (ensuring commands target `d:\Talent Hunt Production` rather than any parent folder repository) and relevant source files.
4. Compare the actual implementation on disk with the documented development status in `PROJECT_MEMORY.md`.
5. Identify incomplete tasks, failing checks, and existing issues.
6. Continue from the verified current development stage instead of restarting or rebuilding already-completed work.

**Source-of-Truth Conflict Resolution:** If the actual codebase and `PROJECT_MEMORY.md` disagree, treat the actual code on disk as evidence of implementation, investigate the discrepancy, and update `PROJECT_MEMORY.md` accurately. Never blindly overwrite working code to match outdated documentation.
