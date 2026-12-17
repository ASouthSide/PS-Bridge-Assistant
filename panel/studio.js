// CEP UI. All user strings, including provider replies, enter the DOM as text.
(() => {
"use strict";
const box=$("studioBody"), dlg=$("studioDialog"), P=PSPixels;
const data=readPreference("ps-gpt-studio-1",{}), save=()=>preferences.setItem("ps-gpt-studio-1",JSON.stringify(data));
const url=f=>node.require("url").pathToFileURL(f).href, file=(j,n)=>path.join(j.nativePath,n);
const note=t=>$("studioNote").textContent=t, fail=e=>dlg.open?note(e.message):show(e.message);
const guarded=f=>async(...args)=>{try{return await f(...args)}catch(e){fail(e)}};
function el(parent,tag,text,cls){
    const e=document.createElement(tag); if(cls)e.className=cls;
    if(text!=null)e.textContent=text; if(parent)parent.append(e);return e;
}
const row=(parent=box)=>el(parent,"div","","tools"), line=(text,parent=box)=>el(parent,"p",text);
function button(parent,text,f,cls){
    const b=el(parent,"button",text,cls); b.type="button";
    b.onclick=guarded(async()=>{if(b.disabled)return;b.disabled=true;try{await f(b)}finally{b.disabled=false}});return b;
}
function input(parent,placeholder,value="",type="text"){
    const e=el(parent,"input");Object.assign(e,{type,value,placeholder});e.setAttribute("aria-label",placeholder);return e;
}
function check(parent,label,on=false){
    const l=el(parent,"label"),e=input(l,label,"","checkbox");l.append(document.createTextNode(label));e.checked=on;return e;
}
function choice(parent,items,value){
    const e=el(parent,"select");for(const x of items)e.add(Array.isArray(x)?new Option(x[1],x[0]):new Option(x,x));
    if(value!=null)e.value=value;return e;
}
function slider(parent,name,val,max=100,min=0){
    const l=el(parent,"label",name),i=input(l,name,val,"range"),n=el(l,"span",val);
    i.min=min;i.max=max;i.value=val;i.addEventListener("input",()=>n.textContent=i.value);return i;
}
function open(title){
    $("studioTitle").textContent=title;box.replaceChildren();note("");if(!dlg.open)dlg.showModal();dlg.scrollTop=0;
}
function close(){dlg.close()}
$("studioClose").onclick=close;
const canvas=(w,h,parent=null)=>{const c=el(parent,"canvas");c.width=w;c.height=h;return c};
function point(c,e){const r=c.getBoundingClientRect();return [Math.max(0,Math.min(c.width-1,Math.floor((e.clientX-r.left)*c.width/r.width))),Math.max(0,Math.min(c.height-1,Math.floor((e.clientY-r.top)*c.height/r.height)))]}
const png=async(c,p)=>disk.writeFileSync(p,new Uint8Array(await (await canvasPng(c)).arrayBuffer()));
const imgPick=()=>fs.getFileForOpening({types:["png","jpg","jpeg","bmp"]});
const prefs="pad shrink feather depth copies avoid project budget locked editableTone protectSkin".split(" ");
for(const id of prefs){
    const e=$(id),k=e.type==="checkbox"?"checked":"value";if(data[id]!=null)e[k]=data[id];
    e.addEventListener("change",()=>{data[id]=e[k];save()});
}
const region=()=>Object.fromEntries(["pad","shrink","feather"].map(id=>[id,Math.min(+$(id).max,Math.max(0,Math.round(+$(id).value)||0))]));
const memo=f=>(data.refs||(data.refs={}))[f]|| (data.refs[f]={marks:[]});
function addRef(f){
    if(running||!/\.(png|jpe?g|bmp)$/i.test(f)||!disk.statSync(f).isFile())throw Error("请在空闲时添加本地 PNG、JPEG 或 BMP。");
    references.push(f);$("sourceLocal").checked=true;updateSourceControls();renderReferences();saveDraft();
}
for (const id of ["references","generate"]){
    $(id).addEventListener("dragover",e=>{if(e.dataTransfer.types.includes("Files"))e.preventDefault()});
    $(id).addEventListener("drop",guarded(e=>{e.preventDefault();for(const f of e.dataTransfer.files)addRef(f.path)}));
}
document.addEventListener("paste",guarded(async e=>{
    const image=Array.from(e.clipboardData.files).find(f=>f.type.startsWith("image/"));
    if(!image||dlg.open||running)return;e.preventDefault();
    if(image.path)return addRef(image.path);
    const root=await getFolder(),f=file(root,"clipboard-"+newTaskId()+".png");
    const bmp=await createImageBitmap(image),c=canvas(bmp.width,bmp.height);c.getContext("2d").drawImage(bmp,0,0);bmp.close();
    await png(c,f);addRef(f);
}));
function drawMarks(c,im,marks){
    const ctx=c.getContext("2d"),u=Math.max(1,c.width/400);
    ctx.clearRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);
    ctx.strokeStyle=ctx.fillStyle="#fb344d";ctx.lineWidth=2*u;ctx.font="bold "+14*u+"px sans-serif";
    marks.forEach(({a,b,tool},i)=>{
        const [x,y]=a,[r,s]=b;
        if(tool==="框")ctx.strokeRect(x,y,r-x,s-y);
        if(tool==="箭头"){
            const t=Math.atan2(s-y,r-x);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(r,s);
            for(const m of [-.45,.45]){ctx.moveTo(r,s);ctx.lineTo(r-12*u*Math.cos(t+m),s-12*u*Math.sin(t+m))}ctx.stroke();
        }
        ctx.fillStyle="#e72339";ctx.beginPath();ctx.arc(x,y,10*u,0,7);ctx.fill();
        ctx.fillStyle="white";ctx.textAlign="center";ctx.fillText(i+1,x,y+5*u);
    });
}
async function annotate(f){
    const im=await loadLocalImage(f),m=memo(f);open("标注副本 · 原图保持不变");
    m.width=im.naturalWidth;
    const c=canvas(im.naturalWidth,im.naturalHeight,box),r=row(),tool=choice(r,["箭头","框","编号"]);
    const desc=input(r,"先写本条要求，再拖动");
    const list=el(box,"div");
    const render=()=>{drawMarks(c,im,m.marks);list.replaceChildren();m.marks.forEach((x,i)=>line((i+1)+" · "+x.text,list));save()};
    let a;c.onpointerdown=e=>{a=point(c,e);c.setPointerCapture(e.pointerId)};
    c.onpointerup=e=>{if(!a)return;if(!desc.value.trim())return note("请先填写标注要求");
        m.marks.push({a,b:point(c,e),tool:tool.value,text:desc.value.trim()});desc.value="";a=null;note("");render()};
    button(r,"撤销",()=>{m.marks.pop();render()});render();
}
function referenceRow(li,f,i){
    li.style.flexWrap="wrap";const r=row(li),m=memo(f);
    const use=choice(r,["参考","人物","服装","光线","构图"],m.use||"参考");
    use.onchange=()=>{m.use=use.value;save()};
    button(r,"标注",()=>annotate(f));button(r,"替换",async()=>{const a=await imgPick();if(a&&!running){references[i]=a.nativePath;renderReferences();saveDraft()}});
    for(const d of [-1,1])if(references[i+d])button(r,d<0?"↑":"↓",()=>{references.splice(i+d,0,...references.splice(i,1));renderReferences();saveDraft()});
    if(running)for(const child of r.children)child.disabled=true;
}
function composition(){
    return [$("depth").value,$("copies").value?"数量 "+$("copies").value:"",$("avoid").value?"禁止遮挡 "+$("avoid").value:""].filter(Boolean).join("，");
}
function modelOf(provider,opt=false){
    return opt?"已配置的优化模型":provider==="gemini"?$("geminiModel").value:["codex","runninghub","openai"].includes(provider)?$("additionalModel").value:"";
}
async function prepare({job,images,referenceFiles,attachments,provider,bridge,optimizing,action,characterWriting,prompt,batch,kind,jimengUrls}){
    const count=optimizing?1:+$("count").value, cap=bridge.imageCapabilities||{};
    if(![1,2,4].includes(count))throw Error("请选择 1、2 或 4 张。");
    const firstCheck=P.limit(provider,images.length,0,optimizing);if(firstCheck)throw Error(firstCheck);
    if(!bridge.studio&&(count>1||batch||characterWriting&&composition()))throw Error("请先更新并重启桥接助手。");
    const directions=[],facts=[];let bytes=0;
    for(const [i,im] of images.entries()){
        let f=file(job,im.file),image=await loadLocalImage(f);
        if(im.kind==="本地参考图"){
            const opt=memo(referenceFiles[i-images.length+referenceFiles.length]);
            im.label+=" · "+(opt.use||"参考");
            if(opt.use&&opt.use!=="参考")directions.push("图"+(i+1)+"参考"+opt.use);
            if(opt.marks.length){
                const c=canvas(image.naturalWidth,image.naturalHeight);
                const factor=image.naturalWidth/Math.max(1,opt.width||image.naturalWidth);
                drawMarks(c,image,opt.marks.map(mark=>({...mark,a:mark.a.map(v=>v*factor),b:mark.b.map(v=>v*factor)})));const name="attachment-"+(attachments.indexOf(im.file)+1)+".png";
                const dest=file(job,name);await png(c,dest);
                if(dest!==f)disk.unlinkSync(f);
                attachments[attachments.indexOf(im.file)]=name;im.file=name;f=dest;
                im.label+=" · 提交标注版";directions.push("图"+(i+1)+"（成图去除标记）"+opt.marks.map((x,n)=>" #"+(n+1)+" "+x.text).join("；"));
            }
        }
        const size=disk.statSync(f).size;bytes+=size;
        if(!size||size>20*1048576)throw Error("第 "+(i+1)+" 张文件为空或超过 20 MB。");
        if(!["codex","geminiApp","jimengWeb"].includes(provider)&&/\.bmp$/i.test(f))throw Error("第 "+(i+1)+" 张为 BMP，当前 API 请选择 PNG 或 JPEG。");
        im.label+=" · "+path.extname(f).slice(1).toUpperCase()+" "+image.naturalWidth+"×"+image.naturalHeight+" · "+mb(size);
    }
    if(kind==="edit"){
        const sel=await loadLocalImage(file(job,"selection.png")),c=canvas(sel.naturalWidth,sel.naturalHeight),ctx=c.getContext("2d");
        ctx.drawImage(sel,0,0);const pix=ctx.getImageData(0,0,c.width,c.height);
        for(let i=0;i<pix.data.length;i+=4){pix.data[i+3]=Math.round((255-pix.data[i])*.65);pix.data[i]=25;pix.data[i+1]=55;pix.data[i+2]=112}
        ctx.putImageData(pix,0,0);ctx.globalCompositeOperation="destination-over";ctx.drawImage(await loadLocalImage(file(job,"reference.png")),0,0,c.width,c.height);
        images[0].overlay=c.toDataURL();facts.push("整框为取景范围，蓝色遮罩外生效。蒙版仅在本地回贴。");
    }
    if(optimizing&&!action&&$("locked").value.trim())directions.push("请逐字保留以下要求："+$("locked").value.trim());
    if(directions.length)prompt+="\n"+directions.join("\n");
    const usage=cap.serviceUsage?.find(x=>x.id===provider||x.provider===provider);
    const upscale=!optimizing&&!$("upscaleField").hidden&&$("upscaleTarget").value;
    const price=optimizing?0:Number($("resolution").selectedOptions[0]?.textContent.match(/US\$([\d.]+)/)?.[1]||0);
    const total=price*count;
    const error=P.limit(provider,images.length,bytes,optimizing);
    if(optimizing&&!["codex","geminiApp"].includes(provider)&&bytes>30*1048576)throw Error("API 优化参考图合计超过 30 MB，请减少图片。");
    if(jimengUrls?.length)facts.push(...jimengUrls.map((u,i)=>"网址 "+(i+1)+" · "+u));
    facts.unshift((modelOf(provider,optimizing)||cap.providers?.[provider]?.model||"渠道默认模型")+" · "+images.length+" 张 · "+mb(bytes)+(jimengUrls?.length?" + "+jimengUrls.length+" 个网址，大小未知":"")+(provider==="runninghub"?" · 出图上限 14 张":""),
        "平台 "+(usage?.quota||"余额未知")+" · 本机累计 "+(usage?.total??"未知")+" 次",
        "预计 "+count+" 次 · "+(total?"基础输出约 US$"+total.toFixed(4)+"，输入另计":"费用未知")+(upscale?"，另加 "+count+" 次 "+upscale+" 放大，费用未知":""));
    $("inputFacts").textContent=facts.join("\n");
    if(error)throw Error(error);
    if(+$("budget").value>0&&(total>+$("budget").value||!total||upscale)&&!confirm(facts.join("\n")+"\n可能超过预算，继续核对？"))throw Error("未提交任务。");
    return {prompt,showPrompt:!!directions.length,composition:characterWriting?composition():"",metadata:{project:$("project").value.trim(),role:$("roleName").value.trim(),studioCount:count,studioModel:modelOf(provider,optimizing)||cap.providers?.[provider]?.model||""}};
}
const mb=b=>(b/1048576).toFixed(2)+" MB";


function fill(s){$("prompt").value=s;$("prompt").dispatchEvent(new Event("input"));saveDraft()}
const storeList=(k,v)=>{data[k]=v;save()};
function preset(v){
    storeList("recent",[v.name,...(data.recent||[]).filter(x=>x!==v.name)].slice(0,30));
    if((data.variables||{})[v.name]||v.prompt.includes("{{"))setTimeout(()=>variables(v),0);
}
function findPreset(){
    open("预设库");const r=row(),q=input(r,"输入名称、首字母或内容"),cat=choice(r,["全部","收藏","最近"]),list=el(box,"div");
    const all=allPresets().map(v=>({v,text:(v.name+P.initials(v.name)+v.prompt).toLowerCase()}));
    function render(){
        list.replaceChildren();const fav=data.favorites||[],rec=data.recent||[];
        const entries=all.filter(({v,text})=>text.includes(q.value.trim().toLowerCase())&&(cat.value==="全部"||(cat.value==="收藏"?fav:rec).includes(v.name)));
        if(cat.value==="最近")entries.sort((a,b)=>rec.indexOf(a.v.name)-rec.indexOf(b.v.name));
        for(const {v} of entries){
            const a=el(list,"article"),rr=row(a);
            const f=data.examples?.[v.name];if(f){const im=el(a,"img");im.loading="lazy";im.src=url(f);im.alt="示例图缺失"}
            button(rr,v.name,()=>{close();applyPreset(v);saveDraft();selectTab("generate");revealField("prompt")},"accent");
            button(rr,fav.includes(v.name)?"★":"☆",()=>{storeList("favorites",fav.includes(v.name)?fav.filter(x=>x!==v.name):fav.concat(v.name));render()});
            button(rr,"示例",async()=>{const f=await imgPick();if(f){data.examples={...data.examples,[v.name]:f.nativePath};save();render()}});
            line(v.prompt.slice(0,85),a);
        }
    }
    cat.onchange=q.oninput=render;render();q.focus();
}
function variables(v){
    if(!v)throw Error("请先套用预设。");
    open("参数 · "+v.name);line("在模板中写 {{密度}}、{{颜色}}、{{虚化}} 或 {{任意字段}}。模板单独在本机保存。");
    const t=el(box,"textarea");t.value=data.variables?.[v.name]||v.prompt;
    const r=row(),items=el(box,"div"),out=line("");
    button(r,"插入环绕参数",()=>{t.value+="\n密度 {{密度}}%，颜色 {{颜色}}，虚化 {{虚化}}，补充 {{补充}}";render()});
    function render(){
        items.replaceChildren();const map=new Map();
        for(const [,k] of t.value.matchAll(/\{\{([^{}]+)\}\}/g)){
            if(map.has(k))continue;const l=el(items,"label",k);
            map.set(k,k==="密度"?slider(l,"%",50):k==="虚化"?choice(l,["轻微","中等","强烈","无"]):k==="颜色"?input(l,k,"#55bbff","color"):input(l,k));
        }
        items.oninput=()=>out.textContent=t.value.replace(/\{\{([^{}]+)\}\}/g,(_,k)=>map.get(k).value);items.oninput();
    }
    t.oninput=render;render();
    button(box,"保存模板并回填",()=>{data.variables={...data.variables,[v.name]:t.value};save();fill(out.textContent);appliedPreset=v.name;saveDraft();close()},"primary");
}
function applyOptimization(before,after){
    const missing=$("locked").value.split(/[；;\n]/).map(x=>x.trim()).filter(x=>x&&!after.includes(x));
    data.diff={before,after,missing,time:Date.now()};data.history=[data.diff,...(data.history||[])].slice(0,20);save();
    return !missing.length||confirm("遗漏锁定要求「"+missing.join("、")+"」，仍回填？");
}
function diff(index=0){
    const history=data.history||[data.diff],d=history[index];if(!d)throw Error("暂无优化记录");open("优化历史");
    const selection=choice(box,history.map((entry,i)=>[String(i),(entry.time?new Date(entry.time).toLocaleString():"上次")+" · "+entry.after.slice(0,18)]),String(index));selection.onchange=()=>diff(+selection.value);
    for(const [title,v,other] of [["原词",d.before,d.after],["优化词",d.after,d.before]]){
        const a=el(box,"article");el(a,"strong",title+" · "+P.intent(v));
        const p=line("",a);for(const s of v.split(/([，。；,;\n])/))el(p,other.includes(s)?"span":"mark",s);
    }
    if(d.missing.length)line("遗漏要求 · "+d.missing.join("、"));
    button(box,"撤销并恢复原词",()=>{fill(d.before);close()});
}
async function enqueue(job,task,batch){
    const n=task.studioCount;if(task.kind==="optimize"||(!batch&&n===1))return false;
    const list=[job],root=await getFolder();
    for(let i=1;i<n;i++){
        const clone=await root.createFolder(newTaskId());list.push(clone);
        for(const item of await job.getEntries())if(item.isFile&&/\.(png|jpe?g|bmp)$/i.test(item.name))disk.copyFileSync(item.nativePath,file(clone,item.name));
    }
    for(const j of list)writeCacheJson(j,"task.json",{...task,id:j.name,batchId:job.name,autoPlace:n===1});
    if(running.cancelled)throw Error("已取消");
    for(const j of list)await write(j,"ready","1");
    if(batch)batch.accepted=true;
    show(n+" 张已加入队列，在任务看板查看。");setProgress("queued");
    if(!batch)await board();
    return true;
}
async function manyDocs(){
    const {doc}=await getContext();open("逐文档提交");
    const docs=(await host("studioDocs",[])).split("|").filter(Boolean).map(s=>{const [id,n]=s.split(",");return {id:+id,c:check(box,decodeURIComponent(n))}});
    button(box,"核对请求总量",async()=>{
        const list=docs.filter(x=>x.c.checked);if(!list.length)throw Error("请选择文档");
        const n=list.length*+$("count").value;
        if(!confirm(list.length+" 份文档，共出图 "+n+" 次"+(!$("upscaleField").hidden&&$("upscaleTarget").value?"，另放大 "+n+" 次":"")+"。逐一核对后提交？"))return;
        close();
        try{for(const {id} of list){await host("studioActivate",[id]);const b={doc:id};await runTask(false,"",b);if(!b.accepted)break}}
        finally{if(doc)await host("studioActivate",[doc.id])}
        await board();
    });
}
async function tasks(){
    const root=await getFolder(),list=[];
    for(const job of (await root.getEntries()).filter(x=>taskIdPattern.test(x.name)).sort(newestTaskFirst)){
        if(!disk.lstatSync(job.nativePath,{throwIfNoEntry:false})?.isDirectory())continue;
        const task=await readJson(job,"task.json");if(task?.id!==job.name)continue;
        list.push({job,task,result:await readJson(job,"status.json"),placement:await readJson(job,"placed.json")});
    }
    return list;
}
async function board(library=false){
    open(library?"项目图库":"任务看板");
    const r=row(),q=input(r,"项目 / 角色 / 预设 / 模型 / 日期");button(r,"刷新",()=>render());
    const list=el(box,"div");let busy=false;
    async function render(){
        if(busy)return;busy=true;
        try{
            const entries=await tasks(),seen=new Set();list.replaceChildren();
            for(const e of entries){
                const {job,task:t,result:s,placement:h}=e;
                const date=new Date(+job.name.split("-")[1]).toLocaleString("sv-SE");
                const img=file(job,"result.png"),done=s?.stage==="done"&&disk.existsSync(img);
                const title=[date,t.project,t.role,t.presetName,t.providerName||t.provider,t.studioModel||t.runningHubModel||t.geminiModel||t.openaiModel||t.model].filter(Boolean).join(" · ");
                if(library&&!done||!(title+job.name).toLowerCase().includes(q.value.toLowerCase()))continue;
                const a=el(list,"article");el(a,"strong",title);line(displayTaskName(job.name),a);
                const placing=disk.existsSync(file(job,"placing.json"));
                line(h?["已置入 #"+h.layerId,h.colorStatus,h.warning].filter(Boolean).join(" · "):placing?"置入回执待核对":s?.message||"排队中",a);
                const rr=row(a);
                if(done){
                    if(library){
                        const im=el(a,"img");im.loading="lazy";im.src=url(img);im.draggable=true;
                        im.ondragstart=ev=>ev.dataTransfer.setData("application/x-ps-result",job.name);
                        const missing=[...(t.attachments||[]),...(["text","optimize"].includes(t.kind)?[]:["reference.png"])].filter(n=>!disk.existsSync(file(job,n)));
                        if(missing.length)line("原始参考已缺失 "+missing.length+" 张",a);
                    }
                    button(rr,"回看 / 置入",async()=>{close();await previewPlacement([e])});
                    button(rr,"用作参考",()=>{addRef(img);close();selectTab("references")});
                    if(t.batchId&&t.studioCount>1&&!seen.has(t.batchId)){
                        seen.add(t.batchId);button(rr,"并排选片",()=>picks(entries.filter(x=>x.task.batchId===t.batchId)));
                    }
                }else if(["error","cancelled"].includes(s?.stage)){
                    if((await readJson(job,"remote.json"))?.id)button(rr,"按平台任务号取回",()=>write(job,"recover-remote","1"));
                    else line("平台状态不明，再次提交可能重复计费。",a);
                    if(!t.probe&&!t.internalRepair&&t.kind!=="optimize")button(rr,"重新提交",async()=>{
                        if(!confirm("将再次发送原提示词、参考图及原放大设置至 "+t.provider+"，可能重复计费，继续？"))return;
                        const j=await (await getFolder()).createFolder(newTaskId());
                        for(const x of await job.getEntries())if(x.isFile&&/^(reference|selection|placement-original|attachment-\d+)\.(png|jpe?g|bmp)$/.test(x.name))disk.copyFileSync(x.nativePath,file(j,x.name));
                        writeCacheJson(j,"task.json",{...t,id:j.name,autoPlace:false});await write(j,"ready","1");await render();
                    });
                }else if(s?.stage!=="done")button(rr,"取消",()=>write(job,"cancel","1"));
            }
            if(!list.children.length)line("没有匹配的任务。",list);
        }finally{busy=false}
    }
    if(library){const drop=line("拖动缩略图到这里，加入参考图");drop.style.padding="18px";drop.style.border="1px dashed #78a4e5";
        drop.ondragover=e=>e.preventDefault();drop.ondrop=guarded(async e=>{e.preventDefault();const id=e.dataTransfer.getData("application/x-ps-result");if(taskIdPattern.test(id)){addRef(file(await getFolder(),id+"/result.png"));note("已加入参考图")}})}
    q.oninput=guarded(render);await render();
    if(!library){const timer=setInterval(()=>{if(!dlg.open||!list.isConnected)clearInterval(timer);else if(!list.contains(document.activeElement))guarded(render)()},3000)}
}
function picks(entries){
    open("并排选片");const grid=el(box,"div","","picks"),checks=[];
    for(const e of entries){
        const a=el(grid,"article");if(e.result?.stage!=="done"){line(e.result?.message||"等待中",a);continue}
        const im=el(a,"img");im.src=url(file(e.job,"result.png"));im.onclick=guarded(()=>compare(e));
        checks.push([check(a,e.placement?"已置入":"选中"),e]);
    }
    button(box,"将勾选项置入同组",async()=>{
        const ids=[];let docId=0,name="";
        for(const [c,e] of checks)if(c.checked){
            const p=await place(e.job,{...e.task,documentId:docId||e.task.documentId},e.result,false,e.task.placementOptions);
            retainPlacement(e.job,p);ids.push(p.layerId);docId=p.documentId;name=name||p.name;
        }
        if(ids.length>1)await host("studioGroup",[docId,ids,name]);note("已置入 "+ids.length+" 张");
    },"primary");
}
async function cache(){
    const root=await getFolder(),s=await readJson(root,"image-cache-status.json");
    open("成图缓存");line("受保护 "+mb(s?.protectedBytes||0)+" · 锁定、待置入或查看中的任务可能导致超限。回收站仍占磁盘。");
    for(const x of s?.inventory||[]){
        if(!taskIdPattern.test(x.id))continue;
        const j=new Entry(file(root,x.id)),a=el(box,"article"),r=row(a);line(displayTaskName(x.id)+" · "+mb(x.bytes)+(s.candidates?.includes(x.id)?" · 清理候选":""),a);
        if(!disk.lstatSync(j.nativePath,{throwIfNoEntry:false})?.isDirectory())continue;
        button(r,x.locked?"解锁":"锁定",async()=>{if(x.locked)disk.unlinkSync(file(j,"keep-cache"));else await write(j,"keep-cache","1");note("已更改。等待助手重新统计。")});
        if(!x.held)button(r,"移入回收站",async()=>{if(confirm("回收此任务及成图？"))await write(j,"evict-image-cache","1")});
    }
    el(box,"strong","回收站");const bin=new Entry(file(root,".ps-bridge-trash"));
    if(disk.lstatSync(bin.nativePath,{throwIfNoEntry:false})?.isDirectory())for(const j of await bin.getEntries())if(taskIdPattern.test(j.name)&&disk.lstatSync(j.nativePath).isDirectory()){
        button(box,"恢复 "+displayTaskName(j.name),async()=>{await write(j,"restore","1");note("已请求恢复。")});
    }
}


async function request(t,setup,progress=note){
    const b=await checkBridge(t.provider==="codex");if(!b.studio)throw Error("请启动新版桥接助手");
    const root=await getFolder(),j=await root.createFolder(newTaskId());
    t={model:"default",kind:"optimize",attachments:[],conversation:true,...t,id:j.name};
    if(setup)await setup(j,t);
    writeCacheJson(j,"task.json",t);await write(j,"ready","1");
    for(let n=0;n<1200;n++){
        const s=await readJson(j,"status.json");progress(s?.message||"等待接收");
        if(["error","cancelled"].includes(s?.stage))throw Error(s.message);
        if(s?.stage==="done"){if(t.kind==="optimize")await write(j,"cleanup","1");return {task:t,job:j,result:s}}
        await sleep(900);
    }
    throw Error("等待超时，请先在看板核对，勿重复提交");
}
function imageParams(){
    const provider=$("imageProvider").value,m=modelOf(provider);
    return {kind:"text",provider,providerName:$("imageProvider").selectedOptions[0].textContent,
        resolution:$("resolution").value,geminiModel:provider==="gemini"?m:"",runningHubModel:provider==="runninghub"?m:"",
        codexModel:provider==="codex"?m:"",openaiModel:provider==="openai"?m:"",openaiQuality:provider==="openai"?$("additionalQuality").value:"",
        size:$("size").value,quality:$("quality").value,background:$("background").value,conversation:false};
}
const chats=new Map();
async function chat(){
    const {doc,sessionId}=await getContext();if(!doc)throw Error("请打开文档");
    const key=sessionId+"-"+doc.id;if(!chats.has(key))chats.set(key,[]);
    const turns=chats.get(key);open("文档 #"+doc.id+" · 修图对话");
    for(const t of turns)line(t);
    const q=el(box,"textarea"),r=row(),sel=check(r,"带选区"),last=check(r,"带上轮图");
    const recent=(await placementEntries(await getFolder())).find(x=>x.task.documentId===doc.id&&x.task.photoshopSession===sessionId);
    last.disabled=!recent;
    const provider=$("optimizeProvider").value;
    button(box,"发送至 "+provider,async()=>{
        if(!q.value.trim())throw Error("请先输入问题");
        const ask="我 · "+q.value;
        if(!confirm("发送本会话最近 6 轮与所选图片至 "+provider+"，消耗一次调用，费用未知。继续？"))return;
        const {result}=await request({provider,prompt:[...turns.slice(-12),ask].join("\n")},async(j,t)=>{
            if(sel.checked){await capture(j,doc,"selection");t.analysisSource="selection"}
            if(last.checked)t.attachments=(await stageReferences(j,[file(recent.job,"result.png")])).names;
        });
        turns.push(ask,"助手 · "+result.optimizedPrompt);
        if(dlg.open&&box.contains(q)&&(await getContext()).doc?.id===doc.id)await chat();
    },"primary");
    const actions=row();
    if(turns.length){
        const text=turns[turns.length-1].slice(5);
        button(actions,"回填回答",()=>{close();fill(text)});
        button(actions,"用回答生成",async()=>{if((await getContext()).doc?.id!==doc.id)throw Error("请切回原文档");close();fill(text);$("sourcePrompt").checked=true;updateSourceControls();await runTask(false)});
    }
    button(actions,"清空此会话",()=>{turns.length=0;return chat()});
}
async function diagnose(){
    open("服务检测 · 按项目独立验证");
    const bridge=await checkBridge(false);
    const options=new Map([...$("imageProvider").options,...$("optimizeProvider").options].map(x=>[x.value,x.textContent]));
    const service=choice(box,Array.from(options),$("imageProvider").value);
    const list=el(box,"div");
    function render(){
        list.replaceChildren();const id=service.value;
        const detail=modelOf(id,false)||"配置默认";
        line("出图模型 "+detail+" · 列出模型不代表已通过推理测试。",list);
        for(const type of ["连接","文本","看图","出图"]){
            const k=[id,type,type==="出图"?detail:"默认"].join("/"),a=el(list,"article");
            const status=line(data.probes?.[k]||"未测试",a);
            button(a,"检测"+type,async()=>{
                if(type!=="连接"&&!confirm("向 "+id+" 发送一次"+type+"测试，仅合成素材，可能计费。继续？"))return;
                if(type==="出图"&&id!==$("imageProvider").value)throw Error("请先将该服务设为当前出图渠道。");
                let msg="失败";
                try{
                    const t=type==="出图"?{...imageParams(),prompt:"在纯白背景画一个蓝色圆形",confirmPlacement:true}
                        :{provider:id,probe:type==="连接"?"connection":"",prompt:type==="看图"?"仅回答图中几何形状和颜色":"仅回复 OK"};
                    const {result:s}=await request(t,async(j,t)=>{
                        if(type==="看图"){
                            const c=canvas(128,128),ctx=c.getContext("2d");ctx.fillStyle="blue";ctx.beginPath();ctx.arc(64,64,42,0,7);ctx.fill();
                            t.attachments=["attachment-1.png"];await png(c,file(j,t.attachments[0]));
                        }
                    },m=>status.textContent=m);
                    msg=type==="连接"?s.message:type==="看图"&&!(/蓝|blue/i.test(s.optimizedPrompt)&&/圆|circle/i.test(s.optimizedPrompt))?"回复未识别蓝色圆形":"通过";
                }finally{data.probes={...data.probes,[k]:new Date().toLocaleString()+" · "+msg};save();status.textContent=data.probes[k]}
            });
        }
    }
    service.onchange=render;render();
    button(box,"保存脱敏诊断 JSON",async()=>{
        const dest=await fs.getFileForSaving("PS-Bridge-Diagnostic.json",{types:["json"]});if(!dest)return;
        const ctx=await getContext(),counts={};
        for(const e of await tasks()){const k=e.result?.stage||"queued";if(/^[a-z]{2,20}$/.test(k))counts[k]=(counts[k]||0)+1}
        await dest.write(JSON.stringify({protocol:Number(bridge.protocol),photoshop:String(ctx.version).match(/^[0-9.]+/)?.[0],studio:!!bridge.studio,counts,
            checks:Object.values(data.probes||{}).map(v=>/通过$/.test(v))},null,2));note("仅保存版本、阶段计数和检测结果。");
    });
}
function layouts(){
    open("工作区与 Photoshop 动作");data.layouts=data.layouts||{};
    for(const n of ["人像精修","场景合成"]){
        const a=el(box,"article");el(a,"strong",n);const r=row(a),v=data.layouts[n];
        const set=input(r,"动作组",v?.set),action=input(r,"动作名称",v?.action);
        button(r,"保存当前布局",()=>{
            const order={},fold={};for(const [k,g] of groups){
                if(!g.nodes)continue;
                order[k]=g.order.slice();g.nodes.forEach((e,i)=>{if(e.matches(".card"))fold[k+i]=e.matches("details")?!e.open:e.classList.contains("folded")})
            }
            data.layouts[n]={order,fold,set:set.value,action:action.value};save();layouts();
        });
        if(v)button(r,"切换",async()=>{
            for(const [k,g] of groups){
                if(!g.nodes)continue;
                g.order.splice(0,g.order.length,...new Set([...(v.order[k]||[]),...g.ids].filter(x=>g.ids.includes(x))));g.apply(true);
                g.nodes.forEach((e,i)=>{if(e.matches(".card")&&k+i in v.fold){if(e.matches("details"))e.open=!v.fold[k+i];else folds.get(e)?.(v.fold[k+i])}})
            }
            close();if(v.set&&v.action&&confirm("在当前文档运行动作 "+v.set+" / "+v.action+"？"))await host("studioAction",[v.set,v.action]);
        },"accent");
    }
}
async function match(){
    const [d,t,n,...items]=(await host("matchOptions",[])).split("|");
    open("图层调整 · "+decodeURIComponent(n));line("选择参考图层");
    const ref=choice(box,items.map(i=>{const [id,name]=i.split(",");return [id,decodeURIComponent(name)]}));
    const mode=choice(box,[["color","匹配颜色"],["align","中心对齐"],["content","PS 内容对齐"],["mesh","网格变形 · 本地"]]);
    const controls=el(box,"div"),a=slider(controls,"亮度",matchSettings().lightness,200),b=slider(controls,"颜色强度",matchSettings().colorRange,200),c=slider(controls,"渐隐",matchSettings().fade);
    const read=()=>({lightness:+a.value,colorRange:+b.value,fade:+c.value});
    const mesh=el(box,"div"),lock=check(mesh,"用当前选区锁定脸部");
    const toggle=()=>{controls.hidden=mode.value!=="color";mesh.hidden=mode.value!=="mesh"};mode.onchange=toggle;toggle();
    const token=Date.now()+"",r=row();let active=false,pending=Promise.resolve(),timer;
    const cancel=async()=>{clearTimeout(timer);await pending;if(active){active=false;await host("finishMatch",[token,false])}};
    dlg.addEventListener("close",guarded(cancel),{once:true});
    controls.oninput=()=>{if(active){clearTimeout(timer);timer=setTimeout(()=>{pending=pending.then(()=>host("updateMatch",[token,read()])).catch(fail)},130)}};
    const start=button(r,"预览",async()=>{
        if(mode.value==="mesh")return meshPreview(+d,+t,+ref.value,lock.checked);
        const status=await host("previewMatch",[+d,+t,+ref.value,mode.value,token,read()]);
        active=true;if(!dlg.open||!r.isConnected)return cancel();
        note(status||mode.selectedOptions[0].textContent);ref.disabled=mode.disabled=true;start.hidden=false;start.style.display="none";apply.hidden=false;
    });
    const apply=button(r,"确认生成副本",async()=>{
        clearTimeout(timer);await pending;
        if(mode.value==="color"){await host("updateMatch",[token,read()]);Object.assign(draft,{matchLightness:+a.value,matchIntensity:+b.value,matchFade:+c.value});saveDraft()}
        await host("finishMatch",[token,true]);active=false;close();show(mode.selectedOptions[0].textContent+" · 已生成图层副本");
    },"primary");apply.hidden=true;button(r,"取消",close);
}
async function zones(){
    const {doc}=await getContext();if(!doc)throw Error("请先打开文档");
    open("选区库 · #"+doc.id);line("本机手工模式。先在 Photoshop 创建选区，保存到当前文档的 Alpha 通道。保存 PSD 可保留。");
    const r=row(),name=input(r,"自定义名称","脸");
    const quick=row();for(const s of ["头发","脸","手","服装","道具","背景"])button(quick,s,()=>name.value=s);
    button(r,"保存选区",async()=>{await host("studioZone",[doc.id,"save",[name.value],false]);await zones()});
    const list=(await host("studioZone",[doc.id,"list",[],false])).split("|").filter(Boolean).map(x=>decodeURIComponent(x));
    const checks=list.map(n=>[n,check(box,n)]);
    const rr=row();for(const op of ["恢复 / 并集","从当前选区减去","删除"])button(rr,op,async()=>{
        const names=checks.filter(x=>x[1].checked).map(x=>x[0]);if(!names.length)throw Error("请先勾选区域");
        if(op==="删除"&&!confirm("删除所选通道？"))return;
        const call=force=>host("studioZone",[doc.id,op,names,force]);
        if((await call(false))==="size"&&confirm("画布已改变，采用 Photoshop 随画布更新后的通道位置？"))await call(true);
        close();
    });
}


async function scratch(fn){
    const dir=new Entry(disk.mkdtempSync(path.join(node.require("os").tmpdir(),"ps-bridge-check-")));
    try{return await fn(dir)}finally{
        for(const f of await dir.getEntries())if(f.isFile&&/^(reference|result|selection|lock|target|mask)\.png$/.test(f.name))await f.delete();
        if(!(await dir.getEntries()).length)await dir.delete();
    }
}
async function verifyPS(){open("本机置入自检");line("使用临时文档，原文件不变。");line(await scratch(j=>host("studioVerify",[j.nativePath])))}
function bodyPixels(im,w=im.naturalWidth,h=im.naturalHeight){
    const c=canvas(w,h),x=c.getContext("2d");x.drawImage(im,0,0,w,h);return x.getImageData(0,0,w,h);
}
async function sample(j,d,id,name,mode=""){
    await host("studioSample",[d,id,j.nativePath,name,mode]);return loadLocalImage(file(j,name));
}
async function meshPreview(d,t,ref,lock){
    const [a,b,l]=await scratch(async j=>[await sample(j,d,t,"target.png"),await sample(j,d,ref,"reference.png"),lock?await sample(j,d,t,"lock.png","lock"):null]);
    const w=a.naturalWidth,h=a.naturalHeight;
    if(w*h>25000000)throw Error("网格预览暂限 2500 万像素内，保留原位置。");
    const m=P.mesh(bodyPixels(a).data,bodyPixels(b).data,w,h,l?bodyPixels(l).data:null);
    open("局部网格 · "+m.count+" 个可靠位移点");
    const c=canvas(w,h,box),ctx=c.getContext("2d"),result=new ImageData(m.out,w,h);
    const render=()=>{ctx.putImageData(result,0,0);ctx.strokeStyle="#2a84ff";ctx.lineWidth=w/360;
        m.nodes.forEach(({dx,dy},i)=>{if(dx||dy){const x=i%m.nx*m.cell,y=Math.floor(i/m.nx)*m.cell;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx*3,y+dy*3);ctx.stroke()}})};
    render();line("蓝线仅标示错位方向，按住看原图。");c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);ctx.clearRect(0,0,w,h);ctx.drawImage(a,0,0)};c.onpointerup=render;
    button(box,"置入网格副本",()=>scratch(async j=>{
        ctx.putImageData(result,0,0);await png(c,file(j,"result.png"));
        await host("studioGrid",[d,t,j.nativePath]);close();
    }));
}
async function matte(){
    const {doc:d}=await getContext();if(!d)throw Error("请打开文档");
    const id=+(await host("studioActive",[]));
    const [im,m]=await scratch(async j=>[await sample(j,d.id,id,"mask.png","mask"),await sample(j,d.id,id,"target.png","unmasked")]);
    open("蒙版精修 · 保留原层");
    const w=im.naturalWidth,h=im.naturalHeight,view=canvas(w,h,box),ctx=view.getContext("2d");
    const bg=choice(box,["棋盘","黑底","白底"]),sh=slider(box,"收缩 px",0,12),blur=slider(box,"羽化 px",0,20),def=slider(box,"去色边 px",0,5);
    const mask=canvas(w,h),mx=mask.getContext("2d"),alpha=canvas(w,h),ax=alpha.getContext("2d");
    function draw(){
        mx.fillStyle="black";mx.fillRect(0,0,w,h);mx.drawImage(im,0,0);
        mx.globalCompositeOperation="darken";if(+sh.value)for(let i=0;i<12;i++)mx.drawImage(im,Math.round(Math.cos(i*Math.PI/6)*sh.value),Math.round(Math.sin(i*Math.PI/6)*sh.value));
        mx.globalCompositeOperation="source-over";ax.filter="blur("+blur.value+"px)";ax.fillStyle="black";ax.fillRect(0,0,w,h);ax.drawImage(mask,0,0);ax.filter="none";mx.drawImage(alpha,0,0);
        const pix=mx.getImageData(0,0,w,h);for(let k=0;k<pix.data.length;k+=4)pix.data[k+3]=pix.data[k];
        ctx.putImageData(pix,0,0);ctx.globalCompositeOperation="source-in";ctx.drawImage(m,0,0);ctx.globalCompositeOperation="source-over";
        view.style.background=["repeating-conic-gradient(#ccc 0 25%, white 0 50%) 0/20px 20px","black","white"][bg.selectedIndex];
    }
    draw();bg.onchange=sh.onchange=blur.onchange=draw;line("去色边在确认后由 PS 执行。");
    button(box,"写入副本蒙版",()=>scratch(async j=>{await png(mask,file(j,"selection.png"));await host("studioMatte",[d.id,id,j.nativePath,+def.value]);close()}));
}
let current;
async function compare(e){
    const {job,task}=e,original=await loadLocalImage(file(job,"placement-original.png")),im=await loadLocalImage(file(job,"result.png"));
    open("联动对比 · 按住看原图");
    const w=im.naturalWidth,h=im.naturalHeight,z=slider(box,"倍率 %",100,300,10),split=slider(box,"分割线",50);
    const pane=el(box,"div");pane.style.cssText="overflow:auto;max-height:55vh";
    const c=canvas(w,h,pane),ctx=c.getContext("2d");c.style.maxWidth="none";
    const b=task.bounds,mx=original.naturalWidth/task.documentWidth,my=original.naturalHeight/task.documentHeight;
    const draw=(hold=false)=>{
        c.style.width=w*z.value/100+"px";ctx.clearRect(0,0,w,h);ctx.drawImage(im,0,0,w,h);
        ctx.save();ctx.beginPath();ctx.rect(0,0,hold?w:w*split.value/100,h);ctx.clip();
        if(task.kind==="edit"&&b)ctx.drawImage(original,b.left*mx,b.top*my,(b.right-b.left)*mx,(b.bottom-b.top)*my,0,0,w,h);
        else ctx.drawImage(original,0,0,w,h);
        ctx.restore();if(!hold){ctx.fillStyle="#4186fb";ctx.fillRect(w*split.value/100,0,2,h)}
    };
    draw();z.oninput=split.oninput=()=>draw();
    c.onpointerdown=ev=>{c.setPointerCapture(ev.pointerId);draw(true)};c.onpointerup=c.onpointercancel=()=>draw();
    button(box,"置入当前版本",async()=>{close();if($("placementPreview").open)$("confirmPlacement").click();else await previewPlacement([e])},"primary");
}
async function inspect(e){
    let a;
    try{a=await readPlacementAnalysis(e)}catch(_){
        const result=await loadLocalImage(file(e.job,"result.png")),w=result.naturalWidth,h=result.naturalHeight,k=Math.min(1,850/Math.max(w,h)),aw=Math.round(w*k),ah=Math.round(h*k),after=bodyPixels(result,aw,ah).data;
        a={w,h,aw,ah,result,after,before:after,manual:true};
    }
    const {aw:w,ah:h}=a;
    if(e.task.kind==="edit"&&disk.existsSync(file(e.job,"selection.png"))){
        const m=bodyPixels(await loadLocalImage(file(e.job,"selection.png")),w,h);
        a.mask=Uint8Array.from({length:w*h},(_,i)=>+(m.data[i*4]>127));
    }
    open("边缘检查 · 本地候选");if(a.manual)line("缺少原图基准，可直接用画笔指定区域。");
    const c=canvas(w,h,box),x=c.getContext("2d"),r=row(),mode=choice(r,["画笔增加","擦除"]),width=slider(box,"笔刷",12,80,2);
    const list=el(box,"div"),areas=P.edge(a),mask=new Uint8Array(w*h);
    let focus=null;
    const draw=()=>{
        const pix=new ImageData(new Uint8ClampedArray(a.after),w,h);for(let i=0;i<mask.length;i++)if(mask[i]){pix.data[i*4]=255;pix.data[i*4+1]*=.35}
        x.putImageData(pix,0,0);if(focus){x.strokeStyle="#33eafa";x.lineWidth=3;x.strokeRect(focus.x-18,focus.y-18,36,36)}
    };
    const paint=ev=>{const [u,v]=point(c,ev),b=+width.value;for(let j=Math.max(0,v-b);j<=Math.min(h-1,v+b);j++)for(let i=Math.max(0,u-b);i<=Math.min(w-1,u+b);i++)if((i-u)**2+(j-v)**2<b*b)mask[j*w+i]=mode.selectedIndex?0:1;draw()};
    c.onpointerdown=ev=>{c.setPointerCapture(ev.pointerId);paint(ev)};c.onpointermove=ev=>{if(c.hasPointerCapture(ev.pointerId))paint(ev)};
    button(r,"清空",()=>{mask.fill(0);draw()});draw();line("候选仅供定位，红色笔迹为授权范围。",list);
    for(const t of areas){const rr=row(list);button(rr,t.type+" · "+t.x+","+t.y,()=>{focus=t;draw();c.scrollIntoView()});button(rr,"忽略",()=>{rr.remove();focus=null;draw()})}
    const panel=el(null,"div");r.after(panel);
    button(r,"查看裁片",()=>{
        let l=w,u=h,r=0,b=0;
        const frozen=mask.slice();frozen.forEach((v,i)=>{if(v){l=Math.min(l,i%w);u=Math.min(u,Math.floor(i/w));r=Math.max(r,i%w+1);b=Math.max(b,Math.floor(i/w)+1)}});
        if(!r)throw Error("请先画出修复范围。");
        const X=Math.floor(l*a.w/w),Y=Math.floor(u*a.h/h),crop=canvas(Math.ceil(r*a.w/w)-X,Math.ceil(b*a.h/h)-Y);
        crop.getContext("2d").drawImage(a.result,-X,-Y);panel.replaceChildren(crop);
        line("仅提交以上矩形裁片（含框内未涂部分），回贴仅限红色笔迹。",panel);
        button(panel,"确认发送给 "+e.task.provider+" · 1 次，费用未知",async()=>{
            if(!$("aiAnalysis").checked)throw Error("请先在图层调整启用 AI 分析模式。");
            if(!mask.every((v,i)=>v===frozen[i]))throw Error("范围已改变，请重新查看裁片。");
            if(!confirm("确认发出此裁片，可能产生一次费用？"))return;
            const output=line("准备提交",panel);
            await runArtifactRepair(e.job,e.task,(stage,msg)=>output.textContent=stage+" · "+msg,{crop,x:X,y:Y,includes:(x,y)=>!!frozen[Math.floor(y*h/a.h)*w+Math.floor(x*w/a.w)]});
            output.textContent="已完成，返回预览查看蒙版";$("previewChoice").dispatchEvent(new Event("change"));
        },"primary");
    });
}
function elements(c,a,get,set,point){
    $("pixelTools")?.remove();const r=row(null);r.id="pixelTools";c.before(r);
    const mode=choice(r,["拖框","点选保留","涂抹排除","切开","合并两块"]);
    const {aw:w,ah:h}=a;if(!a.mask)a.mask=new Uint8Array(w*h).fill(1);
    let pending=0,start=null;
    const handlers=[c.onpointerdown,c.onpointermove,c.onpointerup];
    const recalc=()=>{const res=PSBridgeElements.components(a.mask,w,h);a.ids=res.ids;set(res.regions.map((b,i)=>({...b,name:PSBridgeElements.describe(b,w,h)+" "+(i+1)})))};
    const erase=({x,y})=>{const radius=mode.value==="切开"?1:7;for(let i=Math.max(0,x-radius);i<=Math.min(w-1,x+radius);i++)for(let j=Math.max(0,y-radius);j<=Math.min(h-1,y+radius);j++)a.mask[i+j*w]=0};
    const drag=e=>{const p=point(e),n=Math.max(1,Math.ceil(Math.hypot(p.x-start.x,p.y-start.y)));for(let i=1;i<=n;i++)erase({x:Math.round(start.x+(p.x-start.x)*i/n),y:Math.round(start.y+(p.y-start.y)*i/n)});start=p};
    c.onpointerdown=e=>{
        if(!mode.selectedIndex)return handlers[0](e);
        const p=point(e);
        if([2,3].includes(mode.selectedIndex)){c.setPointerCapture(e.pointerId);start=p;erase(p);return}
        if(!a.ids)recalc();const id=a.ids[p.y*w+p.x];if(!id)return;
        if(mode.selectedIndex===1)return set(get().filter(b=>b.id===id));
        if(!pending){pending=id;$("elementStatus").textContent="请点选第二块";return}
        const boxes=get(),one=boxes.find(b=>b.id===pending),two=boxes.find(b=>b.id===id);pending=0;
        if(!one||!two||one===two)return;
        for(let k=0;k<a.ids.length;k++)if(a.ids[k]===id)a.ids[k]=one.id;
        for(const k of ["x1","y1","x2","y2"])one[k]=(k.endsWith("1")?Math.min:Math.max)(one[k],two[k]);set(boxes.filter(b=>b!==two));
    };
    c.onpointermove=e=>{if(!mode.selectedIndex)return handlers[1](e);if(start)drag(e)};
    c.onpointerup=e=>{if(!mode.selectedIndex)return handlers[2](e);if(start){drag(e);start=null;recalc()}};
    button(r,"重新检测",recalc);
}


