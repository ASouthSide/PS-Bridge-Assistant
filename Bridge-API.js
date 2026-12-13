"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { setGlobalProxyFromEnv } = require("node:http");

const settingsPath = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
    "PS-GPT-Bridge", "api.json");
const defaults = {
    openai: { base: "https://api.openai.com/v1", model: "gpt-4.1-mini", key: "OPENAI_API_KEY" },
    deepseek: { base: "https://api.deepseek.com", model: "deepseek-flash", key: "DEEPSEEK_API_KEY" },
    gemini: { base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-4-hydrogen", key: "GEMINI_API_KEY" },
    custom: { key: "BRIDGE_CUSTOM_API_KEY" },
    grs: { key: "GRS_API_KEY" },
    aji: { base: "https://ai.ajiai.top/v1", key: "AJI_API_KEY" },
    jimeng: { base: "https://visual.volcengineapi.com" },
    jimengWeb: { base: "https://jimeng.jianying.com" },
    jimengProxy: { key: "JIMENG_PROXY_API_KEY" },
    momo: { key: "MOMO_API_KEY" }
};
// Only public labels and capabilities may cross into the shared folder.
function isProvider(id, config) {
    if (typeof id !== "string" || config.removedProviders?.includes(id)) return false;
    return Object.hasOwn(defaults, id) || (/^svc_[a-f0-9]{32}$/.test(id) && !!config[id]?.displayName);
}
function serviceList(config) {
    return [...new Set([...Object.keys(defaults), ...Object.keys(config)])]
        .filter(id => isProvider(id, config)).map(id => {
            const entry = config[id] || {};
            const custom = id.startsWith("svc_");
            return { id, name: String(entry.displayName || "").slice(0, 48),
                image: id !== "deepseek" && (!custom || !!entry.imageModel?.trim()),
                chat: !["jimeng","jimengWeb"].includes(id) && (!custom || !!entry.model?.trim()) };
        });
}
const mimeTypes = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".bmp": "image/bmp" };
const openaiImageCatalog = {
    "gpt-image-2.6-sunburst": { name: "GPT Image 2.6 Sunburst", outputRate: 30, extended: true },
    "gpt-image-2.6-flare": { name: "GPT Image 2.6 Flare", outputRate: 30, extended: true },
    "gpt-image-2.5-sunburst": { name: "GPT Image 2.5 Sunburst", outputRate: 30, extended: true },
    "gpt-image-2.5-flare": { name: "GPT Image 2.5 Flare", outputRate: 30, extended: true },
    "gpt-image-2": { name: "GPT Image 2", outputRate: 30, flexible: true },
    "gpt-image-1.5": { name: "GPT Image 1.5" },
    "gpt-image-1-mini": { name: "GPT Image 1 Mini" }
};
const geminiMeter = require("./Gemini-Usage");
const usageDirectory = path.dirname(settingsPath);
const meter = require("./Service-Usage");
function identity(id,config) {
    if (id==="codex" || id==="geminiApp") return "";
    const preset=defaults[id]||{}, entry=config[id]||{};
    return (entry.baseUrl?.trim()||preset.base||"").replace(/\/+$/,"")+"\n"+(entry.apiKey?.trim()||process.env[preset.key]||"");
}
function openaiImageModel(config) {
    const configured = config.openai?.imageModel;
    return configured && configured !== "gpt-image-1" ? configured : "gpt-image-2.6-sunburst";
}
function openaiCapabilities(config) {
    const model = openaiImageModel(config);
    const models = Object.entries(openaiImageCatalog).map(([id, info]) => ({ id, ...info }));
    if (!models.some(item => item.id === model)) models.unshift({ id: model, name: model });
    return { model, models };
}

