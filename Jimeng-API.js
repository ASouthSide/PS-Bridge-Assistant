"use strict";
const {createHash,createHmac} = require("node:crypto");
const {setTimeout:delay} = require("node:timers/promises");
const host="visual.volcengineapi.com";
const req_key="jimeng_t2i_v40";
const sha=s=>createHash("sha256").update(s).digest("hex");
const mac=(k,s)=>createHmac("sha256",k).update(s).digest();

async function call(action, input, auth, signal) {
    const date=new Date().toISOString().replace(/[-:]|\.\d{3}/g,"");
    const day=date.slice(0,8), scope=day+"/cn-north-1/cv/request";
    const body=JSON.stringify({req_key,...input}), hash=sha(body);
    const query="Action="+action+"&Version=2022-08-31";
    const headers={"content-type":"application/json",host,"x-content-sha256":hash,"x-date":date};
    const signed=Object.keys(headers).join(";");
    const lines=Object.entries(headers).map(([k,v])=>k+":"+v+"\n").join("");
    const canonical=["POST","/",query,lines,signed,hash].join("\n");
    const key=scope.split("/").reduce(mac,auth.secretKey.trim());
    const signature=mac(key,["HMAC-SHA256",date,scope,sha(canonical)].join("\n")).toString("hex");
    headers.authorization="HMAC-SHA256 Credential="+auth.accessKey.trim()+"/"+scope+", SignedHeaders="+signed+", Signature="+signature;
    const res=await fetch("https://"+host+"/?"+query,{method:"POST",headers,body,signal,redirect:"error"});
    const reply=await res.json().catch(()=>({}));
    if(!res.ok || reply.code!==10000 || !reply.data) {
        const code=String(reply.code || reply.ResponseMetadata?.Error?.Code || res.status).replace(/[^\w.-]/g,"").slice(0,48);
        throw Error("即梦官方 API 请求失败（"+code+"）。请检查密钥、视觉服务权限、输入和账户余额。");
    }
    return reply.data;
}
async function generate(auth,task,files,prompt,signal,progress) {
    if(!auth?.accessKey?.trim() || !auth.secretKey?.trim()) throw Error("请在即梦官方 API 设置填写 Access Key 和 Secret Key。");
    if(files.length) throw Error("即梦官方 4.0 需要 HTTPS 参考图网址。本地图层或文件请选择即梦网页端或兼容 API。");
    const urls=task.jimengUrls || [];
    if(!Array.isArray(urls) || urls.length>10 || urls.some(s=>{
        try {const u=new URL(s); return u.protocol!=="https:" || u.username || u.password || u.hash;}
        catch {return true;}
    })) throw Error("即梦支持最多 10 个 HTTPS 参考图网址。");
    const input={prompt,force_single:true};
    const edge=({"1K":1024,"2K":2048,"4K":4096})[task.resolution];
    if(edge) {
        if (!urls.length) input.size=edge*edge;
        else {
            const ratio=String(task.size || "").match(/^(\d+)\s*[:x×]\s*(\d+)$/i);
            const value=ratio ? Number(ratio[1])/Number(ratio[2]) : 1;
            const aspect=Number.isFinite(value) && value>=1/3 && value<=3 ? value : 1;
            input.width=Math.round(edge*Math.sqrt(aspect));
            input.height=Math.ceil(edge*edge/input.width);
        }
    }
    if(urls.length) input.image_urls=urls;
    const task_id=progress?.resumeId || (await call("CVSync2AsyncSubmitTask",input,auth,signal)).task_id;
    if(!task_id) throw Error("即梦没有返回任务编号，未自动重试。");
    await progress?.update("accepted",String(task_id));
    for (;;) {
        await delay(2500,undefined,{signal});
        const data=await call("CVSync2AsyncGetResult",{task_id,req_json:JSON.stringify({return_url:false})},auth,signal);
        if(["in_queue","generating"].includes(data.status)) continue;
        if(data.status!=="done") throw Error("即梦任务失效或未完成，未自动重试。");
        await progress?.update("downloading",String(task_id));
        if(data.binary_data_base64?.[0]) return Buffer.from(data.binary_data_base64[0],"base64");
        const url=new URL(data.image_urls?.[0] || "about:blank");
        if(url.protocol!=="https:" || url.username || url.password) throw Error("即梦未返回有效成图。");
        const image=await fetch(url,{signal,redirect:"error"});
        if(!image.ok || !/^image\/(png|jpeg)/i.test(image.headers.get("content-type")||"")) throw Error("即梦原图下载失败。");
        return Buffer.from(await image.arrayBuffer());
    }
}
module.exports={generate};
