const vscode = require("vscode");
const path = require("path");
const fs = require("fs");

// ─── Constants ───────────────────────────────────────────────────────────────

const EXTENSION_NAME = "VS Code Python to Agent";
const HOOK_SCRIPT_NAME = "prepend-python-env.py";
const BIN_PATH_FILE = "python-bin-path.txt";
const SCRIPT_MARKER = "prepend-python-env.py"; // used to identify our hook entry

// ─── Activation ──────────────────────────────────────────────────────────────

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
  const channel = vscode.window.createOutputChannel(EXTENSION_NAME, {
    log: true,
  });
  channel.info(`${EXTENSION_NAME} activated`);

  // Register the manual sync command
  context.subscriptions.push(
    vscode.commands.registerCommand("vscodePythonToAgent.syncNow", () =>
      syncNow(channel)
    )
  );

  // Try to set up automatic sync via the Python extension APIs
  setupAutoSync(context, channel);

  // Initial sync on activation (with a small delay to let Python ext finish loading)
  setTimeout(() => syncNow(channel), 2000);
}

// ─── Auto-sync setup ─────────────────────────────────────────────────────────

function setupAutoSync(context, channel) {
  // Strategy 1: Use ms-python.vscode-python-envs (the Python Environments extension)
  //   It fires onDidChangeEnvironment when the user switches environments.
  const pythonEnvsExt = vscode.extensions.getExtension(
    "ms-python.vscode-python-envs"
  );
  if (pythonEnvsExt) {
    setupPythonEnvsListener(pythonEnvsExt, context, channel);
  }

  // Strategy 2: Use ms-python.python (the main Python extension)
  //   It exposes environments.onDidChangeActiveEnvironmentPath
  const pythonExt = vscode.extensions.getExtension("ms-python.python");
  if (pythonExt) {
    setupPythonExtensionListener(pythonExt, context, channel);
  }

  if (!pythonExt && !pythonEnvsExt) {
    channel.warn(
      "Neither ms-python.python nor ms-python.vscode-python-envs found."
    );
  }

  // Also re-sync when the active editor changes (user might switch workspace)
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(() => {
      debounceSync(channel);
    })
  );
}

function setupPythonEnvsListener(extension, context, channel) {
  const disposable = { dispose: () => {} };

  extension.activate().then((api) => {
    if (api && typeof api.onDidChangeEnvironment === "function") {
      const listener = api.onDidChangeEnvironment(() => {
        channel.info("Python environment change detected (python-envs)");
        debounceSync(channel);
      });
      disposable.dispose = () => listener?.dispose?.();
      channel.info("Listening to ms-python.vscode-python-envs changes ✓");
    } else {
      channel.warn(
        "python-envs API does not expose onDidChangeEnvironment. Available keys: " +
          (api ? Object.keys(api).join(", ") : "none")
      );
    }
  });

  context.subscriptions.push(disposable);
}

function setupPythonExtensionListener(extension, context, channel) {
  const disposable = { dispose: () => {} };

  extension.activate().then((api) => {
    if (
      api?.environments &&
      typeof api.environments.onDidChangeActiveEnvironmentPath === "function"
    ) {
      const listener =
        api.environments.onDidChangeActiveEnvironmentPath((e) => {
          channel.info(
            `Python environment change detected (python): ${e?.path || "unknown"}`
          );
          debounceSync(channel);
        });
      disposable.dispose = () => listener?.dispose?.();
      channel.info(
        "Listening to ms-python.python environments.onDidChangeActiveEnvironmentPath ✓"
      );
    } else {
      channel.warn(
        "Python extension API does not expose environments.onDidChangeActiveEnvironmentPath"
      );
    }
  });

  context.subscriptions.push(disposable);
}

// ─── Debounce ────────────────────────────────────────────────────────────────

/** @type {ReturnType<typeof setTimeout> | null} */
let debounceTimer = null;
const DEBOUNCE_MS = 2000;

function debounceSync(channel) {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => syncNow(channel), DEBOUNCE_MS);
}

// ─── Core sync logic ─────────────────────────────────────────────────────────

/**
 * Read the active Python interpreter path from VS Code Python extensions
 * and write configuration for all supported AI coding agents.
 */
