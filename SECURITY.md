# Security

Please report security problems privately. Use [Report a vulnerability](https://github.com/Jatinprajapati7869/Doodle-Desk/security/advisories/new) on GitHub, and don't open a public issue or PR.

Include the Doodle Desk version, steps to reproduce, and potential impact.

If the vulnerability also affects upstream Chop, please report it to [ReedG20/chop](https://github.com/ReedG20/chop/security/advisories/new) as well. That tracker is for Chop. Use this repo's advisory form for Doodle Desk.

## Agent permissions

Doodle Desk runs coding agents (Claude Code / Codex CLI) locally on your machine. The default, **Full access**, lets them run any command and change any file without asking. Instructions hidden in a project, a downloaded file, or a web page could mislead an agent, so only open files you trust. For more control, choose **Auto**, **Auto-accept edits**, or **Ask first** in **Settings → Agents → Permissions**.

An agent doing something its permission mode allows is not a vulnerability in Doodle Desk. Bypassing the chosen permission mode is.
