# OpenClaw VS Code Agent

OpenClaw VS Code Agent is a local coding assistant extension that connects VS Code to the OpenClaw CLI on your machine.

It is designed for workspace-oriented tasks such as chatting about code, creating files and folders, and running terminal commands from inside VS Code.

## Features

- Chat panel for interacting with the local OpenClaw agent.
- Prompt history persisted in VS Code storage.
- Workspace actions for creating files and folders.
- Terminal command launcher for quick execution.
- Simple natural-language direct actions for common workspace tasks.

## Requirements

- VS Code 1.90 or newer.
- Node.js 20 or newer.
- The `openclaw` CLI available on your PATH, or configured through `openclawAgent.cliPath`.

## Configuration

Open the VS Code settings and search for `OpenClaw VS Code Agent`.

- `openclawAgent.cliPath`: path to the OpenClaw CLI executable.
- `openclawAgent.workspaceRoot`: optional workspace root override.
- `openclawAgent.sessionId`: optional OpenClaw session id.
- `openclawAgent.thinking`: default reasoning level for agent turns.
- `openclawAgent.autoDirectActions`: automatically handle simple create-file, create-folder, and run-terminal prompts.

## Commands

- `OpenClaw: Open Chat`
- `OpenClaw: Send Prompt`
- `OpenClaw: Create File`
- `OpenClaw: Create Folder`
- `OpenClaw: Run Terminal Command`

## Install from VSIX

1. Build the extension package.
2. Install the generated `.vsix` file in VS Code.

Example:

```bash
npm install
npm run build
npm run package
```

## Development

```bash
npm install
npm run build
```

Open the folder in VS Code and press `F5` to launch the extension host.

## Release workflow

This repository is prepared for GitHub release automation with release-please. When connected to GitHub, commits on the default branch can trigger version updates and changelog generation.

## Update model

Installed users receive updates from the Visual Studio Marketplace after a new extension version is published. GitHub is the source of truth for version control and release automation, but Marketplace publishing is what powers automatic update delivery inside VS Code.

## Publish requirements

To publish to the Marketplace, replace the placeholder `publisher` field in `package.json` with your actual Visual Studio Marketplace publisher id and configure the required secret token in GitHub Actions.
