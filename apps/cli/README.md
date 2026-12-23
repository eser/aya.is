# AYA CLI

Use `aya` to manage your AYA profile, files and custom website.

## Install

After the first CLI release, choose one installation method.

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
