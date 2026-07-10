# VS Code Python to Agent

Auto-sync your VS Code Python environment selection to AI coding agents (Claude Code,
Codex, etc.), so they always run Python commands in the same Conda / venv environment
you picked in VS Code.

## Supported Agents

| Agent | Status |
|-------|--------|
| Claude Code | ✅ Supported (`.claude/settings.json` PreToolUse hook) |
| Codex (OpenAI) | ✅ Supported (`.codex/hooks.json` + `.codex/config.toml`) |

## How it works

1. You select a Python environment in VS Code (via the Python Environments
   extension or the standard Python extension picker).
2. This extension detects the change and writes two files into your workspace's
   `.claude/` directory:
   - `python-bin-path.txt` — the `bin/` directory of your chosen Python
   - `prepend-python-env.py` — a PreToolUse hook script that the agent runs
     before every Bash command
3. It also adds (or updates) a `PreToolUse` hook entry in
   `.claude/settings.json` that tells Claude Code to run that script.
4. When Claude Code runs a Bash command, the hook prepends the correct Python
   `bin/` to `PATH`, so `python`, `pip`, etc. resolve to your chosen
   environment.

## Requirements

- VS Code ≥ 1.80
- The **Python** extension (`ms-python.python`) must be installed in VS Code
- [Claude Code](https://code.claude.com) must be available in your project

## Installation

### From .vsix (offline / air-gapped)

```
code --install-extension vscode-python-to-agent-0.1.0.vsix
```

### From source

```
npm install -g @vscode/vsce
cd vscode-python-to-agent
npm install
vsce package
code --install-extension vscode-python-to-agent-0.1.0.vsix
```

## Commands

- **Sync Python Environment to Agent Now**
  (`vscodePythonToAgent.syncNow`) — manually trigger a sync; available from
  the Command Palette (Ctrl+Shift+P).

## How to verify it's working

1. Open your project in VS Code
2. Select a Python environment (e.g. a conda env)
3. Look for the notification "🐍 Agent synced to …"
4. Verify the generated config files point to the correct Python environment:
   ```bash
   # The bin path should point to your chosen environment
   cat .claude/python-bin-path.txt
   # Example output: /home/user/miniconda3/envs/myenv/bin

   # Verify the Python executable exists at that path
   cat .claude/python-bin-path.txt | xargs -I {} ls {}/python
   ```
5. Inside Claude Code / Codex, ask the agent to run:
   `python -c "import sys; print(sys.executable)"`
   — it should print your chosen environment's Python path.

> **Note:** Running `python` directly in your terminal will **not** reflect the
> synced environment. The extension works by configuring the AI agent's hooks,
> not by changing your shell's `PATH`. The agent's Bash commands go through the
> hook which prepends the environment's `bin/` directory — your terminal
> remains unaffected.

## Uninstall

1. Remove the extension from VS Code
2. Delete the `PreToolUse` entry that references `prepend-python-env.py` from
   `.claude/settings.json`
3. Optionally delete `.claude/prepend-python-env.py` and
   `.claude/python-bin-path.txt`
