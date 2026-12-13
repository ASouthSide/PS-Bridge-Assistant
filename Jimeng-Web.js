"use strict";
const path=require("node:path");
const fs=require("node:fs");
const {chromium}=require("./vendor/playwright-core");
const origin="https://jimeng.jianying.com";
const url=origin+"/ai-tool/generate?type=image";
const profile=path.join(process.env.LOCALAPPDATA,"PS-GPT-Bridge","JimengBrowser");
async function open(login) {
    const channel=fs.existsSync(path.join(process.env.ProgramFiles,"Google/Chrome/Application/chrome.exe"))?"chrome":"msedge";
    const ctx=await chromium.launchPersistentContext(profile,{channel,headless:!login,locale:"zh-CN",viewport:{width:1440,height:950},timeout:20000})
        .catch(()=>{throw Error("即梦独立浏览器启动失败。请关闭即梦登录窗口，确认已安装 Chrome 或 Edge。")});
    const page=ctx.pages()[0] || await ctx.newPage();
    page.setDefaultTimeout(12000);
    try {
        await page.goto(url,{waitUntil:"domcontentloaded",timeout:40000});
        return {ctx,page};
    } catch(e){await ctx.close();throw Error("即梦创作页加载失败，请检查网络。");}
}
const checkOrigin=page=>{if(new URL(page.url()).origin!==origin) throw Error("即梦网页地址已变化，已取消提交。");};
const loginHint="请在助手的 API 设置中选择即梦网页端，点击「登录即梦」，完成登录并关闭该浏览器窗口后重试。";
async function prepare(page) {
    checkOrigin(page);
    const editor=page.locator('[aria-label="提示词"][contenteditable=true]:visible');
    await editor.waitFor();
    if(await page.getByText(/^(登录|登录，开启创作)$/).first().isVisible()) throw Error(loginHint);
    if(!await page.getByText("图片生成",{exact:true}).first().isVisible()) throw Error("请在即梦登录窗口切换到图片生成。");
    const count=page.locator('[aria-label^="选择生成数量"]:visible').first();
    if(!/[:：]\s*1$/.test(await count.getAttribute("aria-label"))){
        await count.click();
        await page.getByText("1",{exact:true}).locator("visible=true").first().click();
    }
    await page.locator('[aria-label="选择生成数量: 1"]:visible').first().waitFor();
    const text=(await editor.innerText()).trim();
    if((text && !text.startsWith("上传参考图、输入文字")) || await page.locator('[class*="reference-item-"] img:visible').count())
        throw Error("即梦中有未提交的草稿，请在登录窗口处理后重试。");
    return editor;
}
async function generate(prompt,files,signal) {
    signal.throwIfAborted();
    const {ctx,page}=await open(false);
    const close=()=>ctx.close().catch(()=>{});
    signal.addEventListener("abort",close,{once:true});
    let submitted=false;
    try {
        signal.throwIfAborted();
        const editor=await prepare(page);
        checkOrigin(page);
        if(files.length) {
            const [chooser]=await Promise.all([page.waitForEvent("filechooser"),page.locator('[aria-label="上传参考"]:visible').first().click()]);
            checkOrigin(page);
            await chooser.setFiles(files);
            await page.waitForFunction(n=>[...document.querySelectorAll('[class*="reference-item-"] img')].filter(x=>x.offsetWidth && x.complete && x.naturalWidth).length===n,files.length,{timeout:60000});
        }
        await editor.click();
        await page.keyboard.insertText(prompt);
        const norm=s=>s.replace(/\s+/g,"");
        if(!norm(await editor.innerText()).includes(norm(prompt))) throw Error("即梦提示词未完整填入，已取消提交。");
        const existing=await page.evaluate(()=>Array.from(document.images,x=>x.currentSrc||x.src));
        checkOrigin(page);
        if(!await page.locator('[aria-label="选择生成数量: 1"]:visible').count()) throw Error("未确认单张生成，已取消。");
        signal.throwIfAborted();
        const send=page.locator('button[aria-label="生成"]:visible:enabled').last();
        await send.waitFor();
        submitted=true;
        await send.click();
        const item=await page.waitForFunction(({existing,prompt})=>{
            for(const img of document.images){
                if(!img.offsetWidth || !img.complete || Math.max(img.naturalWidth,img.naturalHeight)<512 ||
                    existing.includes(img.currentSrc||img.src) || img.closest('[class*="reference-"]'))continue;
                const card=img.closest('[class*="task-"],[class*="record-"],[class*="result-"],[class*="history-item"],[class*="creation-item"]');
                if(card && card.innerText.replace(/\s+/g,"").includes(prompt))return img;
            }
        },{existing,prompt:norm(prompt).slice(0,40)},{timeout:450000,polling:1200});
        checkOrigin(page);
        const data=await item.evaluate(async img=>{
            const source=img.currentSrc||img.src;
            if(!/^(https:|blob:)/.test(source)) throw Error();
            const response=await fetch(source,{credentials:"omit"});
            if(!response.ok) throw Error();
            const bmp=await createImageBitmap(await response.blob());
            const c=document.createElement("canvas");c.width=bmp.width;c.height=bmp.height;
            c.getContext("2d").drawImage(bmp,0,0);
            return c.toDataURL("image/png").split(",")[1];
        });
        return Buffer.from(data,"base64");
    } catch(e) {
        if(signal.aborted) throw signal.reason;
        if(submitted) throw Error("即梦网页可能已提交，未能确认匹配的成图。请在登录窗口查看记录，未自动重试。");
        if(e.message===loginHint || /^(请在即梦|即梦|未确认)/.test(e.message)) throw e;
        throw Error("未能确认即梦的登录、单张模式或参考图，未提交。请在登录窗口检查。");
    } finally {signal.removeEventListener("abort",close);await close();}
}
module.exports={generate,prepare,open};
if(require.main===module && process.argv[2]==="--login"){
    open(true).then(({ctx})=>ctx.waitForEvent("close",{timeout:0})).catch(()=>{process.exitCode=1});
}