async function settings() {
    try { return JSON.parse((await fs.readFile(settingsPath, "utf8")).replace(/^\uFEFF/, "")); }
    catch (error) {
        if (error.code === "ENOENT") return {};
        throw Error("API 设置无法读取，请检查桌面助手的 API 设置文件是否为有效 JSON。");
    }
}
function geminiImageModel(config) {
    return (config.gemini?.imageModel || "gemini-nano-banana-3").replace(/^models\//, "");
}
// Standard USD image-output estimates for the documented square tiers.
const geminiImageCatalog = {
    "gemini-nano-banana-3": { name: "Nano Banana 3", prices: { "1K": "0.0336", "2K": "0.0504", "4K": "0.113" }, thinking: ["minimal", "medium", "high"] },
    "gemini-nano-banana-2.1": { name: "Nano Banana 2.1", prices: { "1K": "0.0336", "2K": "0.0504", "4K": "0.113" }, thinking: ["minimal", "medium", "high"] },
    "gemini-3.1-flash-image": { name: "Gemini 3.1 Flash Image", prices: { "1K": "0.067", "2K": "0.101", "4K": "0.151" }, thinking: ["minimal", "high"] },
    "gemini-3.1-flash-lite-image": { name: "Gemini 3.1 Flash Lite Image", prices: { "1K": "0.0336" }, thinking: ["minimal", "high"] },
    "gemini-3-pro-image": { name: "Nano Banana Pro", prices: { "1K": "0.134", "2K": "0.134", "4K": "0.24" }, thinking: [] },
    "gemini-2.5-flash-image": { name: "Gemini 2.5 Flash Image", prices: { "1K": "0.039" }, thinking: [] }
};
function geminiModelInfo(model) {
    return geminiImageCatalog[model.replace(/-preview$/, "")] || { name: model, prices: {}, thinking: [] };
}
async function imageCapabilities(refreshQuota=false) {
    const app = { sizes: ["1K"] };
    const models = Object.entries(geminiImageCatalog).map(([id, info]) => ({ id, ...info }));
    try {
        const config = await settings();
        const model = geminiImageModel(config);
        const geminiApiUsage = await geminiMeter.summary(usageDirectory, config.gemini || {});
        if (!models.some(item => item.id === model)) models.unshift({ id: model, ...geminiModelInfo(model) });
        const services=serviceList(config);
        if (config.proxy) configureProxy(config);
        const serviceUsage=await meter.summary(services,config,identity,geminiApiUsage,refreshQuota).catch(()=>[]);
        return { services, serviceUsage, gemini: { model, models, sizes: Object.keys(geminiModelInfo(model).prices) }, geminiApp: app, geminiUpscale4k: true, openai: openaiCapabilities(config), geminiApiUsage };
    } catch (_) {
        return { gemini: { sizes: [], models }, geminiApp: app, geminiUpscale4k: true, openai: openaiCapabilities({}), geminiApiUsage: { unavailable: true } };
    }
}

function isGeminiAuthKey(config) {
    const key = config.gemini?.apiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
    return !!key?.startsWith("AQ.");
}
function grsPublicBase(provider, config) {
    return provider === "grs" && /^https:\/\/grsai\.dakka\.com\.cn(?::443)?(?:\/v1)?\/*$/i.test(config.grs?.baseUrl?.trim() || "");
}

function configureProxy(config) {
    const proxy = config.proxy?.trim();
    if (proxy && !setGlobalProxyFromEnv) throw Error("当前 Node.js 不支持此代理设置，请更新 Node.js。");
    if (setGlobalProxyFromEnv) {
        const env = { ...process.env };
        if (proxy) Object.assign(env, { HTTPS_PROXY: proxy, https_proxy: proxy, HTTP_PROXY: proxy, http_proxy: proxy });
        try { setGlobalProxyFromEnv(env); } catch (_) { throw Error("代理地址无效，请检查 API 设置。"); }
    }
}
async function request(provider, endpoint, body, signal, config, imageModel, pageToken) {
    if (!isProvider(provider, config)) throw Error("该供应商已删除或不可用，请重新选择。");
    const preset = defaults[provider] || {};
    const overrides = config[provider] || {};
    if (["jimeng","jimengWeb"].includes(provider)) throw Error("请使用即梦专用出图入口。");
    if (provider === "jimengProxy" && !overrides.baseUrl?.trim()) throw Error("请填写即梦兼容 API 的 HTTPS 基础地址。");
    if (provider === "aji" && overrides.baseUrl != null && !overrides.baseUrl.trim()) throw Error("请在「API 设置」中填写 AJI 的 HTTPS 基础地址。");
    const key = overrides.apiKey?.trim() || (preset.key && process.env[preset.key]);
    const grsBase = grsPublicBase(provider, config);
    const publicModels = grsBase && endpoint === "/models" && body === undefined;
    if (!key && !publicModels) throw Error(`请在桌面助手「API 设置」中配置 ${provider} 的 API 密钥。`);
    const authKey = provider === "gemini" && isGeminiAuthKey(config);
    const nativeGemini = provider === "gemini" && (authKey || endpoint === "/interactions" || endpoint.endsWith(":generateContent"));
    const selectedBase = overrides.baseUrl?.trim() || preset.base;
    const base = grsBase ? "https://grsai.dakka.com.cn/v1" : nativeGemini ? selectedBase?.replace(/\/openai\/?$/, "") : selectedBase;
    let url;
    try { url = new URL(String(base).replace(/\/+$/, "") + endpoint); }
    catch (_) { throw Error("API 地址无效，请检查 API 设置。"); }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw Error("请填写不含密钥、查询参数和片段的 HTTPS API 基础地址。");
    if (["aji","jimengProxy"].includes(provider) && url.pathname === endpoint) url.pathname = "/v1" + endpoint;
    if (authKey) {
        if (url.origin !== "https://generativelanguage.googleapis.com") {
            throw Error("AQ. 授权密钥仅用于 Google 官方 Gemini 地址。请在 Gemini 设置中核对地址。");
        }
        if (!/^\/v1(?:beta)?\//.test(url.pathname)) url.pathname = "/v1beta" + endpoint;
        if (endpoint === "/models") {
            url.searchParams.set("pageSize", "1000");
            if (pageToken) url.searchParams.set("pageToken", pageToken);
        }
    }
    configureProxy(config);
    const headers = publicModels ? {} : nativeGemini ? { "x-goog-api-key": key }
        : { Authorization: "Bearer " + key };
    if (endpoint === "/interactions") headers["Api-Revision"] = "2026-05-20";
    const model = imageModel || body?.model;
    const resolution = body?.generationConfig?.imageConfig?.imageSize || body?.response_format?.image_size;
    if (body !== undefined && !(body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(body);
    }
    let response;
    try { response = await fetch(url, { method: body === undefined ? "GET" : "POST", headers, body, signal, redirect: "error" }); }
    catch (_) {
        if (signal.aborted) throw signal.reason;
        throw Error("无法连接 API。请检查网络，必要时在「API 设置」中填写可用的 HTTP 代理。");
    }
    if(body!==undefined) meter.capture(provider,identity(provider,config),response);
    if (!response.ok) {
        if (provider === "gemini" && response.status === 429) {
            geminiMeter.rateLimited(usageDirectory, overrides, response.headers.get("retry-after"));
        }
        const requestId = response.headers.get("x-request-id");
        const guidance = { 401: "请检查 API 密钥。", 402: "请检查该渠道的余额和计费状态。",
            403: "请检查项目权限、服务地区和计费状态。", 404: "请检查 API 地址和项目可用的模型 ID。",
            429: "请求达到速率或用量限制，请查看 AI Studio 的用量。" };
        throw Error(`${provider} API 返回 HTTP ${response.status}${requestId ? " · 请求编号 " + requestId : ""}。${guidance[response.status] || "请检查 API 地址和请求参数。"}`);
    }
    const payload = await response.json();
    if(provider!=="gemini" && body!==undefined && !payload?.error)
        await meter.record(provider,payload?.usage||payload?.usageMetadata,identity(provider,config));
    if (provider === "gemini" && body !== undefined) {
        const modelId = String(model || "").replace(/^models\//, "").replace(/-preview$/, "");
        const image = nativeGemini && Boolean(payload.output_image?.data ||
            payload.candidates?.some(c => c.content?.parts?.some(p => !p.thought && p.inlineData?.mimeType?.startsWith("image/"))) ||
            payload.steps?.some(step => step.type === "model_output" && step.content?.some(p => p.type === "image" && p.data)));
        const prices = geminiModelInfo(modelId).prices;
        const tier = resolution || (Object.keys(prices).length === 1 ? "1K" : null);
        await geminiMeter.record(usageDirectory, overrides, {
            model: modelId, usage: payload.usage || payload.usageMetadata, image,
            imagePrice: prices[tier], official: url.hostname === "generativelanguage.googleapis.com"
        });
    }
    return payload;
}

async function optimize(provider, prompt, files, signal) {
    const config = await settings();
    const model = config[provider]?.model || defaults[provider]?.model;
    if (!model) throw Error("请先填写自定义 API 的模型名称。");
    const useNative = provider === "gemini" && isGeminiAuthKey(config);
    const content = [useNative ? { text: prompt } : { type: "text", text: prompt }];
    let totalBytes = 0;
    for (const file of files) {
        const mime = mimeTypes[path.extname(file).toLowerCase()];
        if (mime === "image/bmp") throw Error("API 优化请选择 PNG 或 JPEG 参考图。");
        const data = await fs.readFile(file);
        totalBytes += data.length;
        if (totalBytes > 30 * 1024 * 1024) throw Error("API 优化的参考图总大小不能超过 30 MB。");
        if (useNative) content.push({ inlineData: { mimeType: mime, data: data.toString("base64") } });
        else content.push({ type: "image_url", image_url: { url: `data:${mime};base64,${data.toString("base64")}` } });
    }
    if (useNative) {
        const id = model.trim().replace(/^models\//, "");
        const reply = await request(provider, "/models/" + encodeURIComponent(id) + ":generateContent",
            { contents: [{ role: "user", parts: content }] }, signal, config, id);
        const text = reply.candidates?.[0]?.content?.parts?.filter(p => !p.thought && p.text)
            .map(p => p.text).join("\n").trim();
        if (!text) throw Error("Gemini 未返回优化提示词，请检查模型是否支持当前输入。");
        return text;
    }
    const payload = await request(provider, "/chat/completions", {
        model, messages: [{ role: "user", content: files.length ? content : prompt }]
    }, signal, config);
    const result = payload.choices?.[0]?.message?.content;
    if (typeof result !== "string" || !result.trim()) throw Error("API 未返回可用的优化提示词。");
    return result.trim();
}

async function generate(task, files, signal) {
    const config = await settings();
    const provider = task.provider || "openai";
    if (!isProvider(provider,config)) throw Error("该出图服务不可用。");
    const prompt = [task.prompt, task.size && "Target ratio: " + task.size,
        task.quality && "Quality preference: " + task.quality,
        task.background && "Background: " + task.background].filter(Boolean).join("\n");
    if (provider === "jimeng" || provider === "jimengWeb") {
        let output;
        if (provider === "jimeng") {
            configureProxy(config);
            const entry = config.jimeng || {};
            output = await require("./Jimeng-API").generate({accessKey:entry.apiKey,secretKey:entry.secretKey},task,files,prompt,signal);
        } else output = await require("./Jimeng-Web").generate(prompt,files,signal);
        await meter.record(provider,undefined,identity(provider,config));
        return output;
    }
    if (provider === "gemini") {
        const configuredModel = geminiImageModel(config);
        const model = task.geminiModel || configuredModel;
        if (model !== configuredModel && !Object.hasOwn(geminiImageCatalog, model)) {
            throw Error("无法使用所选 Gemini 出图模型，请重新选择。");
        }
        const info = geminiModelInfo(model);
        const sizes = Object.keys(info.prices);
        if (task.resolution && !sizes.includes(task.resolution)) throw Error("当前 Gemini 出图模型不支持所选分辨率，请重新选择。");
        if (task.geminiThinking && !info.thinking.includes(task.geminiThinking)) throw Error("当前 Gemini 模型不支持所选质量档，请重新选择。");
        const input = [];
        let bytes = 0;
        for (const file of files) {
            const mime = mimeTypes[path.extname(file).toLowerCase()];
            if (mime === "image/bmp") throw Error("Gemini 请选择 PNG 或 JPEG 参考图。");
            const buffer = await fs.readFile(file);
            bytes += buffer.length;
            if (bytes > 14 * 1024 * 1024) throw Error("Gemini 内联参考图总大小不能超过 14 MB。");
            input.push({ type: "image", mime_type: mime, data: buffer.toString("base64") });
        }
        input.push({ type: "text", text: prompt });
        const base = config.gemini?.baseUrl?.trim() || defaults.gemini.base;
        if (isGeminiAuthKey(config) || /^https:\/\/generativelanguage\.googleapis\.com\//i.test(base)) {
            const generationConfig = { responseModalities: ["IMAGE"] };
            if (task.resolution && sizes.length > 1) generationConfig.imageConfig = { imageSize: task.resolution };
            if (task.geminiThinking) generationConfig.thinkingConfig = { thinkingLevel: task.geminiThinking.toUpperCase() };
            const parts = input.map(part => part.type === "text" ? { text: part.text }
                : { inlineData: { mimeType: part.mime_type, data: part.data } });
            const payload = await request("gemini", "/models/" + encodeURIComponent(model) + ":generateContent",
                { contents: [{ role: "user", parts }], generationConfig }, signal, config, model);
            const output = (payload.candidates || []).flatMap(candidate => candidate.content?.parts || [])
                .find(part => !part.thought && part.inlineData?.data && part.inlineData.mimeType?.startsWith("image/"));
            if (!output) {
                const reason = payload.promptFeedback?.blockReason || payload.candidates?.[0]?.finishReason;
                throw Error(`Gemini 模型 ${model} 未返回成图${reason ? " · 接口结束原因 " + reason : ""}。`);
            }
            return Buffer.from(output.inlineData.data, "base64");
        }
        const format = { type: "image", mime_type: "image/png" };
        if (task.resolution && sizes.length > 1) format.image_size = task.resolution;
        const body = {
            model, input, store: false, response_format: format
        };
        if (task.geminiThinking) body.generation_config = { thinking_level: task.geminiThinking };
        const payload = await request("gemini", "/interactions", body, signal, config);
        const parts = (payload.steps || []).filter(step => step.type === "model_output").flatMap(step => step.content || []);
        const output = parts.find(part => part.type === "image" && part.data) || payload.output_image;
        if (!output?.data) {
            const detail = parts.filter(part => part.type === "text").map(part => part.text).join(" ").trim().slice(0, 260);
            throw Error(`Gemini 模型 ${model} 未返回成图${payload.status ? "（" + payload.status + "）" : ""}${detail ? "：" + detail : "。"}`);
        }
        return Buffer.from(output.data, "base64");
    }
    const defaultModel = provider === "openai" ? openaiImageModel(config) : config[provider]?.imageModel;
    const model = (provider === "openai" && task.openaiModel) || defaultModel;
    if (!model) throw Error("请先在「API 设置」里为该渠道填写出图模型。");
    if (provider === "openai" && model !== defaultModel && !Object.hasOwn(openaiImageCatalog, model)) {
        throw Error("不支持所选 OpenAI 图像模型。");
    }
    const params = { model, prompt, output_format: "png" };
    const size = String(task.size || "").trim().toLowerCase();
    const imageInfo = openaiImageCatalog[model];
    const [w, h] = size.split("x").map(Number);
    const validSize = /^\d+x\d+$/.test(size) && w > 0 && h > 0 && w % 16 === 0 && h % 16 === 0 &&
        Math.max(w,h) <= 3840 && Math.max(w,h) <= Math.min(w,h) * 3 && w*h >= 655360 && w*h <= 8294400;
    if (["1024x1024", "1536x1024", "1024x1536"].includes(size) ||
        (provider === "openai" && (imageInfo?.flexible || imageInfo?.extended) && validSize)) params.size = size;
    const quality = String((provider === "openai" && task.openaiQuality) || task.quality || "").trim().toLowerCase();
    const allowedQualities = imageInfo?.extended && provider === "openai" ? ["low","medium","high","xhigh","max"] : ["low","medium","high"];
    if (allowedQualities.includes(quality)) params.quality = quality;
    if (["transparent", "opaque"].includes(task.background)) params.background = task.background;
    let body = params;
    if (files.length) {
        body = new FormData();
        for (const [key, value] of Object.entries(params)) body.append(key, value);
        for (const file of files) {
            const mime = mimeTypes[path.extname(file).toLowerCase()];
            if (mime === "image/bmp") throw Error("OpenAI 图像 API 请选择 PNG 或 JPEG 参考图。");
            body.append("image[]", new Blob([await fs.readFile(file)], { type: mime }), path.basename(file));
        }
    }
    const payload = await request(provider, files.length ? "/images/edits" : "/images/generations", body, signal, config);
    if (!payload.data?.[0]?.b64_json) throw Error("图像 API 未返回 PNG Base64，请确认渠道和模型支持兼容图像接口。");
    return Buffer.from(payload.data[0].b64_json, "base64");
}

async function prepareGeminiUpscale() {
    const config = await settings();
    if (!config.gemini?.apiKey?.trim() && !process.env.GEMINI_API_KEY) {
        throw Error("4K 放大需要 Gemini API 密钥，请在桌面助手的「API 设置」中填写。");
    }
    return config;
}

async function upscaleGemini(png, config, signal) {
    if (png.length > 14 * 1024 * 1024) throw Error("该图片超过 Gemini 内联放大的 14 MB 限制。");
    const payload = await request("gemini", "/interactions", {
        model: "gemini-nano-banana-3",
        input: [{ type: "image", mime_type: "image/png", data: png.toString("base64") }],
        store: false,
        generation_config: { image_config: { task: "upscale" } },
        response_format: { type: "image", mime_type: "image/png", image_size: "4K" }
    }, signal, config);
    const parts = (payload.steps || []).filter(step => step.type === "model_output").flatMap(step => step.content || []);
    const output = parts.find(part => part.type === "image" && part.data);
    if (!output) throw Error("Gemini 未返回放大后的图片。");
    return Buffer.from(output.data, "base64");
}

async function listModels(provider, config, signal) {
    if (!isProvider(provider, config)) throw Error("未知 API 渠道。");
    if (provider === "gemini" && isGeminiAuthKey(config)) {
        const ids = new Set(), seen = new Set();
        let token;
        do {
            const page = await request(provider, "/models", undefined, signal, config, undefined, token);
            if (!Array.isArray(page.models)) throw Error("未收到 Gemini 原生模型列表，请检查 API 地址。");
            for (const model of page.models) {
                if (model.supportedGenerationMethods && !model.supportedGenerationMethods.includes("generateContent")) continue;
                if (typeof model.name === "string") ids.add(model.name.replace(/^models\//, ""));
            }
            token = page.nextPageToken;
            if (token && seen.has(token)) throw Error("Gemini 模型列表分页重复，请重试。");
            seen.add(token);
        } while (token);
        return [...ids].sort();
    }
    const payload = await request(provider, "/models", undefined, signal, config);
    if (!Array.isArray(payload.data)) throw Error("该渠道未返回兼容的模型列表。");
    return [...new Set(payload.data.map(item => item?.id).filter(id => typeof id === "string" && id.trim()))].sort();
}

module.exports = { serviceList, optimize, generate, listModels, imageCapabilities, prepareGeminiUpscale, upscaleGemini };
if (require.main === module && process.argv[2] === "--models") {
    (async () => {
        let input = "";
        process.stdin.setEncoding("utf8");
        for await (const chunk of process.stdin) input += chunk;
        try {
            const config = JSON.parse(input);
            const models = await listModels(process.argv[3], config, AbortSignal.timeout(25000));
            console.log(JSON.stringify({ models, publicList: grsPublicBase(process.argv[3], config) }));
        } catch (error) {
            console.log(JSON.stringify({ error: error.name === "TimeoutError" ? "检测超时，请检查网络或代理。" : error.message }));
        }
    })();
}
