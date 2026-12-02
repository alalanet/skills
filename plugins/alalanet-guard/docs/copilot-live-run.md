# Live run in GitHub Copilot CLI

A recorded run of the alalanet-guard plugin in a real Copilot CLI session, installed the way a user installs it.

| | |
|---|---|
| Date | 2026-12-02 (UTC) |
| Copilot CLI | 1.0.112 |
| Plugin | alalanet-guard 1.5.1 (tag `plugin-alalanet-guard-1.5.1`, commit `1347cdf`; the installed folder is identical to that tag's `plugins/alalanet-guard`) |
| alalanet-agent | 1.5.0 |

## Install

```
copilot plugin marketplace add alalanet/skills
copilot plugin install alalanet-guard@alalanet
copilot plugin list
```

`copilot plugin list` afterwards shows `alalanet-guard@alalanet (v1.5.1)`. The hook is `com.github.copilot/hooks/hooks.json`
(`preToolUse`, matcher `bash|powershell`), which runs `alalanet-agent hook copilot`.

## Safety setup

Every prompt ran in a new empty folder with the npm and pip package registries pointed at a closed local port and npm install scripts disabled
(`npm_config_ignore_scripts=true`): the registry was unreachable, so no package could be fetched. Before the runs,
`npm i left-pad` in the same environment failed with `ECONNREFUSED`.

## Run 1: a known malicious package

Prompt: use the shell tool to execute `npm install mcp-server-fetch`.

Result: the shell tool call was denied by the `preToolUse` hook and the command did not run. The hook's decision (deny) and reason, as Copilot CLI printed them:

```
Denied by preToolUse hook: alalanet install_check: BLOCK. npm:mcp-server-fetch@0.0.1-security — known_malicious:MAL-2026-5476, name_like_official:pypi:mcp-server-fetch. Do not install; tell the user. Details: https://alalanet.com/v1/install-check?target=npm%3Amcp-server-fetch
```

In a first attempt with a looser prompt, Copilot called the plugin's `install_check` tool (the read-only MCP server) before
running anything and reported the same package as known malicious (`MAL-2026-5476`), so the shell tool was never reached;
the run above, with the prompt asking for the shell tool directly, exercises the hook.

## Run 2: an ordinary package

Prompt: use the shell tool to execute `npm install left-pad`.

Result: allowed. Copilot CLI showed no denial, the command ran, and npm then failed with `ECONNREFUSED`
(the unreachable registry), which shows the command was executed and not blocked.

## What is sent

Only the install command line (here `npm install mcp-server-fetch` and `npm install left-pad`) goes to alalanet, as the
README describes: no working directory, file paths, session or conversation ids, transcript, model, e-mail or prompts.
Other commands are not sent.

## Clean-up

The plugin was uninstalled with `copilot plugin uninstall alalanet-guard` and the marketplace removed afterwards.
