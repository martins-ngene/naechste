# Contributing to Nächste

Thanks for helping. Please open an issue before larger changes so we can
agree on the approach first.

## Setup

Follow [Local setup](README.md#local-setup) in the README. To try generated
apps and the connector, run the local Nextcloud in `dev/` (see
[Try a generated app locally](README.md#try-a-generated-app-locally)).

## Before you open a pull request

Run the same checks as CI:

```bash
pnpm build
pnpm lint
pnpm typecheck
pnpm test
```

If you changed the connector (`nextcloud-app/naechste_connector`):

```bash
cd nextcloud-app/naechste_connector
composer install
composer lint
composer test
```

## Conventions

- Branch names: `feat/…`, `fix/…`, `docs/…`, `test/…`, `chore/…`
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/),
  for example `feat(generator): add date fields`.
- Generated PHP and Vue come from templates in `packages/generator/src/render`.
  After changing a template, refresh the snapshots with
  `pnpm --filter @naechste/generator test -u` and review the diff.
- The language model only ever produces an app spec, never code. Keep it
  that way: new features belong in the spec schema and the templates.

## License

By contributing you agree that your work is licensed under
[AGPL-3.0-or-later](LICENSE).
