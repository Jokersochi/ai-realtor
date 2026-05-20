---
name: obsidian
description: Launch the local Obsidian desktop app at C:\Program Files\Obsidian\Obsidian.exe and help with local Markdown vaults. Use when the user asks to open Obsidian, open a vault or note, or create, edit, inspect, or summarize Obsidian notes.
---

# Obsidian

## Scope

Use this skill for local Obsidian workflows. The default executable path is:

```text
C:\Program Files\Obsidian\Obsidian.exe
```

Prefer normal filesystem operations for Markdown vault content. Do not modify `.obsidian/` configuration, plugin data, or workspace files unless the user explicitly asks.

## Launch Workflow

1. Verify the executable exists:

```powershell
Test-Path -LiteralPath "C:\Program Files\Obsidian\Obsidian.exe" -PathType Leaf
```

2. Launch Obsidian from the plugin root:

```powershell
.\scripts\open_obsidian.ps1
```

3. Open a known vault or note by passing a vault name and optional note path:

```powershell
.\scripts\open_obsidian.ps1 -Vault "My Vault"
.\scripts\open_obsidian.ps1 -Vault "My Vault" -File "Inbox/Today.md"
```

If the vault name or path is ambiguous, ask the user before editing files.

## Launcher Notes

The bundled `scripts/open_obsidian.ps1` launches Obsidian through `.NET` `System.Diagnostics.ProcessStartInfo`.
Keep that implementation unless there is a clear reason to change it: in this Windows Codex environment, PowerShell `Start-Process` failed for `Obsidian.exe`, and `cmd.exe start` was unreliable for `obsidian://` URLs containing query parameters.

## Note Workflow

- Treat vault notes as Markdown files.
- Preserve YAML frontmatter, wiki links, tags, embeds, and callouts when editing.
- Use concise diffs for note changes and avoid broad formatting churn.
- When creating a note, use a `.md` extension and create parent folders only when requested or clearly implied.
- Never assume a vault location from the Obsidian app path. Ask for the vault path or name when needed.
