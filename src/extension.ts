import * as vscode from 'vscode';
import { runOpenClawAgent } from './openclawRunner';
import * as path from 'node:path';

interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  text: string;
}

let panel: vscode.WebviewPanel | undefined;
let history: ChatMessage[] = [];

export function activate(context: vscode.ExtensionContext) {
  void restoreHistory(context);
  context.subscriptions.push(
    vscode.commands.registerCommand('openclawAgent.openChat', () => {
      openChatPanel(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('openclawAgent.sendPrompt', async () => {
      const prompt = await vscode.window.showInputBox({
        prompt: 'Send a prompt to OpenClaw',
        ignoreFocusOut: true,
      });

      if (!prompt) {
        return;
      }

      await sendPrompt(prompt, context);
      refreshPanel(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('openclawAgent.createFile', async () => {
      const targetPath = await promptForTargetPath('Create file at path');
      if (!targetPath) {
        return;
      }

      const content = await vscode.window.showInputBox({
        prompt: 'Initial file content',
        ignoreFocusOut: true,
        value: '',
      });

      await createFile(targetPath, content ?? '');
      refreshPanel(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('openclawAgent.createFolder', async () => {
      const targetPath = await promptForTargetPath('Create folder at path');
      if (!targetPath) {
        return;
      }

      await vscode.workspace.fs.createDirectory(vscode.Uri.file(targetPath));
      vscode.window.showInformationMessage(`Created folder: ${targetPath}`);
      refreshPanel(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('openclawAgent.runTerminal', async () => {
      const command = await vscode.window.showInputBox({
        prompt: 'Terminal command to run',
        ignoreFocusOut: true,
      });

      if (!command) {
        return;
      }

      runInTerminal(command);
    })
  );
}

async function restoreHistory(context: vscode.ExtensionContext) {
  const stored = context.globalState.get<ChatMessage[]>('openclawAgent.history');
  if (Array.isArray(stored)) {
    history = stored.filter((item) => item && typeof item.role === 'string' && typeof item.text === 'string');
  }
}

function openChatPanel(context: vscode.ExtensionContext) {
  if (panel) {
    panel.reveal(vscode.ViewColumn.Beside);
    return;
  }

  panel = vscode.window.createWebviewPanel('openclawAgentChat', 'OpenClaw Agent', vscode.ViewColumn.Beside, {
    enableScripts: true,
    retainContextWhenHidden: true,
  });

  panel.webview.html = getWebviewHtml(panel.webview, context, history);

  panel.webview.onDidReceiveMessage(async (message) => {
    if (message?.type === 'send') {
      const prompt = typeof message.text === 'string' ? message.text.trim() : '';
      if (!prompt) {
        return;
      }

      await sendPrompt(prompt, context);
      if (panel) {
        panel.webview.html = getWebviewHtml(panel.webview, context, history);
      }
      return;
    }

    if (message?.type === 'clear') {
      history = [];
      if (panel) {
        panel.webview.html = getWebviewHtml(panel.webview, context, history);
      }
      void context.globalState.update('openclawAgent.history', history);
      return;
    }

    if (message?.type === 'createFile') {
      const targetPath = await promptForTargetPath('Create file at path');
      if (!targetPath) {
        return;
      }

      const content = await vscode.window.showInputBox({
        prompt: 'Initial file content',
        ignoreFocusOut: true,
        value: '',
      });

      await createFile(targetPath, content ?? '');
      refreshPanel(context);
      return;
    }

    if (message?.type === 'createFolder') {
      const targetPath = await promptForTargetPath('Create folder at path');
      if (!targetPath) {
        return;
      }

      await vscode.workspace.fs.createDirectory(vscode.Uri.file(targetPath));
      vscode.window.showInformationMessage(`Created folder: ${targetPath}`);
      refreshPanel(context);
      return;
    }

    if (message?.type === 'runTerminal') {
      const command = await vscode.window.showInputBox({
        prompt: 'Terminal command to run',
        ignoreFocusOut: true,
      });

      if (!command) {
        return;
      }

      runInTerminal(command);
    }
  });

  panel.onDidDispose(() => {
    panel = undefined;
  });
}

async function sendPrompt(prompt: string, context: vscode.ExtensionContext) {
  history.push({ role: 'user', text: prompt });

  const config = vscode.workspace.getConfiguration('openclawAgent');
  const cliPath = config.get<string>('cliPath', 'openclaw');
  const workspaceRoot = config.get<string>('workspaceRoot', '');
  const sessionId = config.get<string>('sessionId', '');
  const thinking = config.get<string>('thinking', 'low');
  const autoDirectActions = config.get<boolean>('autoDirectActions', true);

  if (autoDirectActions) {
    const directAction = await tryHandleDirectWorkspaceAction(prompt);
    if (directAction) {
      history.push({ role: 'assistant', text: directAction });
      await context.globalState.update('openclawAgent.history', history);
      refreshPanel(context);
      return;
    }
  }

  try {
    const result = await runOpenClawAgent(prompt, {
      cliPath,
      workspaceRoot,
      sessionId,
      thinking,
    });

    history.push({ role: 'assistant', text: result.reply || result.raw || '(no response)' });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    history.push({ role: 'assistant', text: `OpenClaw error: ${message}` });
    vscode.window.showErrorMessage(`OpenClaw failed: ${message}`);
  }

  await context.globalState.update('openclawAgent.history', history);
  refreshPanel(context);
}

async function tryHandleDirectWorkspaceAction(prompt: string): Promise<string | undefined> {
  const trimmed = prompt.trim();
  if (!trimmed) {
    return undefined;
  }

  const lower = trimmed.toLowerCase();

  if (containsAny(lower, ['create file', 'make file', 'new file', 'buat file', 'generate file', 'add file'])) {
    const targetPath = extractTargetPath(trimmed, ['file', 'file named', 'file called', 'file at', 'file path']);
    if (!targetPath) {
      return undefined;
    }

    const content = extractContent(trimmed);
    await createFile(targetPath, content ?? '');
    return `Created file: ${targetPath}`;
  }

  if (containsAny(lower, ['create folder', 'make folder', 'new folder', 'buat folder', 'create directory', 'make directory'])) {
    const targetPath = extractTargetPath(trimmed, ['folder', 'directory', 'dir']);
    if (!targetPath) {
      return undefined;
    }

    await vscode.workspace.fs.createDirectory(vscode.Uri.file(resolveWorkspacePath(targetPath)));
    return `Created folder: ${resolveWorkspacePath(targetPath)}`;
  }

  if (containsAny(lower, ['run terminal', 'execute terminal', 'jalankan', 'run command', 'execute command', 'run shell', 'run powershell', 'run cmd'])) {
    const command = extractTerminalCommand(trimmed);
    if (!command) {
      return undefined;
    }

    runInTerminal(command);
    return `Sent command to terminal: ${command}`;
  }

  if (containsAny(lower, ['open file', 'open the file', 'buka file'])) {
    const targetPath = extractTargetPath(trimmed, ['file', 'path', 'file named', 'file called']);
    if (!targetPath) {
      return undefined;
    }

    const uri = vscode.Uri.file(resolveWorkspacePath(targetPath));
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document, { preview: false });
    return `Opened file: ${uri.fsPath}`;
  }

  return undefined;
}

function containsAny(value: string, needles: string[]): boolean {
  return needles.some((needle) => value.includes(needle));
}

function extractTargetPath(prompt: string, keywords: string[]): string | undefined {
  for (const keyword of keywords) {
    const escapedKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`${escapedKeyword}\\s+([^.,;:\n]+)`, 'i');
    const match = prompt.match(regex);
    if (match?.[1]) {
      const candidate = cleanPromptPath(match[1]);
      if (candidate) {
        return resolveWorkspacePath(candidate);
      }
    }
  }

  const fallbackMatch = prompt.match(/(?:[A-Za-z]:)?[^\s"'<>|]+(?:[\\/][^\s"'<>|]+)+/);
  if (fallbackMatch?.[0]) {
    return resolveWorkspacePath(cleanPromptPath(fallbackMatch[0]));
  }

  return undefined;
}

function extractContent(prompt: string): string | undefined {
  const contentMatch = prompt.match(/(?:with content|content|isi|containing|text)[:\s]+(.+)$/i);
  if (!contentMatch?.[1]) {
    return undefined;
  }

  return contentMatch[1].trim();
}

function extractTerminalCommand(prompt: string): string | undefined {
  const commandMatch = prompt.match(/(?:run|execute|jalankan)(?:\s+(?:terminal|command|perintah))?[:\s]+(.+)$/i);
  if (commandMatch?.[1]) {
    return commandMatch[1].trim();
  }

  const lower = prompt.toLowerCase();
  const shellIndex = lower.search(/\b(npm|node|python|pip|git|code|openclaw|powershell|cmd)\b/);
  if (shellIndex >= 0) {
    return prompt.slice(shellIndex).trim();
  }

  return undefined;
}

function cleanPromptPath(value: string): string {
  return value.trim().replace(/^['"`]/, '').replace(/['"`.,;:]$/, '').trim();
}

function refreshPanel(context: vscode.ExtensionContext) {
  if (panel) {
    panel.webview.html = getWebviewHtml(panel.webview, context, history);
  }
}

async function promptForTargetPath(title: string): Promise<string | undefined> {
  const value = await vscode.window.showInputBox({
    prompt: title,
    ignoreFocusOut: true,
    value: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '',
  });

  if (!value) {
    return undefined;
  }

  return resolveWorkspacePath(value);
}

function resolveWorkspacePath(inputPath: string): string {
  const trimmed = inputPath.trim();
  if (path.isAbsolute(trimmed)) {
    return path.normalize(trimmed);
  }

  const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  return path.normalize(root ? path.join(root, trimmed) : path.resolve(trimmed));
}

async function createFile(targetPath: string, content: string) {
  const uri = vscode.Uri.file(targetPath);
  await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(targetPath)));
  const encoder = new TextEncoder();
  await vscode.workspace.fs.writeFile(uri, encoder.encode(content));
  const document = await vscode.workspace.openTextDocument(uri);
  await vscode.window.showTextDocument(document, { preview: false });
  vscode.window.showInformationMessage(`Created file: ${targetPath}`);
}

function runInTerminal(command: string) {
  const terminal = vscode.window.createTerminal({
    name: 'OpenClaw Agent',
    cwd: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
  });

  terminal.sendText(command);
  terminal.show();
}

function getWebviewHtml(webview: vscode.Webview, context: vscode.ExtensionContext, items: ChatMessage[]): string {
  const nonce = String(Date.now());
  const safeHistory = items
    .map((item) => {
      return `<div class="msg ${item.role}"><div class="role">${escapeHtml(item.role)}</div><pre>${escapeHtml(item.text)}</pre></div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>OpenClaw Agent</title>
  <style>
    body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); margin: 0; padding: 16px; }
    .wrap { display: flex; flex-direction: column; gap: 12px; height: calc(100vh - 32px); }
    .toolbar { display: flex; gap: 8px; }
    .history { flex: 1; overflow: auto; border: 1px solid var(--vscode-panel-border); border-radius: 8px; padding: 12px; background: var(--vscode-sideBar-background); }
    .msg { margin-bottom: 12px; padding: 10px; border-radius: 8px; border: 1px solid transparent; }
    .msg.user { background: rgba(0, 122, 204, 0.12); border-color: rgba(0, 122, 204, 0.25); }
    .msg.assistant { background: rgba(0, 0, 0, 0.08); border-color: rgba(127, 127, 127, 0.25); }
    .role { font-size: 11px; text-transform: uppercase; opacity: 0.8; margin-bottom: 4px; }
    pre { white-space: pre-wrap; word-break: break-word; margin: 0; font-family: var(--vscode-editor-font-family); }
    textarea { width: 100%; min-height: 110px; resize: vertical; box-sizing: border-box; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border); border-radius: 8px; padding: 10px; }
    button { color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: none; border-radius: 8px; padding: 10px 14px; cursor: pointer; }
    button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
    .hint { opacity: 0.75; font-size: 12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="toolbar">
      <button id="send">Send</button>
      <button id="clear" class="secondary">Clear</button>
      <button id="createFile" class="secondary">Create File</button>
      <button id="createFolder" class="secondary">Create Folder</button>
      <button id="runTerminal" class="secondary">Run Terminal</button>
    </div>
    <div class="history" id="history">${safeHistory || '<div class="hint">Start chatting with your local OpenClaw agent.</div>'}</div>
    <textarea id="prompt" placeholder="Explain the app idea, ask for code changes, or request terminal work..."></textarea>
    <div class="hint">This panel forwards prompts to the local OpenClaw CLI and stores the conversation in VS Code state.</div>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const prompt = document.getElementById('prompt');
    const history = document.getElementById('history');

    document.getElementById('send').addEventListener('click', () => {
      const text = prompt.value.trim();
      if (!text) return;
      vscode.postMessage({ type: 'send', text });
      prompt.value = '';
    });

    document.getElementById('clear').addEventListener('click', () => {
      vscode.postMessage({ type: 'clear' });
    });

    document.getElementById('createFile').addEventListener('click', () => {
      vscode.postMessage({ type: 'createFile' });
    });

    document.getElementById('createFolder').addEventListener('click', () => {
      vscode.postMessage({ type: 'createFolder' });
    });

    document.getElementById('runTerminal').addEventListener('click', () => {
      vscode.postMessage({ type: 'runTerminal' });
    });

    prompt.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        document.getElementById('send').click();
      }
    });
  </script>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function deactivate() {
  panel?.dispose();
  panel = undefined;
}
