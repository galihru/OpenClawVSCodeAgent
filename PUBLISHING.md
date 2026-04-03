# Publishing

## What this repository supports

- GitHub-hosted source control.
- Release automation with `release-please`.
- Marketplace packaging with `vsce`.
- Automatic update delivery through the Visual Studio Marketplace after publication.

## Required values

- A real Visual Studio Marketplace publisher id.
- A Visual Studio Marketplace access token stored as a GitHub secret.
- A GitHub repository named `OpenClawVSCodeAgent` or an equivalent repository configured in `package.json`.

## Recommended flow

1. Merge changes to the default branch.
2. Release Please creates or updates the release PR.
3. When the release is merged and tagged, GitHub Actions packages the extension.
4. GitHub Actions publishes the new version to the Marketplace.
5. Users receive the update through VS Code's extension update channel.

## Important note

GitHub alone does not push an extension into users' VS Code installation. The Marketplace publish step is what enables automatic in-editor updates.
