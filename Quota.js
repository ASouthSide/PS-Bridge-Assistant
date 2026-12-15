"use strict";
// A missing limit is distinct from a zero balance. Never mirror a response body or key.
const cache = new Map();
function number(n) {
    if (typeof n === "string" && /^\d+(\.\d+)?$/.test(n)) n=Number(n);
    return Number.isFinite(n) && n>=0 ? n : null;
}
function parse(kind,reply) {
    if (kind==="deepseek" && Array.isArray(reply.balance_infos)) {
        const lines=reply.balance_infos.filter(x=>/^(CNY|USD)$/.test(x.currency)&&number(x.total_balance)!=null)
            .map(x=>x.currency+" "+number(x.total_balance));
        if (lines.length) return "可用余额 "+lines.join(" / ");
    }
    const data=reply?.data ?? reply;
    if (kind==="runninghub" && Number(reply.code)===0) {
        const parts=[];
        const money=number(data.remainMoney), coins=number(data.remainCoins), points=number(data.remainPoint);
        if (money!=null && /^(CNY|USD)$/.test(data.currency)) parts.push("余额 "+data.currency+" "+money);
        if (coins!=null) parts.push("RH 币 "+coins);
        if (points!=null) parts.push("积分 "+points);
        if (parts.length) return parts.join(" · ");
    }
    if (kind==="grs") {
        const n=number(data?.credits ?? data?.remainingCredits ?? data?.balance ?? data);
        if (n!=null) return "可用积分 "+n;
    }
    const total=number(data?.total_granted ?? data?.total_quota ?? data?.total);
    const left=number(data?.total_available ?? data?.remain_quota ?? data?.remaining ?? data?.balance);
    if(data?.unlimited_quota===true) return "平台未设上限";
    if(left!=null) return "平台剩余 "+left+(total==null?"":" / 总量 "+total);
    throw Error("format");
}
function endpoint(id,base,config) {
    if(id==="deepseek" && /^https:\/\/api\.deepseek\.com(\/v1)?\/?$/i.test(base))
        return ["deepseek","https://api.deepseek.com/user/balance","GET"];
    if(id==="grs" && /^https:\/\/(grsai\.dakka\.com\.cn|grsai\.com|grsai\.ai)(\/v1)?\/?$/i.test(base))
        return ["grs",new URL("/client/openapi/getAPIKeyCredits",base).href,"POST"];
    if(id==="runninghub" && /^https:\/\/(?:www\.)?runninghub\.(?:cn|ai)(?:\/openapi\/v2)?\/?$/i.test(base))
        return ["runninghub",new URL("/uc/openapi/accountStatus",base).href,"POST"];
    if((id==="aji" && /^https:\/\/ai\.ajiai\.top(\/v1)?\/?$/i.test(base)) || config.serviceDisplay?.[id]?.tokenQuota===true){
        if(["jimeng","jimengWeb","gemini","openai","codex","geminiApp"].includes(id))return;
        const u=new URL(base);
        if(u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash)
            return ["token",new URL("/api/usage/token/",u).href,"GET"];
    }
}
function update(row,account,config,force) {
    const [base,key]=account.split("\n");
    if(!base || !key || (row.id!=="runninghub" && !config[row.id]?.apiKey?.trim())) return;
    let api;
    try { api=endpoint(row.id,base,config); } catch { return; }
    if(!api) return;
    const [kind,url,method]=api;
    let state=cache.get(row.id);
    if(!state || state.account!==account || state.url!==url) {
        state={account,url,last:0};
        cache.set(row.id,state);
    }
    if(!state.pending && Date.now()-state.last>(force?3000:300000)) {
        state.pending=true;
        state.last=Date.now();
        const headers={Authorization:"Bearer "+key};
        if(method==="POST")headers["Content-Type"]="application/json";
        const body=method==="POST"?JSON.stringify(kind==="runninghub"?{apikey:key}:{}):undefined;
        fetch(url,{headers,method,body,redirect:"error",signal:AbortSignal.timeout(8000)})
            .then(async res=>{
                if(!res.ok) throw Error("HTTP "+res.status);
                state.text=parse(kind,await res.json());
                state.time=new Date().toLocaleTimeString("zh-CN",{hour12:false});
                state.error="";
            }).catch(e=>{state.error=/^HTTP \d{3}$/.test(e.message)?e.message:"未取得平台额度";})
            .finally(()=>{state.pending=false;});
    }
    row.quota=[state.text, state.time, state.pending?"刷新中…":state.error].filter(Boolean).join(" · ")||row.quota;
}
module.exports={update,parse,endpoint};
