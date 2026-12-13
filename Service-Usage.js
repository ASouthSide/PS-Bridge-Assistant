"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const {createHash} = require("node:crypto");
const gemini = require("./Gemini-Usage");
const base = path.join(process.env.LOCALAPPDATA || path.join(require("node:os").homedir(),"AppData","Local"),"PS-GPT-Bridge");
const cache = new Map(), errors = new Set(), headers = new Map();
const names = {codex:"GPT · Codex",geminiApp:"Gemini App",openai:"OpenAI API",gemini:"Gemini API",deepseek:"DeepSeek",grs:"GRS API",aji:"阿吉 AI",jimeng:"即梦官方 API",jimengWeb:"即梦网页端",jimengProxy:"即梦兼容 API",momo:"墨墨代理",custom:"自定义兼容 API"};
function ledger(id, account="") {
    const hash=createHash("sha256").update(id+"\n"+account).digest("hex").slice(0,24);
    return path.join(base,"service-"+hash+".jsonl");
}
function tokens(u={}) {
    const total=u?.total_tokens ?? u?.totalTokenCount;
    if(Number.isSafeInteger(total) && total>=0) return total;
    const input=u?.input_tokens ?? u?.prompt_tokens ?? u?.promptTokenCount;
    const output=u?.output_tokens ?? u?.completion_tokens ?? u?.candidatesTokenCount;
    return [input,output].every(n=>Number.isSafeInteger(n)&&n>=0) ? input+output : null;
}
async function record(id,usage,account="") {
    const file=ledger(id,account);
    try {
        await fs.mkdir(base,{recursive:true});
        await fs.appendFile(file,JSON.stringify({updatedAt:new Date().toISOString(),tokens:tokens(usage)})+"\n");
        cache.delete(file);
    } catch { errors.add(file); }
}
function capture(id,account,response) {
    const parts=[];
    for(const [key,label] of [["requests","请求"],["tokens","tokens"]]){
        const remaining=response.headers.get("x-ratelimit-remaining-"+key);
        const max=response.headers.get("x-ratelimit-limit-"+key);
        if(/^\d{1,16}$/.test(remaining)) parts.push(label+"剩余 "+remaining+(/^\d{1,16}$/.test(max)?"/"+max:""));
    }
    if(response.status===429) parts.push("已限流");
    const key=ledger(id,account);
    if(parts.length) headers.set(key,"上次响应 "+new Date().toLocaleTimeString("zh-CN")+" · "+parts.join(" · "));
    else headers.delete(key);
}
function month(date) { return date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0"); }
async function read(file) {
    if(errors.has(file)) throw Error("ledger");
    const stat=await fs.stat(file).catch(e=>{if(e.code!=="ENOENT") throw e;});
    if(!stat) return {};
    const now=month(new Date());
    const stamp=now+"/"+stat.size+"/"+stat.mtimeMs;
    if(cache.get(file)?.stamp===stamp) return cache.get(file);
    const item={stamp,total:0,current:0,tokens:0,reported:0};
    for(const line of (await fs.readFile(file,"utf8")).split("\n")){
        if(!line.trim()) continue;
        const row=JSON.parse(line);
        item.total++;
        if(month(new Date(row.updatedAt))===now) item.current++;
        if(Number.isFinite(row.tokens)){ item.tokens+=row.tokens; item.reported++; }
    }
    cache.set(file,item);
    return item;
}
async function local(name) {
    try { return JSON.parse((await fs.readFile(path.join(base,name),"utf8")).replace(/^\uFEFF/,"")); }
    catch { return {}; }
}
async function summary(services,config,identity,geminiUsage,force=false) {
    if(force) cache.clear();
    const limits=config.serviceDisplay||{};
    const codex=await local("codex-windows.json");
    const rows=[];
    for(const {id,name} of [{id:"codex"},{id:"geminiApp"},...services]){
        const account=identity(id,config);
        const entry={id,pinned:limits[id]?.pinned===true,name:name||names[id]||"自定义服务",quota:headers.get(ledger(id,account))||"平台额度未提供"};
        if(id==="codex" && Date.now()-codex.time<360000 && Array.isArray(codex.windows)){
            const windows=codex.windows.filter(w=>Number.isFinite(w.remainingPercent)&&(!w.resetsAt||w.resetsAt*1000>Date.now()));
            if(windows.length) entry.quota=windows.map(w=>(w.durationMinutes%1440===0?w.durationMinutes/1440+" 天":w.durationMinutes/60+" 小时")+"剩余 "+w.remainingPercent+"%").join(" · ");
        }
        if(id==="gemini" && Number.isFinite(geminiUsage.remaining)) entry.budget="本机预算剩余 $"+geminiUsage.remaining.toFixed(4);
        try {
            let files=[ledger(id,account)];
            if(id==="gemini"){
                if(geminiUsage.unavailable) throw Error("usage");
                const suffix=gemini.usageFile(base,config.gemini||{}).slice(-30);
                files=(await fs.readdir(base)).filter(f=>/^gemini-usage-\d{4}-\d\d-[a-f0-9]{24}\.jsonl$/.test(f)&&f.endsWith(suffix)).map(f=>path.join(base,f));
            }
            const sums={total:0,current:0,tokens:0,reported:0};
            for(const file of files){
                const counts=await read(file);
                for(const key of Object.keys(sums)) sums[key]+=counts[key]||0;
            }
            Object.assign(entry,sums);
            const totalCap=limits[id]?.totalCap;
            if(Number.isSafeInteger(totalCap) && totalCap>0) {
                entry.totalCap=totalCap;
                entry.totalLeft=Math.max(0,totalCap-entry.total);
            }
            const cap=limits[id]?.cap;
            if(Number.isSafeInteger(cap)&&cap>0){entry.cap=cap;entry.left=Math.max(0,cap-entry.current);}
        } catch { entry.unavailable=true; }
        require("./Quota").update(entry,account,config,force);
        rows.push(entry);
    }
    return rows;
}
module.exports={record,capture,summary,tokens};
