"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");

// Standard paid-tier USD per million tokens, input / text and thinking / image.
// https://ai.google.dev/gemini-api/docs/pricing
const rates = new Map([
    ["gemini-nano-banana-3", [1.5, 7.5, 30]],
    ["gemini-nano-banana-2.1", [1.5, 7.5, 30]],
    ["gemini-3.1-flash-image", [0.5, 3, 60]],
    ["gemini-3.1-flash-lite-image", [0.25, 1.5, 30]],
    ["gemini-3-pro-image", [2, 12, 120]],
    ["gemini-4-hydrogen", [1.5, 7.5, 0]]
]);

function amountFor({ model, usage, image, imagePrice, official }) {
    if (!official) return null;
    const input = usage.promptTokenCount ?? usage.prompt_tokens ?? usage.total_input_tokens;
    const output = usage.candidatesTokenCount ?? usage.completion_tokens ?? usage.total_output_tokens;
    const thoughts = usage.thoughtsTokenCount ?? 0;
    const rate = rates.get(model);
    if (!rate && model !== "gemini-2.5-flash-image") return null;
    const inputUsd = Number.isFinite(input) ? input * (rate?.[0] ?? 0.3) / 1e6 : 0;
    if (image) {
        const imageCount = usage.candidatesTokensDetails?.find(item => item.modality === "IMAGE")?.tokenCount
            ?? usage.output_tokens_by_modality?.find?.(item => item.modality === "image")?.tokens;
        if (rate?.[2] && Number.isFinite(imageCount) && imageCount > 0) {
            const text = Math.max(0, (output ?? imageCount) - imageCount) + thoughts;
            return inputUsd + (text * rate[1] + imageCount * rate[2]) / 1e6;
        }
        if (!imagePrice) return null;
        return inputUsd + Number(imagePrice) + thoughts * (rate?.[1] ?? 0) / 1e6;
    }
    if (!rate || !Number.isFinite(input) || !Number.isFinite(output)) return null;
    return inputUsd + (output + thoughts) * rate[1] / 1e6;
}

function usageFile(directory, config) {
    const key = config.apiKey?.trim() || process.env.GEMINI_API_KEY || "";
    const provider = config.baseUrl?.trim().replace(/\/openai\/?$/, "").replace(/\/+$/, "") || "https://generativelanguage.googleapis.com/v1beta";
    const account = createHash("sha256").update(provider + "\n" + key).digest("hex").slice(0, 24);
    const now = new Date();
    const month = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
    return path.join(directory, "gemini-usage-" + month + "-" + account + ".jsonl");
}

let latest = null;
let cached = null;
async function record(directory, config, request) {
    const usage = request.usage || {};
    const tokens = usage.totalTokenCount ?? usage.total_tokens;
    const file = usageFile(directory, config);
    const row = {
        updatedAt: new Date().toISOString(),
        tokens: Number.isFinite(tokens) ? tokens : null,
        usd: amountFor({ ...request, usage })
    };
    try {
        await fs.mkdir(directory, { recursive: true });
        await fs.appendFile(file, JSON.stringify(row) + "\n", "utf8");
        cached = null;
        latest = { file, ...row };
    } catch {
        latest = { file, ...row, writeFailed: true };
    }
}
function rateLimited(directory, config, retryAfter) {
    latest = { file: usageFile(directory, config), limited: true, retryAfter, updatedAt: new Date().toISOString() };
}

async function summary(directory, config) {
    const file = usageFile(directory, config);
    const last = latest?.file === file ? latest : null;
    try {
        const stat = await fs.stat(file).catch(error => {
            if (error.code !== "ENOENT") throw error;
            return { size: 0 };
        });
        if (cached?.file !== file || cached.size !== stat.size) {
            const rows = stat.size ? (await fs.readFile(file, "utf8")).trim().split("\n").filter(Boolean).map(line => JSON.parse(line)) : [];
            let total = 0, unknown = 0;
            for (const row of rows) {
                if (Number.isFinite(row.usd)) total += row.usd;
                else unknown++;
            }
            cached = { file, size: stat.size, count: rows.length, total, unknown, last: rows.at(-1) };
        }
        const budget = Number(config.monthlyBudgetUsd);
        const remaining = budget > 0 && !cached.unknown && !last?.writeFailed ? Math.max(0, budget - cached.total) : null;
        const { tokens, updatedAt, usd } = last?.writeFailed ? last : (cached.last || {});
        return {
            tokens, updatedAt, usd, limited: !!last?.limited, retryAfter: last?.retryAfter,
            count: cached.count, monthlyUsd: cached.count > cached.unknown ? cached.total : null,
            remaining, unknown: cached.unknown, unavailable: !!last?.writeFailed
        };
    } catch {
        return { unavailable: true };
    }
}
module.exports = { record, rateLimited, summary, usageFile };
