# AYA CLI

Use `aya` to manage your AYA profile, files and custom website.

## Install

Choose one installation method.

- With Node.js 24 or newer, run `npm install -g @eserstack/aya`.
- On macOS or Linux, run `brew install eser/tap/aya`. Update with `brew upgrade eser/tap/aya`.
- For a standalone executable, open [GitHub Releases](https://github.com/eser/aya.is/releases) and select an
  `aya-cli-v` release. Download the archive for your system and verify it against `SHA256SUMS` before extracting.
  Use `shasum -a 256 filename` on macOS, `sha256sum filename` on Linux or `Get-FileHash filename` in PowerShell.
  Place `aya` or `aya.exe` in a directory on your PATH. No separate Node installation is required.

| System  | Architecture  | Archive                 |
| ------- | ------------- | ----------------------- |
| macOS   | Apple Silicon | aya-darwin-arm64.tar.gz |
| macOS   | Intel         | aya-darwin-x64.tar.gz   |
| Linux   | ARM64         | aya-linux-arm64.tar.gz  |
| Linux   | x64           | aya-linux-x64.tar.gz    |
| Windows | x64           | aya-win32-x64.tar.gz    |

## Build a personal site with an agent

> Install `@eserstack/aya@latest` and use its `aya-site` skill to build my personal website.

Read the skill with `aya skill aya-site` before login. It is also bundled in the npm package at
`dist/skills/aya-site/SKILL.md`. Installation leaves global agent settings alone.
The agent should show a draft and wait for approval before publishing.

## Get started

```sh
aya --version
aya login
aya status
aya site help
aya mcp list
```

Confirm only a login you initiated. The browser and terminal codes must match. Approval grants the CLI your full
account permissions. Use `aya login --no-open` on a machine without a browser. Credentials are stored in
`~/.config/aya` by default. Keep this directory private. Run `aya logout` to revoke the session.

To update a website, replace `PROFILE` with your profile slug and point the CLI at your exported site directory.

```sh
aya site sync PROFILE ./dist --dry-run
aya site sync PROFILE ./dist
aya site preview PROFILE
```

Sync changes the draft. Publishing is a separate action. Run `aya --help` for commands and examples.

See the [release guide](https://github.com/eser/aya.is/blob/main/apps/cli/releasing.md) for local builds and CI.

## Local site projects

Run `aya site init seyma seyma-site` after login. The directory must be new. Run `aya site init` without arguments to use the personal profile shown by `aya status`. If no personal profile can be identified, the CLI asks for a slug in interactive terminals.
The CLI copies the profile’s existing `_site/` draft into `src/`, or generates a starter if empty.
It creates `aya.json` with the profile, revision and domain, plus agent instructions and
`.agents/skills/aya-site/SKILL.md`. Use `aya agent instructions` to read the bundled skill offline.

```sh
cd seyma-site
aya site dev
# Refresh after editing src/. Stop the local server with Ctrl+C.
aya site sync --dry-run
aya site sync
aya site preview
```

If the revision changed, initialize a separate directory and reconcile edits before syncing.
After explicit approval, check the exact verified domain in `aya.json` and run `aya site publish`.
Publication requires matching local files and a matching draft revision.

## Custom domains

In the profile file settings or via CLI, start a claim and inspect the required records.

```sh
aya domain add seyma blog.example.org
aya domain list seyma
# Configure DNS at your provider, then check propagation.
aya domain verify seyma blog.example.org
```

Set the returned TXT name and value and point the requested hostname at the indicated CNAME target
or configured A/AAAA addresses. Claims expire after seven days. Verification connects that exact hostname.
Publish the custom template separately. MCP exposes the same operations as `domain_add`, `domain_list`
and `domain_verify`.
