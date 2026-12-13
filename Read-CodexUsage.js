"use strict";
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

const server = spawn(process.argv[2] || "codex.exe", ["app-server"], {
    windowsHide: true, stdio: ["pipe", "pipe", "ignore"]
});
const lines = createInterface({ input: server.stdout });
const timeout = setTimeout(() => finish(), 15000);
let finished = false;

function finish(windows) {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    if (windows?.length) {
        console.log(JSON.stringify(windows));
    } else {
        process.exitCode = 1;
    }
    lines.close();
    server.stdin.end();
    server.kill();
}

function send(message) {
    server.stdin.write(JSON.stringify(message) + "\n");
}

server.on("error", () => finish());
server.on("exit", () => finish());
server.stdin.on("error", () => finish());
lines.on("line", line => {
    let message;
    try { message = JSON.parse(line); } catch (_) { return; }
    if (message.id === 1) {
        if (message.error) return finish();
        send({ method: "initialized" });
        send({ id: 2, method: "account/rateLimits/read" });
    } else if (message.id === 2) {
        const limits = message.result?.rateLimitsByLimitId?.codex ?? message.result?.rateLimits;
        const windows = [limits?.primary, limits?.secondary]
            .filter(window => Number.isFinite(window?.usedPercent))
            .map(window => ({
                remainingPercent: Math.max(0, Math.min(100, 100 - window.usedPercent)),
                durationMinutes: window.windowDurationMins,
                resetsAt: window.resetsAt
            }));
        finish(windows);
    }
});

send({
    id: 1, method: "initialize",
    params: { clientInfo: { name: "ps_gpt_bridge", version: "0.4.3" } }
});
