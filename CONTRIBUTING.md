# Contributing

Thanks for helping. Issues, ideas and pull requests are all welcome.

## Before you start

- **Questions and ideas** go to [Discussions](https://github.com/Andrew-Chemis/aws-architecture-diagrams/discussions).
- **Bugs** go to an [issue](https://github.com/Andrew-Chemis/aws-architecture-diagrams/issues/new/choose), with the
  description, CDK app or template you gave the skill and what came out.
- **Security problems** do not go in a public issue: see [SECURITY.md](SECURITY.md).
- For a larger change, open an issue or a discussion first so we can agree on the shape before you write it.

## The rules this repository keeps

These come from [CLAUDE.md](CLAUDE.md), and the tests enforce most of them.

- **No AWS icon in the repository, ever.** Not the zip, not an extracted file, not a test fixture, not a built
  example (a built SVG, PNG or HTML page holds icon data). AWS gives no licence to redistribute the set. Tests draw
  their own stand-in pictures. Never fetch icons from a mirror.
- Icons are embedded unmodified: scaled uniformly, never recoloured, cropped, rotated or flipped.
- `SKILL.md` stays lean and holds no copy of the helper or the pack.
- The pack is data in Lede's format: names and line styles, no path, no pattern, no code.
- Group colours come from AWS's own group icon files. Do not invent a group kind AWS's diagrams do not have.
- No dependencies, apart from the release tooling in `.github/release/`.

## Making a change

```sh
git switch -c my-change
npm test            # Node 22 or later, no install step
```

1. Work on a branch and open a pull request against `main`.
2. Use [Conventional Commits](https://www.conventionalcommits.org/) for the pull request title (`fix: ...`,
   `feat: ...`, `docs: ...`). Pull requests are squash-merged, so the title becomes the commit.
3. Do not tag, bump a version or edit `CHANGELOG.md`. Every merge to `main` releases the next patch on its own; a `chore(minor):` title
   asks for a minor.

## Licence

By contributing you agree that your contribution is licensed under the [Apache License 2.0](LICENSE), as section 5
of that licence describes.