function workflow(){
    open("文件夹批处理 · 分层 PSD");
    line("选择步骤并上移排序。去杂和精修各调用一次当前出图服务，校色使用本地 PS。先处理首张，确认后继续，同名输出跳过。");
    const steps=el(box,"div"),options=imageParams();
    for(const [name,cmd] of [["去杂","清理背景杂物，保留人物和构图"],["调色",""],["精修","人像自然精修，保留五官、纹理与构图"]]){
        const r=row(steps);check(r,name,true);r.dataset.cmd=cmd;button(r,"上移",()=>r.previousElementSibling?.before(r));
    }
    let stop=false;
    button(box,"选择源文件夹与独立输出目录",async()=>{
        if(running)throw Error("已有任务正在准备");
        const src=await fs.getFolder();if(!src)return;const dest=await fs.getFolder();if(!dest)return;
        if(disk.realpathSync(src.nativePath).toLowerCase()===disk.realpathSync(dest.nativePath).toLowerCase())throw Error("输出目录不能与源目录相同");
        const plan=Array.from(steps.children).filter(r=>r.querySelector("input").checked).map(r=>r.dataset.cmd);
        const inputs=(await src.getEntries()).filter(x=>x.isFile&&/\.(png|jpg|jpeg|psd|tiff?)$/i.test(x.name)&&!disk.existsSync(file(dest,x.name+".psd"))).sort((a,b)=>a.name.localeCompare(b.name));
        if(!plan.length||!inputs.length)throw Error("未选择步骤或没有待处理文件。");
        if(plan.some(Boolean)&&["jimeng","jimengWeb"].includes(options.provider))throw Error("请选择支持本地图生图的渠道。");
        const calls=plan.filter(Boolean).length;
        if(!confirm("先处理 "+inputs[0].name+"，发送合并画面至 "+options.provider+" 共 "+calls+" 次，费用未知。输出到 "+dest.nativePath+"。继续？"))return;
        const old=(await getContext()).doc;stop=false;
        try{
            for(const [idx,f] of inputs.entries()){
                if(stop||!steps.isConnected||!dlg.open)break;
                if(idx===1&&!confirm("首张已保存，请检查样片。继续 "+(inputs.length-1)+" 张，共 "+(inputs.length-1)*calls+" 次生成？"))break;
                const id=+(await host("studioFile",["open",f.nativePath,0]));
                try{
                    const {doc,sessionId}=await getContext();if(doc.id!==id)throw Error("文档已切换");
                    for(const cmd of plan){
                        if(stop||!dlg.open||!steps.isConnected)return;
                        if(!cmd){await host("studioTone",[id]);continue}
                        const t={...options,prompt:cmd,kind:"layer",documentId:id,documentWidth:doc.width,documentHeight:doc.height,photoshopSession:sessionId,confirmPlacement:true,autoPlace:false,presetName:"批处理"};
                        const e=await request(t,async j=>{await host("capturePlacementOriginal",[j.nativePath,id]);disk.copyFileSync(file(j,"placement-original.png"),file(j,"reference.png"))},
                            msg=>note((idx+1)+"/"+inputs.length+" · "+f.name+" · "+msg));
                        if(stop||!dlg.open||!steps.isConnected)return;
                        const p=await place(e.job,e.task,e.result,false,{align:false,mask:""});retainPlacement(e.job,p);
                    }
                    await host("studioFile",["save",file(dest,f.name+".psd"),id]);
                }finally{await host("studioFile",["close","",id])}
            }
            note(stop?"已停止":"已结束，下次将跳过已保存文件。");
        }finally{if(old)await host("studioActivate",[old.id])}
    },"primary");button(box,"当前步骤后停止",()=>{stop=true});
}
const handlers={matchTool:match,zones,matteTool:matte,variables:()=>variables(allPresets().find(v=>v.name===appliedPreset)),findPreset,compareText:()=>diff(),chat,
    board:()=>board(),board2:()=>board(),manyDocs,library:()=>board(true),cacheTools:cache,diagnose,verifyPS,layouts,workflow,
    compare:()=>compare(current),inspect:()=>inspect(current)};
for(const [id,f] of Object.entries(handlers))$(id).onclick=guarded(f);
window.PSStudio={prepare,region,enqueue,applyOptimization,referenceRow,preset,elements,preview:e=>current=e};
renderReferences();
})();
