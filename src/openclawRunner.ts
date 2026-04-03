import * as cp from 'node:child_process';
import * as vscode from 'vscode';

export interface OpenClawResult {
  reply: string;
  raw: string;
}

export function runOpenClawAgent(prompt: string, context: {
  cliPath: string;
  workspaceRoot?: string;
  sessionId?: string;
  thinking?: string;
}): Promise<OpenClawResult> {
  return new Promise((resolve, reject) => {
    const agentPrompt = buildAgentPrompt(prompt, context.workspaceRoot);
    const args = ['agent', '--message', agentPrompt, '--json'];

    if (context.workspaceRoot && context.workspaceRoot.trim().length > 0) {
      args.push('--to', context.workspaceRoot.trim());
    }

    if (context.sessionId && context.sessionId.trim().length > 0) {
      args.push('--session-id', context.sessionId.trim());
    }

    if (context.thinking && context.thinking.trim().length > 0) {
      args.push('--thinking', context.thinking.trim());
    }

    const child = cp.spawn(context.cliPath, args, {
      shell: false,
      cwd: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });

    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });

    child.on('error', (error) => {
      reject(error);
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr || `openclaw exited with code ${code}`));
        return;
      }

      const reply = parseOpenClawReply(stdout);
      resolve({ reply, raw: stdout });
    });
  });
}

function buildAgentPrompt(prompt: string, workspaceRoot?: string): string {
  const rootNote = workspaceRoot && workspaceRoot.trim().length > 0
    ? `Workspace root: ${workspaceRoot.trim()}`
    : 'Workspace root: current VS Code workspace';

  return [
    'You are a VS Code coding agent inside an extension.',
    'Be precise, inspect the workspace before editing, and keep changes minimal.',
    'You can create files, edit files, create folders, and run terminal commands when appropriate.',
    'When making changes, prefer concrete file paths and actionable steps.',
    rootNote,
    '',
    `User request: ${prompt}`,
  ].join('\n');
}

function parseOpenClawReply(output: string): string {
  const trimmed = output.trim();
  if (!trimmed) {
    return '';
  }

  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const candidates = [parsed.reply, parsed.message, parsed.output, parsed.text, parsed.content];

    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        return candidate.trim();
      }
    }

    return JSON.stringify(parsed, null, 2);
  } catch {
    return trimmed;
  }
}
