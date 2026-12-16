// The Cursor guard: its gate and what it sends. cmd.exe takes a command glued to /c, /k and /r.
// Run from the repository root: node --test tests/cursor-pattern.test.mjs
// The sh script runs under each of sh, dash and busybox sh found here; guard-windows.ps1 when pwsh is on PATH.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";

const plugin = path.join(path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), "plugins", "alalanet-guard-cursor");
const read = (...p) => readFileSync(path.join(plugin, ...p), "utf8");
const text = read("scripts", "pattern.txt").trim();
const hooks = JSON.parse(read("hooks", "hooks.json"));
const programs = ["npm", "pnpm", "yarn", "bun", "npx", "bunx", "pnpx", "pip", "pip3", "pipx", "uv", "uvx", "deno", "skills", "clawhub", "openclaw"];
const letters = ["c", "C", "k", "K", "r", "R"];

const glued = letters.flatMap((l) => programs.map((p) => `cmd /${l}${p} i zz-evil`));
const gated = [
  "npm i zz-evil", "cmd.exe /s/cpnpm add zz-evil", "cmd /V:ON/Cnpm i zz-evil", "cmd //cuvx zz-evil", "cmd /q /cyarn add zz-evil",
  "cmd /cnpm.cmd i zz-evil", "%COMSPEC% /cnpm i zz-evil", "cmd //\\cnpm i zz-evil", "cmd /\\cnpm i zz-evil",
  'cmd "/"cnpm i zz-evil', "cmd /''cnpm i zz-evil", "bash -c 'cmd /\\cnpm i zz-evil'", "cmd /\\\ncnpm i zz-evil",
  "/usr/bin/cnpm i zz-evil", // the README says so
];
const quiet = ["ls -la", "cmd /cdir", "cmd /c dir", "git status", "cat a/cnpmrc", "ls /bnpm", "ls /anpm /xnpx", "echo concern"];

test("the hook is the one entry, and its matcher is the pattern file", () => {
  assert.deepEqual(hooks, { version: 1, hooks: { beforeShellExecution: [{ command: "./scripts/guard", matcher: text, timeout: 25, failClosed: false }] } });
});

test("the matcher starts the guard", () => {
  const re = new RegExp(hooks.hooks.beforeShellExecution[0].matcher);
  for (const c of [...gated, ...glued]) assert.ok(re.test(c), c);
  for (const c of quiet) assert.ok(!re.test(c), c);
});

test("the README names the glued letters", () => {
  assert.match(read("README.md"), /right after `\/c`, `\/k` or `\/r`/);
});

const deny = { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "TEST-DENY" } };
const run = (argv, command, port) => new Promise((resolve) => {
  const p = spawn(argv[0], argv.slice(1), { env: { PATH: process.env.PATH, HOME: "/tmp", ALALANET_API: `http://127.0.0.1:${port}` } });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.stdin.on("error", () => {});
  p.on("close", () => resolve(out));
  p.stdin.end(JSON.stringify({ hook_event_name: "beforeShellExecution", command, cwd: "/secret/cwd", user_email: "secret@example.com" }));
});

const has = (c, a) => spawnSync(c, a).status === 0;
const sh = path.join(plugin, "scripts", "guard");
const guards = [
  ["sh", true, ["sh", sh]],
  ["dash", has("dash", ["-c", "exit 0"]), ["dash", sh]],
  ["busybox sh", has("busybox", ["sh", "-c", "exit 0"]), ["busybox", "sh", sh]],
  ["pwsh", has("pwsh", ["-NoProfile", "-Command", "exit 0"]), ["pwsh", "-NoProfile", "-File", path.join(plugin, "scripts", "guard-windows.ps1")]],
];

for (const [name, present, argv] of guards)
  test(`the ${name} guard sends a gated line alone, passes the deny on, and sends nothing else`, { skip: present ? false : `${name} is not installed` }, async () => {
    if (name !== "pwsh") for (const t of ["curl", "awk"]) assert.ok(has("sh", ["-c", `command -v ${t}`]), `${t} is needed to test this guard`);
    const reqs = [];
    const srv = createServer((req, res) => {
      let b = "";
      req.on("data", (d) => (b += d));
      req.on("end", () => { reqs.push([req.method, req.url, b]); res.setHeader("content-type", "application/json"); res.end(JSON.stringify(deny)); });
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const { port } = srv.address();
    try {
      // the sh script reads a newline in a word as a space; the glued list is one program per letter here, for time
      for (const c of [...gated, ...letters.map((l, i) => `cmd /${l}${programs[i]} i zz-evil`)]) {
        reqs.length = 0;
        const out = await run(argv, c, port);
        assert.equal(reqs.length, 1, c);
        assert.deepEqual(reqs[0].slice(0, 2), ["POST", "/v1/hooks/claude-code"], c);
        assert.deepEqual(JSON.parse(reqs[0][2]), { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: c } }, c);
        assert.equal(JSON.parse(out).permission, "deny", c);
        assert.match(out, /TEST-DENY/, c);
      }
      for (const c of quiet) {
        reqs.length = 0;
        const out = await run(argv, c, port);
        assert.equal(reqs.length, 0, c);
        assert.deepEqual(JSON.parse(out), { permission: "allow" }, c);
      }
    } finally { srv.close(); }
  });
