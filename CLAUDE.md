# CLAUDE.md

AWS architecture diagrams with the official icons: one skill (`skills/aws-architecture-diagram/`), its helper
script and a pack file for Lede (`aws.pack.json`). See `README.md`.

Rules:

- **No AWS icon in this repository, ever.** Not the zip, not an extracted file, not in a test fixture, not in a
  built example (a built SVG, PNG or HTML page holds icon data; `.gitignore` keeps them out). AWS gives no licence
  to redistribute the set. Tests draw their own stand-in pictures. Never fetch icons from a mirror.
- Icons are embedded unmodified: scaled uniformly, never recoloured, cropped, rotated or flipped.
- The skill ships as its whole folder (the release zip, the plugin). `SKILL.md` holds no copy of the helper or
  the pack: every run reads all of it, so a copy costs tokens on every run (dropped 2026-12-16). Keep it lean.
- The pack format belongs to Lede (`lede-lang/lede`, spec section 9, "Icons and packs"). A pack is data: names
  and line styles, no path, no pattern, no code. `test/pack.test.mjs` checks the same forms Lede checks.
- Group colours come from AWS's own group icon files. Do not invent a kind AWS's diagrams do not have.
- No dependencies: Node's own test runner, no install step.
- Conventional Commits. All types release a patch; `chore(minor):` a minor; no `!` and no `BREAKING CHANGE`.
  Versions are tags (`v0.x.y`) written by the release workflow; do not tag or bump by hand.
- Work on a branch and open a pull request.
