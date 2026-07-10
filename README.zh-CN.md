# VS Code Python to Agent（VS Code Python 环境 → AI 编程助手）

在 VS Code 中切换 Python 环境时，自动同步到 AI 编程助手（Claude Code、Codex 等），
使它们始终使用你在 VS Code 中选择的 Conda / venv 环境运行 Python 命令。

## 支持的 AI 助手

| 助手 | 状态 | 配置方式 |
|------|------|----------|
| Claude Code | ✅ 已支持 | `.claude/settings.json` → PreToolUse hook |
| Codex (OpenAI) | ✅ 已支持 | `.codex/hooks.json` + `.codex/config.toml` |

## 工作原理

```
你在 VS Code 中切换 Python 环境
        │
        ▼
扩展通过 Python 扩展 API 检测到变化
        │
        ▼
自动更新项目中的配置文件：

  .claude/                          .codex/
  ├── python-bin-path.txt           ├── python-bin-path.txt
  ├── prepend-python-env.py         ├── prepend-python-env.py
  └── settings.json                 ├── hooks.json
                                    └── config.toml
        │                                    │
        ▼                                    ▼
  Claude Code 运行 Bash 命令前         Codex 运行 Bash 命令前
  → hook 自动在命令前面插入            → hook 自动在命令前面插入
    PATH="water/bin:$PATH"               PATH="water/bin:$PATH"
        │                                    │
        ▼                                    ▼
  python → 你选择的 Conda 环境中的 Python ✅
```

## 安装要求

- VS Code ≥ 1.80
- 已安装 **Python** 扩展 (`ms-python.python`)
- 推荐同时安装 **Python Environments** 扩展 (`ms-python.vscode-python-envs`)
- 项目中已配置 Claude Code 或 Codex

## 安装方法

### 方式一：从 .vsix 文件安装（推荐，离线可用）

```bash
code --install-extension vscode-python-to-agent-0.2.0.vsix
```

### 方式二：从源码构建

```bash
npm install -g @vscode/vsce
cd vscode-python-to-agent
npm install
vsce package
code --install-extension vscode-python-to-agent-0.2.0.vsix
```

## 使用方式

### 自动同步（默认）

安装扩展后，每次在 VS Code 中切换 Python 环境时，扩展会**自动**检测变化并更新配置。
切换环境后会弹出通知：`🐍 Agent synced to conda env "water"`

### 手动同步

如果自动同步未触发，可以手动执行：

1. 按 `Ctrl+Shift+P` 打开命令面板
2. 搜索并执行 **"Sync Python Environment to Agent Now"**

## 验证是否生效

1. 在 VS Code 中选择一个 Python 环境（如 Conda 环境 `water`）
2. 看到通知 `🐍 Agent synced to conda env "water"`
3. 检查项目中的 `.claude/settings.json` 是否包含 `PreToolUse` hook
4. 检查项目中的 `.codex/hooks.json` 是否包含 `PreToolUse` hook
5. 直接验证生成的配置文件指向正确的 Python 环境：
   ```bash
   # bin 路径应指向你选择的环境
   cat .claude/python-bin-path.txt
   # 示例输出：/home/user/miniconda3/envs/myenv/bin

   # 确认 Python 可执行文件确实存在
   cat .claude/python-bin-path.txt | xargs -I {} ls {}/python
   ```
6. 在 Claude Code 或 Codex **内部**让 Agent 执行：
   ```bash
   python -c "import sys; print(sys.executable)"
   ```
   输出应该是你选择的环境的 Python 路径，例如：
   `/home/shiyiwen/miniconda3/envs/water/bin/python`

> **注意：** 在终端中直接运行 `python` **不会**反映已同步的环境。扩展通过配置
> AI Agent 的 hooks 来工作，而非修改你当前 shell 的 `PATH`。Agent 执行 Bash
> 命令时会经过 hook，自动在命令前插入环境 `bin/` 目录；你的终端环境不受影响。

## 生成的文件说明

| 文件 | 用途 |
|------|------|
| `.claude/settings.json` | Claude Code hook 配置（包含 PreToolUse 规则） |
| `.claude/prepend-python-env.py` | PreToolUse hook 脚本，在 Bash 命令前插入 PATH |
| `.claude/python-bin-path.txt` | 当前 Python 环境的 bin 目录路径 |
| `.codex/hooks.json` | Codex hook 配置（包含 PreToolUse 规则） |
| `.codex/config.toml` | Codex 环境策略配置（继承完整环境变量） |
| `.codex/prepend-python-env.py` | 同上 PreToolUse hook 脚本 |
| `.codex/python-bin-path.txt` | 同上 bin 目录路径 |

> ⚠️ `prepend-python-env.py` 和 `python-bin-path.txt` 由扩展自动生成，请勿手动编辑。

## 卸载

1. 在 VS Code 扩展管理中找到 "VS Code Python to Agent" 并卸载
2. 从 `.claude/settings.json` 中删除包含 `prepend-python-env.py` 的 `PreToolUse` 条目
3. 从 `.codex/hooks.json` 中删除包含 `prepend-python-env.py` 的 `PreToolUse` 条目
4. （可选）删除 `.claude/prepend-python-env.py`、`.claude/python-bin-path.txt`
5. （可选）删除 `.codex/prepend-python-env.py`、`.codex/python-bin-path.txt`
6. （可选）删除 `.codex/config.toml` 中 `# Managed by VS Code Python to Agent` 标记的段落

## 常见问题

**Q: 安装后没有自动同步？**
A: 请重新加载 VS Code 窗口（`Ctrl+Shift+P` → "Developer: Reload Window"），
或手动执行 "Sync Python Environment to Agent Now" 命令。

**Q: Codex 中 Python 环境没有变化？**
A: 确保 `.codex/hooks.json` 和 `.codex/config.toml` 已生成。
Codex 需要重启才能加载新的 hook 配置。

**Q: 支持哪些 Python 环境类型？**
A: 支持 Conda 环境、venv、virtualenv、系统 Python 等所有 VS Code Python 扩展支持的环境类型。

## 许可

MIT License
