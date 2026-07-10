# VS Code Python to Agent

Auto-sync your VS Code Python environment selection to AI coding agents (Claude Code,
Codex, etc.), so they always run Python commands in the same Conda / venv environment
you picked in VS Code.

## Supported Agents

| Agent | Status | Method |
|-------|--------|--------|
| Claude Code | ✅ Supported | `.claude/settings.json` → PreToolUse hook |
| Codex (OpenAI) | ✅ Supported | `.codex/hooks.json` + `.codex/config.toml` |

## How it works

```
You select a Python environment in VS Code
        │
        ▼
The extension detects the change via Python extension APIs
        │
        ▼
Auto-updates project config files:

  .claude/                          .codex/
  ├── python-bin-path.txt           ├── python-bin-path.txt
  ├── prepend-python-env.py         ├── prepend-python-env.py
  └── settings.json                 ├── hooks.json
                                    └── config.toml
        │                                    │
        ▼                                    ▼
  Before Claude Code runs              Before Codex runs
  a Bash command:                      a Bash command:
  → hook prepends                      → hook prepends
    PATH="water/bin:$PATH"               PATH="water/bin:$PATH"
        │                                    │
        ▼                                    ▼
  python → your chosen Conda env's Python ✅
```

## Requirements

- VS Code ≥ 1.80
- The **Python** extension (`ms-python.python`) must be installed in VS Code
- The **Python Environments** extension (`ms-python.vscode-python-envs`) is recommended
- [Claude Code](https://code.claude.com) or Codex must be available in your project

## Installation

### From .vsix (recommended, offline / air-gapped)

```bash
code --install-extension vscode-python-to-agent-0.2.0.vsix
```

### From source

```bash
npm install -g @vscode/vsce
cd vscode-python-to-agent
npm install
vsce package
code --install-extension vscode-python-to-agent-0.2.0.vsix
```

## Usage

### Auto sync (default)

Once installed, the extension **automatically** detects and syncs whenever you
switch Python environments in VS Code. A notification will appear:
`🐍 Agent synced to conda env "water"`

### Manual sync

If auto sync doesn't trigger, you can manually run it:

1. Press `Ctrl+Shift+P` to open the Command Palette
2. Search for and run **"Sync Python Environment to Agent Now"**

## Commands

- **Sync Python Environment to Agent Now**
  (`vscodePythonToAgent.syncNow`) — manually trigger a sync; available from the Command Palette (`Ctrl+Shift+P`).

## How to verify it's working

1. Open your project in VS Code.
2. Select a Python environment (e.g. a conda env).
3. Look for the notification "🐍 Agent synced to …".
4. Check that `.claude/settings.json` contains a `PreToolUse` hook.
5. Check that `.codex/hooks.json` contains a `PreToolUse` hook.
6. Directly verify the generated config files point to the correct Python environment:
   ```bash
   # The bin path should point to your chosen environment
   cat .claude/python-bin-path.txt
   # Example output: /home/user/miniconda3/envs/myenv/bin

   # Verify the Python executable exists at that path
   cat .claude/python-bin-path.txt | xargs -I {} ls {}/python
   ```
7. Inside Claude Code or Codex, ask the **agent** to run:
   ```bash
   python -c "import sys; print(sys.executable)"
   ```
   It should print your chosen environment's Python path, e.g.:
   `/home/shiyiwen/miniconda3/envs/water/bin/python`

> **Note:** Running `python` directly in your terminal will **not** reflect the synced environment. The extension works by configuring the AI agent's hooks, not by changing your shell's `PATH`. The agent's Bash commands go through the hook which prepends the environment's `bin/` directory — your terminal remains unaffected.

## Generated Files

| File | Purpose |
|------|---------|
| `.claude/settings.json` | Claude Code hook config (PreToolUse rule) |
| `.claude/prepend-python-env.py` | PreToolUse hook script — prepends PATH before Bash commands |
| `.claude/python-bin-path.txt` | Bin directory path of the current Python environment |
| `.codex/hooks.json` | Codex hook config (PreToolUse rule) |
| `.codex/config.toml` | Codex shell environment policy (inherit full env vars) |
| `.codex/prepend-python-env.py` | Same PreToolUse hook script |
| `.codex/python-bin-path.txt` | Same bin directory path |

> ⚠️ `prepend-python-env.py` and `python-bin-path.txt` are auto-generated.
> Do not edit them manually.

## Uninstall

1. Find "VS Code Python to Agent" in the VS Code Extensions panel and uninstall it.
2. Remove the `PreToolUse` entry containing `prepend-python-env.py` from `.claude/settings.json`.
3. Remove the `PreToolUse` entry containing `prepend-python-env.py` from `.codex/hooks.json`.
4. (Optional) Delete `.claude/prepend-python-env.py`, `.claude/python-bin-path.txt`.
5. (Optional) Delete `.codex/prepend-python-env.py`, `.codex/python-bin-path.txt`.
6. (Optional) Remove the section marked `# Managed by VS Code Python to Agent` from `.codex/config.toml`.

## FAQ

**Q: No auto sync after installation?**
A: Reload the VS Code window (`Ctrl+Shift+P` → "Developer: Reload Window"), or manually run "Sync Python Environment to Agent Now".

**Q: Python environment not taking effect in Codex?**
A: Make sure `.codex/hooks.json` and `.codex/config.toml` are generated. Codex needs to be restarted to load the new hook config.

**Q: What Python environment types are supported?**
A: Conda environments, venv, virtualenv, system Python — all environment types supported by the VS Code Python extension.

## License

MIT License
