# Repository guide

A Claude Code plugin **marketplace** (`.claude-plugin/marketplace.json`). Plugins
live under `packages/<name>/`, each with its own `.claude-plugin/plugin.json` and
skills under `skills/<skill>/SKILL.md`.

Plugins that are unfinished or only work with Aries's own setup are listed in
`.claude-plugin/experimental.json` instead, a second marketplace that people add by its
link. Only that file is downloaded, so its sources are `git-subdir`, not relative paths.

## Validate before committing

Run these on every plugin you touched, plus the marketplace and the skill linter:

```bash
claude plugin validate . --strict                 # marketplace manifest
claude plugin validate .claude-plugin/experimental.json  # experimental marketplace manifest
claude plugin validate ./packages/<name> --strict  # a plugin + its skills' frontmatter
pnpm lint:skills                                   # SKILL.md frontmatter lint rules
pnpm test                                          # hook and helper tests
```

When you touch a hook script (`packages/*/scripts/`), `pnpm test`
is the one that catches it. Run a single file with `pnpm --filter <name> exec bats scripts/<file>.bats`.

## Editing skills

Changes to a `SKILL.md` body take effect immediately in a running session; changes
to `plugin.json`, hooks, or MCP config need `/reload-plugins` or a restart.

## References

- [Skills](https://code.claude.com/docs/en/skills): `SKILL.md` structure,
  frontmatter, and supported features.
- [Plugins](https://code.claude.com/docs/en/plugins): authoring plugins and their
  components.
- [Plugin marketplaces](https://code.claude.com/docs/en/plugin-marketplaces):
  `.claude-plugin/marketplace.json` and distribution.
- [Plugins reference](https://code.claude.com/docs/en/plugins-reference): full
  manifest and directory-layout reference.
