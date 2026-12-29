# CLAUDE.md

AWS architecture diagrams with the official icons: one skill (`skills/aws-architecture-diagram/`), its scripts
(`aws-icons.mjs` draws and lints, `layout.mjs` holds the layout rules, `inventory.mjs` reads templates, `compare.mjs` holds a diagram against them) and a pack file for Lede (`aws.pack.json`). See
`README.md`.

```sh
npm test                                                            # everything; no install step
node --test --test-name-pattern="check fails" test/helper.test.mjs  # one group of tests
node skills/aws-architecture-diagram/scripts/aws-icons.mjs check examples/*.src.svg
node scripts/names.mjs    # icon names against the local AWS package
node eval/score.mjs event-api drawn.src.svg    # score a drawing; eval/README.md
```

Rules:

- **No AWS icon in this repository, ever.** Not the zip, not an extracted file, not in a test fixture, not in a
  built example (a built SVG, PNG or HTML page holds icon data; `.gitignore` keeps them out). AWS gives no licence
  to redistribute the set. Tests draw their own stand-in
  pictures. Never fetch icons from a mirror.
- Icons are embedded unmodified: scaled uniformly, never recoloured, cropped, rotated or flipped.
- The skill ships as its whole folder (the release zip, the plugin). Every run reads all of `SKILL.md`, so it holds
  no copy of a script or the pack, and anything only some diagrams need goes in `reference/`.
- A layout rule a program can check belongs in `layout.mjs` (or in `aws-icons.mjs` when it is about the SVG source), with a case
  in `test/helper.test.mjs`, and not in the review checklist. `layout.mjs` sees plain shapes, never SVG. A rule in `SKILL.md` and the lint that checks it must give the same number.
- Every fault someone finds in a picture becomes a lint rule, or a property in `test/vpc-properties.test.mjs` when it is about how `draw.mjs`
  places things, in the same change as its fix.
- The skill works in full without Lede. Look at a rendered PNG after changing a layout rule or an example.
- The pack format belongs to Lede (`lede-lang/lede`, spec section 9, "Icons and packs"). A pack is data: names
  and line styles, no path, no pattern, no code. `test/pack.test.mjs` checks the same forms Lede checks.
- Group colours come from AWS's own group icon files. Do not invent a kind AWS's diagrams do not have.
- No dependencies: Node's own test runner, no install step. The one exception is semantic-release, locked in
  `.github/release/` and installed only by the release workflow.
- Conventional Commits. All types release a patch; `chore(minor):` a minor; no `!` and no `BREAKING CHANGE`.
  Semantic-release (`.releaserc.json`) writes the tag (`v0.x.y`), `CHANGELOG.md` and the GitHub release on each push
  to `main`; do not edit any of them by hand.
- Work on a branch and open a pull request.