async function syncNow(channel) {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) {
    channel.warn("No workspace folder open — skipping sync");
    return;
  }

  const workspaceRoot = workspaceFolder.uri.fsPath;
  channel.info(`Workspace: ${workspaceRoot}`);

  // ── Resolve the Python interpreter path ──────────────────────────────────
  let pythonPath = null;

  // Try python-envs extension first (more direct)
  pythonPath = await getPythonPathFromEnvsExt(channel);
  // Fallback to Python extension
  if (!pythonPath) {
    pythonPath = await getPythonPathFromPythonExt(workspaceFolder.uri, channel);
  }
  // Last resort: check VS Code settings
  if (!pythonPath) {
    pythonPath = getPythonPathFromVscodeSettings(workspaceFolder.uri);
  }

  if (!pythonPath) {
    channel.warn("Could not determine active Python interpreter path.");
    return;
  }

  channel.info(`Python path from API: ${pythonPath}`);

  // ── Normalize: the API may return an env prefix or an executable path ───
  let pythonBinDir;
  try {
    const stat = fs.statSync(pythonPath, { throwIfNoEntry: false });
    if (stat && stat.isDirectory()) {
      // e.g. /home/.../miniconda3/envs/water — append /bin
      const candidate = path.join(pythonPath, "bin");
      pythonBinDir = fs.existsSync(candidate) ? candidate : pythonPath;
    } else {
      // e.g. /home/.../miniconda3/envs/water/bin/python — take dirname
      pythonBinDir = path.dirname(pythonPath);
    }
  } catch {
    // Path not accessible; best-effort guess
    const candidate = path.join(pythonPath, "bin");
    pythonBinDir = fs.existsSync(candidate)
      ? candidate
      : path.dirname(pythonPath);
  }

  channel.info(`Python bin directory: ${pythonBinDir}`);

  const envDisplayName = getEnvDisplayName(pythonBinDir);

  // ── Sync to Claude Code ─────────────────────────────────────────────────
  syncClaudeCode(workspaceRoot, pythonBinDir, channel);

  // ── Sync to Codex ───────────────────────────────────────────────────────
  syncCodex(workspaceRoot, pythonBinDir, channel);

  // ── Done ────────────────────────────────────────────────────────────────
  vscode.window.showInformationMessage(`🐍 Agent synced to ${envDisplayName}`);
  channel.info(`Sync complete: ${envDisplayName} → ${pythonBinDir}`);
}

/**
 * Derive a human-readable environment name from the bin directory path.
 */
function getEnvDisplayName(pythonBinDir) {
  const parts = pythonBinDir.split(path.sep);
  // Detect conda: .../envs/<name>/bin or .../envs/<name>
  const envsIdx = parts.lastIndexOf("envs");
  if (envsIdx >= 0 && envsIdx < parts.length - 1) {
    return `conda env "${parts[envsIdx + 1]}"`;
  }
  // Detect venv: .../.venv/bin or .../venv/bin
  const venvIdx = parts.findIndex((p) => p === ".venv" || p === "venv");
  if (venvIdx >= 0) {
    return `venv "${parts[venvIdx]}"`;
  }
  return path.basename(pythonBinDir);
}

// ── Python path resolvers ────────────────────────────────────────────────────

async function getPythonPathFromEnvsExt(channel) {
  try {
    const ext = vscode.extensions.getExtension(
      "ms-python.vscode-python-envs"
    );
    if (!ext) return null;

    const api = ext.isActive ? ext.exports : await ext.activate();
    if (!api) return null;

    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (workspaceFolder && typeof api.getEnvironment === "function") {
      const env = await api.getEnvironment(workspaceFolder.uri);
      if (env) {
        return (
          env.executablePath ||
          env.executable?.path ||
          env.path ||
          env.environment?.executable ||
          (env.environmentPath
            ? env.environmentPath.fsPath || env.environmentPath.path
            : null) ||
          null
        );
      }
    }

    if (typeof api.getActiveEnvironmentPath === "function") {
      const envPath = api.getActiveEnvironmentPath(workspaceFolder?.uri);
      if (envPath) {
        return typeof envPath === "string"
          ? envPath
          : envPath.path || envPath.fsPath || null;
      }
    }

    return null;
  } catch (e) {
    channel.warn(`getPythonPathFromEnvsExt failed: ${e.message}`);
    return null;
  }
}

