const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("Bridge-API.js","utf8");
const worker = fs.readFileSync("CodexWorker.js","utf8");
const token = "test-key";
const config = {deepseek:{apiKey:token,model:"test-model"},gemini:{apiKey:token,baseUrl:"https://generativelanguage.googleapis.com/v1"},
    runninghub:{apiKey:token,model:"qwen/test",chatModels:["qwen/alternate"]}};
const signal = new AbortController().signal;
const png = (width,height,size=24) => {
    const contents=Buffer.alloc(size);
    Buffer.from([137,80,78,71,13,10,26,10]).copy(contents);
    contents.write("IHDR",12,"ascii");
    contents.writeUInt32BE(width,16);
    contents.writeUInt32BE(height,20);
    return contents;
};
const stats=[];
const meter={capture(){},record:async(...args)=>{stats.push(args);}};
function setup(respond) {
    const module={exports:{}}, calls=[];
    vm.runInNewContext(source,{module,URL,Buffer,Blob,FormData,AbortSignal,process:{env:{}},
        require(id) {
            if(id==="node:fs/promises")return {readFile:async(_,encoding)=>encoding?JSON.stringify(config):png(10,10)};
            if(id==="node:timers/promises")return {setTimeout:async()=>{}};
            if(id==="./Service-Usage"||id==="./Gemini-Usage")return meter;
            return require(id);
        },
        fetch:async(url,init)=>{
            calls.push([String(url),init]);
            return respond(String(url),init);
        }
    });
    return {api:module.exports,calls};
}
async function checkUpscale() {
    const {api,calls}=setup((url,init)=>{
        if(url.endsWith("/upload/v1beta/files"))return new Response("",{headers:{"x-goog-upload-url":"https://generativelanguage.googleapis.com/upload/session?upload_id=fixture"}});
        if(url.includes("upload_id"))return Response.json({file:{name:"files/temp123"}});
        if(init.method==="DELETE")return new Response(null,{status:204});
        return Response.json({steps:[{type:"model_output",content:[{type:"image",data:png(8192,8192).toString("base64")}]}]});
    });
    assert.deepEqual(await api.upscaleGemini(png(4096,4096,15*1024*1024),config,signal,"8K"),png(8192,8192));
    const [url,request]=calls[2];
    assert.equal(url,"https://generativelanguage.googleapis.com/v1beta/interactions");
    assert.equal(request.headers["x-goog-api-key"],token);
    const body=JSON.parse(request.body);
    assert.equal(body.response_format.image_size,"8K");
    assert.equal(body.generation_config.image_config.task,"upscale");
    assert.equal(body.input[0].uri,"https://generativelanguage.googleapis.com/v1beta/files/temp123");
    assert.equal(calls[3][1].method,"DELETE");
    assert.equal(stats.at(-1)[2].imagePrice,"0.3402");
}
async function checkWorker() {
    let original=png(1024,1024), staged, requested=[];
    const sandbox={Buffer,path:require("node:path"),fs:{readFile:async()=>original,
        writeFile:async(_,data)=>{staged=data;},rename:async()=>{original=staged;}},
        runApi:async(_,fn)=>fn(signal),geminiResultPng:async data=>data,
        api:{upscaleGemini:async(input,_,signal,tier)=>{
            requested.push(tier);
            assert.equal(input.readUInt32BE(16),tier==="2K"?1024:2048);
            return tier==="2K"?png(2048,2048):png(8192,8192);
        }}};
    const execute=vm.runInNewContext(worker.slice(worker.indexOf("function pngDimensions("),worker.indexOf("async function geminiResultPng("))+
        "\nupscaleResult;",sandbox);
    assert.equal((await execute("fixture",{width:1024,height:1024},"8K",config,async()=>{})).width,8192);
    assert.deepEqual(requested,["2K","8K"]);
    original=png(1024,1024);
    sandbox.api.upscaleGemini=async()=>png(1024,1024);
    await assert.rejects(()=>execute("fixture",{width:1024,height:1024},"8K",config,async()=>{}),/中间图/);
    assert.equal(original.readUInt32BE(16),1024);
}
async function checkRunningHub() {
    const {api,calls}=setup((url,init)=>{
        if(url.endsWith("/accountStatus"))return Response.json({code:0,data:{remainMoney:"20"}});
        if(url.endsWith("/binary"))return Response.json({code:0,data:{download_url:"https://rh-images.xiaoyaoyou.com/reference.png"}});
        if(url.endsWith("/query"))return Response.json({status:"SUCCESS",results:[{outputType:"png",url:"https://rh-images.xiaoyaoyou.com/test.png"}]});
        if(url.endsWith("/chat/completions"))return Response.json({choices:[{message:{content:"测试提示词"}}]});
        if(url.endsWith("/test.png")) {
            assert.equal(init.headers,undefined);
            return new Response(png(2048,2048));
        }
        return Response.json({status:"RUNNING",taskId:"1234567890123456789"});
    });
    assert.equal((await api.listModels("runninghub",config,signal)).length,2);
    const task={provider:"runninghub",prompt:"fixture",resolution:"2K",size:"1536x1024"};
    assert.deepEqual(await api.generate(task,["reference.png"],signal),png(2048,2048));
    await api.generate(task,[],signal);
    const before=calls.length;
    await assert.rejects(api.generate(task,Array(15).fill("reference.png"),signal),/14/);
    assert.equal(calls.length,before);
    const phases=[],prior=stats.length;
    await api.generate(task,["reference.png"],signal,{resumeId:"1234567890123456789",counted:true,update:async s=>phases.push(s)});
    assert.deepEqual(phases,["accepted","downloading"]);
    assert.equal(stats.length,prior);
    assert.ok(calls.slice(before).every(([url])=>url.endsWith("/query")||url.endsWith("/test.png")));
    const image=calls.find(([url])=>url.endsWith("/image-to-image"));
    const body=JSON.parse(image[1].body);
    assert.equal(body.aspectRatio,"3:2");
    assert.equal(body.resolution,"2k");
    assert.deepEqual(body.imageUrls,["https://rh-images.xiaoyaoyou.com/reference.png"]);
    assert.ok(calls.some(([url])=>url.endsWith("/text-to-image")));
    assert.equal(await api.optimize("runninghub","fixture",[],signal),"测试提示词");
    assert.equal(calls.at(-1)[0],"https://llm.runninghub.cn/v1/chat/completions");
    await api.optimize("runninghub","fixture",[],signal,false,"","qwen/alternate");
    assert.equal(JSON.parse(calls.at(-1)[1].body).model,"qwen/alternate");
    const sent=calls.length;
    await assert.rejects(api.optimize("runninghub","fixture",[],signal,false,"","not-listed"),/重新检测模型/);
    assert.equal(calls.length,sent);
    assert.equal(require("../Quota").parse("runninghub",{code:0,data:{currency:"CNY",remainMoney:"0",remainPoint:10}}),"余额 CNY 0 · 积分 10");
}
async function checkDeepSeek(){
    const {api,calls}=setup((url,init)=>{
        assert.equal(url,"https://api.deepseek.com/chat/completions");
        const messages=JSON.parse(init.body).messages;
        assert.equal(messages[0].role,"system");
        assert.equal(messages[1].content[1].type,"image_url");
        return Response.json({choices:[{message:{content:"模拟回填"}}]});
    });
    assert.equal(await api.optimize("deepseek","半合成",["mock.png"],signal,true,"角色"),"模拟回填");
    assert.equal(calls.length,1);
    for(const code of ["ENOTFOUND","ECONNREFUSED","ECONNRESET","UND_ERR_SOCKET","UND_ERR_CONNECT_TIMEOUT","CERT_HAS_EXPIRED","private-value"]){
        const failed=setup(()=>{throw Object.assign(Error("private-value"),{cause:{code}})});
        await assert.rejects(failed.api.optimize("deepseek","半合成",["mock.png"],signal,true,"角色"),e=>
            e.message.includes("写词")&&!e.message.includes("private-value")&&
            (code==="private-value"||e.message.includes(code)));
        assert.equal(failed.calls.length,1);
    }
    console.log("PASS DeepSeek image prompt, offline route diagnostics, error redaction and no resubmission");
}
(async()=>{
    await checkDeepSeek();
    await checkUpscale();
    await checkWorker();
    await checkRunningHub();
    console.log("PASS 8K chain, large upload cleanup, original retention, RunningHub image and LLM routes, and quota");
})().catch(error=>{console.error(error);process.exitCode=1;});
