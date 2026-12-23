# Releasing @eserstack/aya

The CLI uses its own stable version in `apps/cli/package.json`. A tag like `aya-cli-v0.1.0` selects the
CLI workflow independently of the main application and Apple releases.

## Local verification

From the repository root with Node 24+ and the pinned pnpm version, run

```sh
pnpm install --frozen-lockfile
pnpm aya --help
pnpm --filter @eserstack/aya test
pnpm --filter @eserstack/aya build
AYA_TEST_BUNDLE=1 pnpm --filter @eserstack/aya test
cd apps/cli
pnpm pack
```

The webclient build helper bundles the shared Markdown renderer and preview components into `dist/aya.mjs`.
An official Node.js 26.14.0 distribution can turn the bundle into a standalone executable with
`node --build-sea=sea.json` from `apps/cli`. On macOS run `codesign --force --sign - dist/aya` before testing.
The macOS build uses an ad hoc signature. The workflow does not notarize it or sign the Windows executable.

## One-time setup

Grant release access only to trusted maintainers. Protect the `aya-cli-v*` tag pattern.
Configure these Actions secrets on `eser/aya.is` before the first tag.

- `NPM_TOKEN` needs permission to create and publish the public package `@eserstack/aya`.
  Use a granular npm token with non-interactive publishing access and rotate it before expiry.
- `HOMEBREW_TAP_TOKEN` needs Contents read/write access only to `eser/homebrew-tap` and permission to
  push to its main branch. The release job uses GitHub's built-in token for `eser/aya.is`.

## Release

1. Update the CLI package version and merge the tested changes.
2. On the intended commit, create and push the matching tag. For the initial release, use
   `git tag aya-cli-v0.1.0` and `git push origin aya-cli-v0.1.0`.
3. Follow the AYA CLI workflow. It tests the package and five native builds, creates a GitHub release
   with SHA-256 checksums, publishes the tested tarball with provenance and updates `Formula/aya.rb`.
4. Check `pnpm view @eserstack/aya version` and `brew test eser/tap/aya` against the new version.

If one publishing job fails, fix its credentials and rerun only the failed job. Never move a tag,
overwrite release assets or reuse a published version. For code corrections, cut a new version.