async function getPythonPathFromPythonExt(uri, channel) {
  try {
    const ext = vscode.extensions.getExtension("ms-python.python");
    if (!ext) return null;

    const api = ext.isActive ? ext.exports : await ext.activate();
    if (!api?.environments) return null;

    if (typeof api.environments.getActiveEnvironmentPath === "function") {
      const result = api.environments.getActiveEnvironmentPath(uri);
      if (result) {
        return typeof result === "string" ? result : result.path || null;
      }
    }

    return null;
  } catch (e) {
    channel.warn(`getPythonPathFromPythonExt failed: ${e.message}`);
    return null;
  }
}

function getPythonPathFromVscodeSettings(uri) {
  const config = vscode.workspace.getConfiguration("python", uri);
  return (
    config.get("defaultInterpreterPath") || config.get("pythonPath") || null
  );
}

// ─── Agent: Claude Code ──────────────────────────────────────────────────────

function syncClaudeCode(workspaceRoot, pythonBinDir, channel) {
  const claudeDir = path.join(workspaceRoot, ".claude");
  ensureDir(claudeDir, channel);

  // Write shared data file
  writeFile(path.join(claudeDir, BIN_PATH_FILE), pythonBinDir, channel);

  // Write the PreToolUse hook script
  writeFile(
    path.join(claudeDir, HOOK_SCRIPT_NAME),
    getHookScriptContent("Claude Code"),
    channel,
    0o755
  );

  // Update .claude/settings.json
  const settingsPath = path.join(claudeDir, "settings.json");
  let settings = readJson(settingsPath, channel);

  const ourHookEntry = {
    matcher: "Bash",
    hooks: [
      {
        type: "command",
        command: `python3 "$CLAUDE_PROJECT_DIR/.claude/${HOOK_SCRIPT_NAME}"`,
      },
    ],
  };

  settings.hooks = settings.hooks || {};
  const preToolUse = (settings.hooks.PreToolUse || []).filter(
    (entry) =>
      !(
        entry?.hooks?.[0]?.command &&
        entry.hooks[0].command.includes(SCRIPT_MARKER)
      )
  );
  preToolUse.push(ourHookEntry);
  settings.hooks.PreToolUse = preToolUse;

  writeFile(settingsPath, JSON.stringify(settings, null, 2), channel);
  channel.info("Claude Code config updated ✓");
}

// ─── Agent: Codex ────────────────────────────────────────────────────────────

function syncCodex(workspaceRoot, pythonBinDir, channel) {
  const codexDir = path.join(workspaceRoot, ".codex");
  ensureDir(codexDir, channel);

  // Write shared data file
  writeFile(path.join(codexDir, BIN_PATH_FILE), pythonBinDir, channel);

  // Write the PreToolUse hook script (same script, different install path)
  writeFile(
    path.join(codexDir, HOOK_SCRIPT_NAME),
    getHookScriptContent("Codex"),
    channel,
    0o755
  );

  // Write .codex/hooks.json — Codex uses the same hook format as Claude Code
  const hooksJsonPath = path.join(codexDir, "hooks.json");
  let hooksConfig = readJson(hooksJsonPath, channel);

  const ourHookEntry = {
    matcher: "Bash",
    hooks: [
      {
        type: "command",
        command: `python3 "${path.join(codexDir, HOOK_SCRIPT_NAME)}"`,
      },
    ],
  };

  // Ensure proper structure
  if (!hooksConfig || typeof hooksConfig !== "object") {
    hooksConfig = {};
  }
  hooksConfig.hooks = hooksConfig.hooks || {};
  const preToolUse = (hooksConfig.hooks.PreToolUse || []).filter(
    (entry) =>
      !(
        entry?.hooks?.[0]?.command &&
        entry.hooks[0].command.includes(SCRIPT_MARKER)
      )
  );
  preToolUse.push(ourHookEntry);
  hooksConfig.hooks.PreToolUse = preToolUse;

  writeFile(hooksJsonPath, JSON.stringify(hooksConfig, null, 2), channel);
  channel.info("Codex hooks.json updated ✓");

  // Write .codex/config.toml — set shell environment policy to inherit
  const tomlPath = path.join(codexDir, "config.toml");
  const tomlContent = generateCodexToml(tomlPath, channel);
  writeFile(tomlPath, tomlContent, channel);
  channel.info("Codex config.toml updated ✓");
}

/**
 * Generate or update .codex/config.toml with our environment settings.
 * Uses simple string manipulation to preserve existing user settings.
 */
