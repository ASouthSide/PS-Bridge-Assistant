"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { setGlobalProxyFromEnv } = require("node:http");
const { setTimeout: delay } = require("node:timers/promises");

const settingsPath = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
    "PS-GPT-Bridge", "api.json");
const defaults = {
    openai: { base: "https://api.openai.com/v1", model: "gpt-4.1-mini", key: "OPENAI_API_KEY" },
    deepseek: { base: "https://api.deepseek.com", model: "deepseek-flash", key: "DEEPSEEK_API_KEY" },
    gemini: { base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-4-hydrogen", key: "GEMINI_API_KEY" },
    custom: { key: "BRIDGE_CUSTOM_API_KEY" },
    grs: { key: "GRS_API_KEY" },
    aji: { base: "https://ai.ajiai.top/v1", key: "AJI_API_KEY" },
    runninghub: { base: "https://www.runninghub.cn", key: "RUNNINGHUB_API_KEY" },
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
            return { id, name: String(entry.displayName || (id === "runninghub" ? "RunningHub" : "")).slice(0, 48),
                image: id !== "deepseek" && (!custom || !!entry.imageModel?.trim()),
                chat: !["jimeng","jimengWeb"].includes(id) && (!custom || !!entry.model?.trim()) &&
                    (id !== "runninghub" || (!!entry.model?.trim() && runningHubChatAvailable(config))) };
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
const geminiOrigin = "https://generativelanguage.googleapis.com";
const upscalePrices = Object.freeze({ "2K": "0.0504", "4K": "0.113", "8K": "0.3402" });
const runningHubModels = Object.freeze({
    "rhart-image-n-g31-flash-official": "Nano Banana 2 · 官方稳定",
    "rhart-image-n-g31-flash": "Nano Banana 2 · 经济"
});
const defaultRunningHubModel = "rhart-image-n-g31-flash-official";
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

let vaultCache;
async function settings() {
    try {
        const raw = await fs.readFile(settingsPath,"utf8");
        const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
        if (process.platform !== "win32") return parsed;
        if (parsed.dpapiV1 && vaultCache?.sealed === parsed.dpapiV1) return vaultCache.config;
        const execFile = require("node:util").promisify(require("node:child_process").execFile);
        const executable = path.join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe");
        const app = path.join(__dirname,"PS Bridge.exe");
        const installed = require("node:fs").existsSync(app);
        const {stdout} = await execFile(installed ? app : executable,installed ? ["--worker-vault"] : ["-NoProfile","-NonInteractive","-WindowStyle","Hidden",
            "-ExecutionPolicy","RemoteSigned","-File",path.join(__dirname,"Vault.ps1"),"-ReadForWorker"],
            {windowsHide:true,timeout:15000,maxBuffer:4*1024*1024});
        const config = JSON.parse(stdout);
        if (parsed.dpapiV1 && await fs.readFile(settingsPath,"utf8")===raw)
            vaultCache={sealed:parsed.dpapiV1,config};
        return config;
    }
    catch (error) {
        if (error.code === "ENOENT" && error.path===settingsPath) return {};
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
function imageTierOptions(provider, model, config) {
    const tier = (value, label = value) => ({value,label});
    if (provider === "jimeng") return ["1K","2K","4K"].map(value => tier(value));
    if (provider === "runninghub" && Object.hasOwn(runningHubModels,model)) return ["1K","2K","4K"].map(value => tier(value));
    if (provider === "grs" && grsOfficialBase(config)) {
        const price = {"nano-banana-3":0.07, "nano-banana-2.1":0.06, "nano-banana-2":0.06, "nano-banana-pro":0.09}[model];
        if (price) return ["1K","2K","4K"].map(value => tier(value, value + " · 约 ¥" + price.toFixed(2) + "/次"));
    }
    if (provider !== "openai") return [];
    const specs = openaiImageCatalog[model];
    if (specs?.flexible || specs?.extended) return [tier("1K","1K · 1024×1024"),tier("2K","2K · 2048×2048"),tier("4K","4K · 3840×2160（实验性）")];
    if (specs || model === "gpt-image-1") return [tier("1K","1K · 1024×1024"),tier("1536x1024","1536×1024 · 横图"),tier("1024x1536","1024×1536 · 竖图")];
    return [];
}
function validateImageTier(task, provider, model, config) {
    if (task.resolution && !imageTierOptions(provider,model,config).some(option => option.value === task.resolution)) {
        throw Error("当前出图模型不支持所选分辨率，请重新选择。");
    }
}
function openaiTierSize(task) {
    if (task.resolution === "1K") return "1024x1024";
    if (task.resolution === "2K") return "2048x2048";
    if (task.resolution === "4K") return "3840x2160";
    return task.resolution || task.size;
}
function publicLanguageModels(config,services){
    const safe=id=>typeof id==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9._:/@+-]{0,159}$/.test(id)
        &&!/^((sk-|AIza|AQ\.|ghp_|github_pat_)|https?:)/i.test(id)&&!id.includes("..");
    return Object.fromEntries(services.filter(s=>s.chat).map(({id})=>{
        const entry=config[id]||{},fallback=entry.model||defaults[id]?.model;
        const detected=Array.isArray(entry.chatModels)?entry.chatModels:[];
        return [id,[...new Set([fallback,...detected].filter(safe))].slice(0,251)];
    }));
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
        const providers = Object.fromEntries(services.filter(entry => entry.image).map(({id}) => {
            const imageModel = id === "openai" ? openaiImageModel(config) : config[id]?.imageModel || (id === "runninghub" ? defaultRunningHubModel : "");
            const models = id === "openai" ? openaiCapabilities(config).models
                : id === "runninghub" ? Object.keys(runningHubModels).map(id => ({id})) : [];
            return [id,{ model:imageModel, options:imageTierOptions(id,imageModel,config),
                models:Object.fromEntries(models.map(({id:modelId}) => [modelId,imageTierOptions(id,modelId,config)])) }];
        }));
        return { services, serviceUsage, providers, languageModels:publicLanguageModels(config,services), gemini: { model, models, sizes: Object.keys(geminiModelInfo(model).prices) }, geminiApp: app, geminiUpscale4k: true, geminiUpscale8k: officialGemini(config), openai: openaiCapabilities(config),
            runninghub: {model: providers.runninghub?.model, models: Object.entries(runningHubModels).map(([id,name]) => ({id,name}))}, geminiApiUsage };
    } catch (_) {
        return { gemini: { sizes: [], models }, geminiApp: app, geminiUpscale4k: true, openai: openaiCapabilities({}), geminiApiUsage: { unavailable: true } };
    }
}

function isGeminiAuthKey(config) {
    const key = config.gemini?.apiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
    return !!key?.startsWith("AQ.");
}
function officialGemini(config) {
    try { return new URL(config.gemini?.baseUrl?.trim() || defaults.gemini.base).origin === geminiOrigin; }
    catch (_) { return false; }
}
function runningHubOrigin(base) {
    const url = new URL(base);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash ||
        !/^(?:www\.)?runninghub\.(?:cn|ai)$/i.test(url.hostname)) throw Error("RunningHub 请使用官方 runninghub.cn 或 runninghub.ai 地址。");
    return url.origin;
}
function runningHubChatAvailable(config) {
    try { return runningHubOrigin(config.runninghub?.baseUrl?.trim() || defaults.runninghub.base).endsWith(".cn"); }
    catch (_) { return false; }
}
function grsPublicBase(provider, config) {
    return provider === "grs" && /^https:\/\/grsai\.dakka\.com\.cn(?::443)?(?:\/v1)?\/*$/i.test(config.grs?.baseUrl?.trim() || "");
}

function grsOfficialBase(config) {
    return /^https:\/\/(?:grsai\.dakka\.com\.cn|grsaiapi\.com|api\.grsai\.com)(?::443)?(?:\/v1)?\/*$/i
        .test(config.grs?.baseUrl?.trim() || "");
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
function grsFailureHint(detail) {
    const message = [detail?.error, detail?.error?.message, detail?.message, detail?.msg, detail?.failure_reason]
        .filter(value => typeof value === "string").join(" ");
    if (/maintenan|维护/i.test(message)) {
        return "GRS 返回「该模型维护中」。请等待恢复，或在 API 设置中手动选择其他可用模型。";
    }
    if (/unavailable|不可用|已下架/i.test(message)) {
        return "GRS 报告模型暂不可用，请查看平台公告或手动选择其他模型。";
    }
    if (/base64|too many (?:reference )?images|(?:invalid|unsupported) (?:reference image|image format|image url|mime type)|参考图.{0,12}(?:过大|过多|无效|格式|上限)|(?:图片|图像)格式不支持/i.test(message)) {
        return "GRS 报告参考图格式、编码、大小或数量不合要求。";
    }
    if (/aspect.?ratio|image.?size|unsupported resolution|分辨率|宽高比/i.test(message)) {
        return "GRS 报告图像尺寸或宽高比不合要求。";
    }
    if (/no image (?:was )?(?:generated|returned)|image generation failed|未生成图片|未返回(?:图片|图像)|生成(?:图片|图像)失败/i.test(message)) {
        return "GRS 未生成或返回图片。接口响应未确认参考图参数有误。";
    }
    return "GRS 未提供可明确归类的失败原因。";
}

// Never put raw fetch messages, credentials or proxy URLs into the task log.
function connectionError(error, config, endpoint) {
    const cause = error?.cause || error;
    const hints = {
        ENOTFOUND:"域名解析失败，请检查服务或代理地址。",
        EAI_AGAIN:"DNS 暂时无法解析域名。",
        ECONNREFUSED:"连接被拒绝，请检查服务或代理端口。",
        ENETUNREACH:"网络不可达。", EHOSTUNREACH:"目标主机不可达。",
        ECONNRESET:"对端重置了连接。", EPIPE:"上传时连接中断。",
        UND_ERR_SOCKET:"连接意外断开。", UND_ERR_CONNECT_TIMEOUT:"连接超时。",
        ETIMEDOUT:"网络超时。", UND_ERR_HEADERS_TIMEOUT:"等待响应头超时。",
        CERT_HAS_EXPIRED:"TLS 证书已过期，请检查系统时间及证书。",
        UNABLE_TO_VERIFY_LEAF_SIGNATURE:"TLS 证书验证失败。",
        SELF_SIGNED_CERT_IN_CHAIN:"TLS 证书链中存在不受信任的证书。",
        ERR_TLS_CERT_ALTNAME_INVALID:"TLS 证书与服务地址不匹配。",
        UNABLE_TO_GET_ISSUER_CERT_LOCALLY:"无法验证 TLS 证书颁发机构。",
        ERR_INVALID_CHAR:"请求头无效，请检查密钥格式。"
    };
    const code = [cause?.code, ...(cause?.errors || []).map(e=>e?.code)]
        .find(c => typeof c === "string" && Object.hasOwn(hints,c));
    const route = config.proxy?.trim() ? "指定代理" :
        (process.env.https_proxy || process.env.HTTPS_PROXY ? "环境代理设置" : "直连");
    const operation = endpoint === "/chat/completions" ? "写词" : endpoint === "/models" ? "模型检测" : "请求";
    const detail = code ? hints[code] : "未收到 HTTP 响应，请检查网络和 API 地址。";
    return Error("无法连接 API（" + [operation,route,code].filter(Boolean).join(" · ") + "）。" + detail);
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
    const base = provider === "runninghub" ? runningHubOrigin(selectedBase)
        : provider === "grs" && grsOfficialBase(config) ? new URL(selectedBase).origin + "/v1" : nativeGemini ? selectedBase?.replace(/\/openai\/?$/, "") : selectedBase;
    let url;
    try {
        const llmBase = provider === "runninghub" && ["/chat/completions","/models"].includes(endpoint);
        url = new URL(llmBase ? "https://llm.runninghub.cn/v1" + endpoint
            : String(base).replace(/\/+$/, "") + endpoint);
    }
    catch (_) { throw Error("API 地址无效，请检查 API 设置。"); }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw Error("请填写不含密钥、查询参数和片段的 HTTPS API 基础地址。");
    if (provider === "gemini" && endpoint === "/interactions" && url.origin === geminiOrigin) url.pathname = "/v1beta/interactions";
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
    const resolution = body?.generationConfig?.imageConfig?.imageSize || body?.response_format?.image_size || body?.imageSize;
    const upsampling = body?.generation_config?.image_config?.task === "upscale";
    if (body !== undefined && !(body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(body);
    }
    let response;
    try { response = await fetch(url, { method: body === undefined ? "GET" : "POST", headers, body, signal, redirect: "error" }); }
    catch (error) {
        if (signal?.aborted) throw signal.reason;
        throw connectionError(error,config,endpoint);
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
        if (provider === "grs" && endpoint === "/api/generate" && response.status === 400) {
            const detail = await response.json().catch(() => ({}));
            const images = JSON.parse(body).images || [];
            const summary = `${images.length} 张参考图${resolution ? " · " + resolution : ""}`;
            throw Error(`GRS 出图返回 HTTP 400（${model} · ${summary}）。${grsFailureHint(detail)}`);
        }
        throw Error(`${provider} API 返回 HTTP ${response.status}${requestId ? " · 请求编号 " + requestId : ""}。${guidance[response.status] || "请检查 API 地址和请求参数。"}`);
    }
    const payload = await response.json();
    if(provider!=="gemini" && (provider!=="runninghub" || endpoint==="/chat/completions") && body!==undefined && !payload?.error)
        await meter.record(provider,payload?.usage||payload?.usageMetadata,identity(provider,config));
    if (provider === "gemini" && body !== undefined) {
        const modelId = String(model || "").replace(/^models\//, "").replace(/-preview$/, "");
        const image = nativeGemini && Boolean(payload.output_image?.data ||
            payload.candidates?.some(c => c.content?.parts?.some(p => !p.thought && p.inlineData?.mimeType?.startsWith("image/"))) ||
            payload.steps?.some(step => step.type === "model_output" && step.content?.some(p => p.type === "image" && p.data)) ||
            payload.outputs?.some(p => p.type === "image" && p.data));
        const prices = geminiModelInfo(modelId).prices;
        const tier = resolution || (Object.keys(prices).length === 1 ? "1K" : null);
        await geminiMeter.record(usageDirectory, overrides, {
            model: modelId, usage: payload.usage || payload.usageMetadata, image,
            imagePrice: upsampling ? upscalePrices[tier] : prices[tier], official: url.origin === geminiOrigin
        });
    }
    return payload;
}

async function optimize(provider, prompt, files, signal, separateInstruction = false, roleName = "", selectedModel = "") {
    const config = await settings();
    if (provider === "runninghub" && !runningHubChatAvailable(config)) throw Error("RunningHub 提示词优化目前使用国内站 LLM 接口。");
    if(selectedModel&&!publicLanguageModels(config,serviceList(config))[provider]?.includes(selectedModel))
        throw Error("该语言模型已不在当前渠道的已保存列表，请重新检测模型。");
    const model = selectedModel || config[provider]?.model || defaults[provider]?.model;
    if (!model) throw Error("请先填写自定义 API 的模型名称。");
    if (separateInstruction && files.length !== 1) throw Error("写提示词需要一张图片。");
    const base = config[provider]?.baseUrl?.trim() || defaults[provider]?.base || "";
    if (separateInstruction && provider === "deepseek" && /^https:\/\/api\.deepseek\.com(?::443)?(?:\/|$)/i.test(base) && model === "deepseek-v4-pro") {
        throw Error("当前 DeepSeek V4 Pro 不读取图片。请在 API 设置中选择支持读图的 deepseek-flash。");
    }
    const useNative = provider === "gemini" && isGeminiAuthKey(config);
    const textInput = separateInstruction ? roleName : prompt;
    const content = textInput ? [useNative ? {text:textInput} : {type:"text",text:textInput}] : [];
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
        const body = {contents:[{role:"user",parts:content}]};
        if (separateInstruction) body.systemInstruction = {parts:[{text:prompt}]};
        const reply = await request(provider,"/models/" + encodeURIComponent(id) + ":generateContent",body,signal,config,id);
        const text = reply.candidates?.[0]?.content?.parts?.filter(p => !p.thought && p.text)
            .map(p => p.text).join("\n").trim();
        if (!text) throw Error("Gemini 未返回优化提示词，请检查模型是否支持当前输入。");
        return text;
    }
    const messages = [{role:"user",content:files.length ? content : prompt}];
    if (separateInstruction) messages.unshift({role:"system",content:prompt});
    const payload = await request(provider,"/chat/completions",{model,messages},signal,config);
    const result = payload.choices?.[0]?.message?.content;
    if (typeof result !== "string" || !result.trim()) throw Error("API 未返回可用的优化提示词。");
    return result.trim();
}

async function generateGrsBanana(task, files, model, prompt, config, signal) {
    const supportedRatios = ["1:1","2:3","3:2","3:4","4:3","4:5","5:4","9:16","16:9","21:9"];
    const size = String(task.size || "").trim();
    const dimensions = size.match(/^(\d+)[x×:](\d+)$/i);
    const aspectRatio = dimensions && +dimensions[1] > 0 && +dimensions[2] > 0
        ? supportedRatios.find(ratio => {
            const [width, height] = ratio.split(":").map(Number);
            return width * Number(dimensions[2]) === height * Number(dimensions[1]);
        }) || "auto" : "auto";
    const images = [];
    for (const file of files) {
        const mime = mimeTypes[path.extname(file).toLowerCase()];
        if (!["image/png","image/jpeg"].includes(mime)) throw Error("GRS Nano Banana 参考图请使用 PNG 或 JPEG。");
        const data = await fs.readFile(file);
        images.push(`data:${mime};base64,${data.toString("base64")}`);
    }
    const body = {model, prompt, images, aspectRatio, replyType:"json"};
    if (model === "nano-banana-3") {
        body.imageSize = /^(1K|2K|4K)$/.test(task.resolution) ? task.resolution : "1K";
        if (aspectRatio === "auto") {
            const documentRatio = Number(task.documentWidth) / Number(task.documentHeight);
            const targetRatio = Number.isFinite(documentRatio) && documentRatio > 0 ? documentRatio : 1;
            const distance = ratio => {
                const [width, height] = ratio.split(":").map(Number);
                return Math.abs(Math.log((width / height) / targetRatio));
            };
            body.aspectRatio = supportedRatios.reduce((best, ratio) =>
                distance(ratio) < distance(best) ? ratio : best, "1:1");
        }
    } else if (/^nano-banana-(?:pro|2|2\.1)$/.test(model) && /^(1K|2K|4K)$/.test(task.resolution)) {
        body.imageSize = task.resolution;
    }
    const payload = await request("grs", "/api/generate", body, signal, config);
    if (payload?.status === "failed" || payload?.error) throw Error(`GRS 模型 ${model} 报告生成失败。${grsFailureHint(payload)}`);
    const result = payload?.results?.[0]?.url;
    let download;
    try { download = new URL(result); } catch (_) { throw Error(`GRS 模型 ${model} 未返回可下载的图片。`); }
    if (download.protocol !== "https:" || download.username || download.password || download.port ||
        !/(?:^|\.)(?:aitohumanize\.com|grsai\.com|grsai\.ai|grsaiapi\.com|dakka\.com\.cn)$/i.test(download.hostname)) {
        throw Error("GRS 返回了无法识别的图片下载域名。");
    }
    const response = await fetch(download, { signal, redirect:"error" });
    if (!response.ok) throw Error(`GRS 成图下载失败（HTTP ${response.status}）。`);
    const type = response.headers.get("content-type") || "";
    if (type && !/^(image\/|application\/octet-stream)/i.test(type)) throw Error("GRS 下载结果不是图片。");
    return Buffer.from(await response.arrayBuffer());
}

async function generateRunningHub(task, files, prompt, config, signal, progress) {
    const model = task.runningHubModel || config.runninghub?.imageModel || defaultRunningHubModel;
    if (!Object.hasOwn(runningHubModels,model)) throw Error("请选择插件支持的 RunningHub 出图模型。");
    validateImageTier(task,"runninghub",model,config);
    if (files.length > 14) throw Error("RunningHub Nano Banana 2 最多支持 14 张参考图。");
    let reply;
    if (progress?.resumeId) {
        reply={taskId:progress.resumeId,status:"QUEUED"};
    } else {
    await progress?.update("uploading");
    const body = {prompt,resolution:(task.resolution || "1K").toLowerCase()};
    const ratio = String(task.size || "").replace("×",":").replace("x",":");
    const [width,height] = ratio.split(":").map(Number);
    const ratios = ["1:1","2:3","3:2","3:4","4:3","4:5","5:4","9:16","16:9","21:9"];
    const matched = ratios.find(item => {
        const [w,h] = item.split(":").map(Number);
        return width > 0 && height > 0 && width*h === height*w;
    });
    if (matched) body.aspectRatio = matched;
    if (files.length) {
        body.imageUrls = [];
        for (const file of files) {
            const mime = mimeTypes[path.extname(file).toLowerCase()];
            if (!["image/png","image/jpeg"].includes(mime)) throw Error("RunningHub 参考图请使用 PNG 或 JPEG。");
            const form = new FormData();
            form.append("file", new Blob([await fs.readFile(file)], {type:mime}), path.basename(file));
            const reply = await request("runninghub","/openapi/v2/media/upload/binary",form,signal,config);
            if (![0,200].includes(Number(reply.code)) || !/^https:\/\//i.test(reply.data?.download_url || ""))
                throw Error("RunningHub 未返回可用的参考图链接。请检查密钥权限和图片大小。");
            body.imageUrls.push(reply.data.download_url);
        }
    }
    const mode = files.length ? "image-to-image" : "text-to-image";
    reply = await request("runninghub",`/openapi/v2/${model}/${mode}`,body,signal,config);
    }
    const taskId = reply.taskId;
    if (typeof taskId !== "string" || !/^\d{1,32}$/.test(taskId)) {
        const code = String(reply.errorCode || reply.code || "");
        throw Error("RunningHub 未接受任务，请检查企业级共享密钥、余额和模型权限。" +
            (/^[A-Z0-9_]{1,48}$/.test(code) ? " 错误码 " + code + "。" : ""));
    }
    await progress?.update("accepted",taskId);
    while (["QUEUED","RUNNING","PENDING","CREATE"].includes(reply.status)) {
        await delay(2250,undefined,{signal});
        reply = await request("runninghub","/openapi/v2/query",{taskId},signal,config);
    }
    if (reply.status !== "SUCCESS") {
        const code = String(reply.errorCode || reply.code || "");
        throw Error("RunningHub 出图失败（任务 " + taskId + "）。" +
            (/^[A-Z0-9_]{1,48}$/.test(code) ? "错误码 " + code + "。" : "请在 RunningHub 任务与账单中查看详情。"));
    }
    await progress?.update("downloading",taskId);
    if (!progress?.counted) {
        await meter.record("runninghub",reply.usage,identity("runninghub",config));
        await progress?.update("downloading",taskId,true);
    }
    const result = reply.results?.find(item => /^(image|png|jpe?g)$/i.test(item.outputType || "") ||
        /\.(png|jpe?g)(?:[?#]|$)/i.test(item.url || ""));
    let url;
    try { url = new URL(result?.url); } catch (_) { throw Error("RunningHub 没有返回可下载的图片。"); }
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !/^(?:(?:[a-z0-9-]+\.)*runninghub\.(?:cn|ai)|rh-images\.xiaoyaoyou\.com|rh-images(?:-switch)?-1252422369\.cos\.[a-z0-9-]+\.myqcloud\.com)$/i.test(url.hostname)) {
        throw Error("RunningHub 返回了无法识别的图片下载域名。");
    }
    const response = await fetch(url,{signal,redirect:"error"});
    if (!response.ok) throw Error(`RunningHub 下载成图失败（HTTP ${response.status}）。`);
    const output = Buffer.from(await response.arrayBuffer());
    if (!output.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) &&
        !(output[0] === 0xff && output[1] === 0xd8)) throw Error("RunningHub 下载结果不是 PNG 或 JPEG。");
    return output;
}

async function generate(task, files, signal, progress) {
    const config = await settings();
    const provider = task.provider || "openai";
    if (!isProvider(provider,config)) throw Error("该出图服务不可用。");
    const prompt = [task.prompt, task.size && "Target ratio: " + task.size,
        task.quality && "Quality preference: " + task.quality,
        task.background && "Background: " + task.background].filter(Boolean).join("\n");
    if (provider === "runninghub") return generateRunningHub(task,files,prompt,config,signal,progress);
    if (provider === "jimeng" || provider === "jimengWeb") {
        validateImageTier(task,provider,"",config);
        let output;
        if (provider === "jimeng") {
            configureProxy(config);
            const entry = config.jimeng || {};
            output = await require("./Jimeng-API").generate({accessKey:entry.apiKey,secretKey:entry.secretKey},task,files,prompt,signal,progress);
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
    validateImageTier(task,provider,model,config);
    if (provider === "grs" && grsOfficialBase(config) && /^nano-banana(?:-[a-z0-9.-]+)?$/i.test(model)) {
        return generateGrsBanana(task, files, model, prompt, config, signal);
    }
    if (provider === "openai" && model !== defaultModel && !Object.hasOwn(openaiImageCatalog, model)) {
        throw Error("不支持所选 OpenAI 图像模型。");
    }
    const params = { model, prompt, output_format: "png" };
    const size = String((provider === "openai" ? openaiTierSize(task) : task.size) || "").trim().toLowerCase();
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

async function prepareGeminiUpscale(target = "4K") {
    const config = await settings();
    if (!config.gemini?.apiKey?.trim() && !process.env.GEMINI_API_KEY) {
        throw Error(target + " 放大需要 Gemini API 密钥，请在桌面助手的「API 设置」中填写。");
    }
    if (target === "8K" && !officialGemini(config)) throw Error("8K 放大需要 Google 官方 Gemini API 地址。");
    return config;
}

async function uploadGeminiUpscaleSource(png, config, signal) {
    if (!officialGemini(config)) throw Error("图片超过 14 MB，上传大图需要 Google 官方 Gemini API 地址。");
    configureProxy(config);
    const headers = { "x-goog-api-key": config.gemini?.apiKey?.trim() || process.env.GEMINI_API_KEY };
    const start = await fetch(geminiOrigin + "/upload/v1beta/files", {
        method: "POST", redirect: "error", signal,
        headers: { ...headers, "Content-Type": "application/json", "X-Goog-Upload-Protocol": "resumable",
            "X-Goog-Upload-Command": "start", "X-Goog-Upload-Header-Content-Length": String(png.length),
            "X-Goog-Upload-Header-Content-Type": "image/png" },
        body: JSON.stringify({ file: { display_name: "PS Bridge upscale source" } })
    });
    if (!start.ok || !start.headers.get("x-goog-upload-url")) throw Error(`Gemini 未建立大图上传会话（HTTP ${start.status}）。`);
    const url = new URL(start.headers.get("x-goog-upload-url"));
    if (url.origin !== geminiOrigin || url.username || url.password) throw Error("Gemini 返回了无效的上传地址。");
    const upload = await fetch(url, {
        method: "POST", redirect: "error", signal, body: png,
        headers: { "Content-Length": String(png.length), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" }
    });
    if (!upload.ok) throw Error(`Gemini 大图上传失败（HTTP ${upload.status}）。`);
    const {file} = await upload.json();
    if (!/^files\/[a-z0-9_-]+$/i.test(file?.name)) throw Error("Gemini 未返回可用的上传文件编号。");
    return { uri: geminiOrigin + "/v1beta/" + file.name, headers };
}

async function upscaleGemini(png, config, signal, target = "4K") {
    if (!Object.hasOwn(upscalePrices, target)) throw Error("Gemini 放大档位无效。");
    let uploaded;
    try {
        if (png.length > 14 * 1024 * 1024) uploaded = await uploadGeminiUpscaleSource(png, config, signal);
        const source = uploaded ? { uri: uploaded.uri } : { data: png.toString("base64") };
        const payload = await request("gemini", "/interactions", {
            model: "gemini-nano-banana-3",
            input: [{ type: "image", mime_type: "image/png", ...source }],
            store: false,
            generation_config: { image_config: { task: "upscale" } },
            response_format: { type: "image", mime_type: "image/png", image_size: target }
        }, signal, config);
        const parts = (payload.steps || []).filter(step => step.type === "model_output").flatMap(step => step.content || []);
        const output = [payload.output_image, ...parts, ...(payload.outputs || [])].find(part => part?.data && (!part.type || part.type === "image"));
        if (!output) throw Error("Gemini 未返回放大后的图片。");
        return Buffer.from(output.data, "base64");
    } finally {
        if (uploaded) {
            await fetch(uploaded.uri, { method: "DELETE", headers: uploaded.headers,
                redirect: "error", signal: AbortSignal.timeout(8000) }).catch(() => {});
        }
    }
}

async function listModels(provider, config, signal) {
    if (!isProvider(provider, config)) throw Error("未知 API 渠道。");
    if (provider === "runninghub") {
        const apiKey = config.runninghub?.apiKey?.trim() || process.env.RUNNINGHUB_API_KEY;
        const account = await request(provider,"/uc/openapi/accountStatus",{apikey:apiKey},signal,config);
        if (Number(account.code) !== 0 || !account.data) throw Error("RunningHub 未验证账户，请检查专用密钥及所选站点。");
        return Object.keys(runningHubModels);
    }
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

module.exports = { probe: async provider => listModels(provider,await settings(),AbortSignal.timeout(25000)), serviceList, optimize, generate, listModels, imageCapabilities, prepareGeminiUpscale, upscaleGemini };
if (require.main === module && process.argv[2] === "--models") {
    (async () => {
        let input = "";
        process.stdin.setEncoding("utf8");
        for await (const chunk of process.stdin) input += chunk;
        try {
            const config = JSON.parse(input);
            const provider = process.argv[3];
            const models = await listModels(provider, config, AbortSignal.timeout(25000));
            let chatModels;
            if (provider === "runninghub" && runningHubChatAvailable(config)) {
                const reply = await request(provider,"/models",undefined,AbortSignal.timeout(8000),config).catch(()=>null);
                chatModels = Array.isArray(reply?.data) ? reply.data.map(item=>item?.id).filter(id=>typeof id === "string" && id.trim()) : [];
            }
            console.log(JSON.stringify({ models, chatModels, publicList: grsPublicBase(provider, config) }));
        } catch (error) {
            console.log(JSON.stringify({ error: error.name === "TimeoutError" ? "检测超时，请检查网络或代理。" : error.message }));
        }
    })();
}