function generateCodexToml(tomlPath, channel) {
  let existing = "";
  if (fs.existsSync(tomlPath)) {
    try {
      existing = fs.readFileSync(tomlPath, "utf8");
    } catch (e) {
      channel.warn(`Could not read existing config.toml: ${e.message}`);
    }
  }

  const marker = "# Managed by VS Code Python to Agent extension";
  const ourSection = `
${marker}
[shell_environment_policy]
# Inherit all environment variables from the parent process,
# so Codex picks up the Python environment selected in VS Code.
inherit = "all"
`;

  // Remove ALL existing managed sections — both properly marked ones and
  // unmarked duplicates left behind by the old buggy logic.
  // We do this line-by-line: when we see our marker or [shell_environment_policy],
  // we enter skip mode until the next non-managed TOML section header (or EOF).
  const lines = existing.split("\n");
  const kept = [];
  let inManagedSection = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();

    // Start of a managed section (either the marker comment or the section header itself)
    if (trimmed === marker || trimmed === "[shell_environment_policy]") {
      inManagedSection = true;
      continue;
    }

    if (inManagedSection) {
      // A new TOML section header that is NOT the one we manage ends our skip
      if (trimmed.startsWith("[") && trimmed !== "[shell_environment_policy]") {
        inManagedSection = false;
        kept.push(lines[i]);
      }
      // Otherwise skip this line (it belongs to the managed section)
      continue;
    }

    // Not in a managed section — keep the line
    kept.push(lines[i]);
  }

  // Rebuild: user content + our single managed section
  const cleaned = kept.join("\n").trim();
  if (cleaned) {
    return cleaned + "\n" + ourSection.trim() + "\n";
  }
  return ourSection.trim() + "\n";
}

// ─── Utilities ───────────────────────────────────────────────────────────────

function ensureDir(dirPath, channel) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    channel.info(`Created ${dirPath}`);
  }
}

function writeFile(filePath, content, channel, mode) {
  const options = mode ? { mode } : undefined;
  fs.writeFileSync(filePath, content, options || "utf8");
  channel.info(`Wrote ${path.basename(filePath)}`);
}

function readJson(filePath, channel) {
  if (fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, "utf8");
      if (raw.trim()) {
        return JSON.parse(raw);
      }
    } catch (e) {
      channel.warn(`Could not parse ${path.basename(filePath)}: ${e.message}`);
    }
  }
  return {};
}

// ─── Hook script (embedded — written to agent directories at sync time) ──────

/**
 * @param {"Claude Code"|"Codex"} agentName
 */
function getHookScriptContent(agentName) {
  return `#!/usr/bin/env python3
"""${agentName} PreToolUse hook — prepends the VS Code-selected Python env bin
directory to PATH before every Bash command.

DO NOT EDIT THIS FILE DIRECTLY — it is regenerated by the
"VS Code Python to Agent" VS Code extension whenever you switch environments.
"""
import json
import os
import sys


def main() -> None:
    # ── Find the python-bin-path.txt file ───────────────────────────────
    project_dir = os.environ.get("CLAUDE_PROJECT_DIR") or os.environ.get("CODEX_PROJECT_DIR") or os.getcwd()
    bin_path_file = os.path.join(project_dir, ".claude", "python-bin-path.txt")
    if not os.path.isfile(bin_path_file):
        # Fallback: look in .codex/
        bin_path_file = os.path.join(project_dir, ".codex", "python-bin-path.txt")
    if not os.path.isfile(bin_path_file):
        print(json.dumps({"continue": True}))
        return

    with open(bin_path_file) as fh:
        python_bin = fh.read().strip()

    if not python_bin or not os.path.isdir(python_bin):
        print(json.dumps({"continue": True}))
        return

    # ── Parse hook input from stdin ────────────────────────────────────
    try:
        data = json.load(sys.stdin)
    except (json.JSONDecodeError, OSError):
        print(json.dumps({"continue": True}))
        return

    # ── Prepend PATH modification ──────────────────────────────────────
    cmd = data.get("tool_input", {}).get("command", "")
    if cmd:
        data["tool_input"]["command"] = (
            f'PATH="{python_bin}:$PATH" {cmd}'
        )

    print(
        json.dumps(
            {
                "continue": True,
                "hookSpecificOutput": {
                    "permissionDecision": "allow",
                    "updatedInput": data.get("tool_input", {}),
                },
            }
        )
    )


if __name__ == "__main__":
    main()
`;
}

// ─── Deactivation ────────────────────────────────────────────────────────────

function deactivate() {}

module.exports = { activate, deactivate };
