"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");

const taskName = /^(?:PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+$/;
const leaseName = /^preview-[a-f0-9]+\.lease$/;
const imageName = /^(?:reference|selection|result|placement-original|placement-color-preview|repair-mask|repair-result|app-result|attachment-[1-9]\d*|element-[1-9]\d*)\.(?:png|jpe?g|bmp)$/i;
const controlNames = ["task.json","status.json","placed.json","pending-placement","evict-image-cache"];
const leaseDuration = 120000;

async function stat(file) {
    return fs.lstat(file).catch(error => {
        if (error.code !== "ENOENT") throw error;
        return null;
    });
}
async function read(file) {
    if (!(await stat(file))?.isFile()) return null;
    try { return JSON.parse(await fs.readFile(file,"utf8")); }
    catch (error) {
        if (error instanceof SyntaxError || error.code==="ENOENT") return null;
        throw error;
    }
}
async function unlink(file) {
    await fs.unlink(file).catch(error => { if (error.code !== "ENOENT") throw error; });
}
async function hasPreview(job, now) {
    if (!job) return false;
    for (const entry of await fs.readdir(job,{withFileTypes:true})) {
        if (!entry.isFile() || !leaseName.test(entry.name)) continue;
        const lease = path.join(job,entry.name);
        const info = await stat(lease);
        if (info && now-info.mtimeMs<leaseDuration) return true;
    }
    return false;
}

// Keep a complete, reversible record on the same volume. Never follow reparse points.
async function transfer(root,id,restore,keepArchive=false) {
    const bin=path.join(root,".ps-bridge-trash");
    await fs.mkdir(bin,{recursive:true});
    if(!(await stat(bin))?.isDirectory())throw Error("回收站路径异常");
    const home=path.join(bin,id), job=path.join(root,id);
    const results=path.join(root,"results");
    await fs.mkdir(results,{recursive:true});
    if(!(await stat(results))?.isDirectory())throw Error("归档路径异常");
    if(!restore)await fs.mkdir(home);
    if(!(await stat(home))?.isDirectory())throw Error("回收项目异常");
    const moved=[];
    try {
        const files=keepArchive?[]:[".png",".json"].map(ext=>[path.join(results,id+ext),path.join(home,"result"+ext)]);
        files.push([job,path.join(home,"job")]);
        for (const pair of files) {
            const [from,to]=restore?pair.reverse():pair;
            const info=await stat(from);
            if(!info)continue;
            if(info.isSymbolicLink() || await stat(to))throw Error("目标冲突，无法移动");
            await fs.rename(from,to);
            moved.push([from,to]);
        }
        if(restore){
            await unlink(path.join(job,"evict-image-cache"));
            await unlink(path.join(job,"cache-deleting"));
            if((await stat(job))?.isDirectory())await fs.writeFile(path.join(job,"keep-cache"),"1");
            await unlink(path.join(home,"restore"));
        } else {
            const saved=path.join(home,"job");
            if((await stat(saved))?.isDirectory()){
                await unlink(path.join(saved,"evict-image-cache"));
                await unlink(path.join(saved,"cache-deleting"));
            }
        }
    } catch(error) {
        for(const [from,to] of moved.reverse())await fs.rename(to,from);
        if(!restore)await fs.rmdir(home).catch(()=>{});
        throw error;
    }
    if(restore)await fs.rmdir(home).catch(()=>{});
}

async function removeRecord(root,record,now) {
    const job=record.job;
    const marker=job && path.join(job,"cache-deleting");
    if(marker){
        const active=await stat(marker);
        if(active && (!active.isFile() || now-active.mtimeMs<leaseDuration))return false;
        if(active)await unlink(marker);
        await fs.writeFile(marker,"1",{flag:"wx"});
    }
    try{
        if(await hasPreview(job,now) || (job && await stat(path.join(job,"keep-cache"))))return false;
        if(job){
            const status=await read(path.join(job,"status.json"));
            if(!["done","error","cancelled"].includes(status?.stage))return false;
            for(const flag of ["placing.json","workflow-hold","recover-remote"])if(await stat(path.join(job,flag)))return false;
        }
        await transfer(root,record.id,false,record.keepArchive);
        return true;
    }finally{if(marker)await unlink(marker);}
}

async function diskUsage(dir){
    let size=0;
    for(const item of await fs.readdir(dir,{withFileTypes:true})){
        const f=path.join(dir,item.name);
        if(item.isFile())size+=(await stat(f))?.size||0;
        else if(item.isDirectory()&&(taskName.test(item.name)||item.name==="job"))size+=await diskUsage(f);
    }
    return size;
}
async function maintain(root,known,log) {
    const now = Date.now();
    const bin=path.join(root,".ps-bridge-trash");
    if((await stat(bin))?.isDirectory()){
        for(const item of await fs.readdir(bin,{withFileTypes:true})){
            if(!item.isDirectory() || !taskName.test(item.name))continue;
            if((await stat(path.join(bin,item.name,"restore")))?.isFile())
                await transfer(root,item.name,true).catch(()=>log("WARN","恢复冲突，请检查同名文件。"));
        }
    }
    const settings = await read(path.join(root,"image-cache-settings.json"));
    const mb = Number.isSafeInteger(settings?.limitMb) && settings.limitMb >= 0 && settings.limitMb <= 1000000 ? settings.limitMb : 0;
    const records = new Map(),referenced=new Set();
    const archiveDir = path.join(root,"results");
    if ((await stat(archiveDir))?.isDirectory()) {
        for (const item of await fs.readdir(archiveDir,{withFileTypes:true})) {
            if (!item.isFile() || !item.name.endsWith(".png")) continue;
            const id = item.name.slice(0,-4);
            if (!taskName.test(id)) continue;
            const image = path.join(archiveDir,item.name), recipe = path.join(archiveDir,id+".json");
            if ((await read(recipe))?.id !== id) continue;
            records.set(id,{id,archive:{image,recipe},bytes:(await stat(image))?.size || 0});
        }
    }
    for (const item of await fs.readdir(root,{withFileTypes:true})) {
        if (!item.isDirectory() || !taskName.test(item.name)) continue;
        const job = path.join(root,item.name);
        const record = records.get(item.name) || {id:item.name,bytes:0};
        const status = await read(path.join(job,"status.json"));
        const task = await read(path.join(job,"task.json"));
        if(task?.id===item.name){
            const links=[task.sourceTask,task.series,...(Array.isArray(task.manifest)?task.manifest.map(x=>x?.sourceTask):[])];
            for(const link of links)if(taskName.test(link)&&link!==item.name)referenced.add(link);
        }
        record.locked=!!(await stat(path.join(job,"keep-cache")));
        if (!["done","error","cancelled"].includes(status?.stage) || task?.id !== item.name) {
            record.blocked="任务进行中或记录不完整";
            record.protected = true;
            record.bytes=await diskUsage(job)+record.bytes;
            records.set(item.name,record);
            continue;
        }
        record.job = job;
        record.pending = status.stage==="done" && !Number.isFinite((await read(path.join(job,"placed.json")))?.placedAt);
        record.explicit = (await stat(path.join(job,"evict-image-cache")))?.isFile();
        record.keepArchive=record.explicit && (await fs.readFile(path.join(job,"evict-image-cache"),"utf8"))==="keep-archive";
        // Pending and failed jobs need explicit consent. Active jobs cannot be recycled.
        if(await stat(path.join(job,"workflow-hold")))record.blocked="工作流使用中";
        else if(await stat(path.join(job,"placing.json")))record.blocked="正在置入";
        else if(await stat(path.join(job,"recover-remote")))record.blocked="正在恢复任务";
        else if(await hasPreview(job,now))record.blocked="请先关闭预览";
        record.heldOther = !!record.blocked || ((record.pending || status.stage!=="done") && !record.explicit);
        record.protected=record.locked||record.heldOther;
        record.previewBytes=0;record.sourceBytes=0;
        for (const file of await fs.readdir(job,{withFileTypes:true})) {
            if(file.isFile()&&imageName.test(file.name)){
                const n=(await stat(path.join(job,file.name)))?.size||0;record.bytes+=n;
                if(/^placement-/.test(file.name))record.previewBytes+=n;
                else if(/^(reference|attachment|selection)/.test(file.name))record.sourceBytes+=n;
            }
        }
        records.set(item.name,record);
    }
    for(const id of referenced)if(records.has(id)){
        const linked=records.get(id);
        linked.blocked="其他任务正在引用";
        linked.heldOther=linked.protected=true;
    }
    let bytes = [...records.values()].reduce((total,item)=>total+item.bytes,0);
    let removed = 0;
    const candidates=[];
    let projected=bytes;
    for (const record of [...records.values()].sort((a,b)=>Number(a.id.split("-")[1]) - Number(b.id.split("-")[1]))) {
        if(!record.protected && mb && projected>mb*1048576){
            candidates.push(record.id);
            projected-=record.bytes;
        }
        if (settings?.review && !record.explicit)continue;
        if (record.protected || (!record.explicit && (!mb || bytes<=mb*1048576))) continue;
        try {
            if (!await removeRecord(root,record,now)) continue;
            bytes-=record.bytes;
            records.delete(record.id);
            removed++;
        } catch (error) {
            if (error.code!=="ENOENT") log("WARN",record.id+" · 成图缓存稍后重试清理。");
        }
    }
    if (removed) log("INFO","已清理 "+removed+" 项成图缓存。");
    const inventory=[...records.values()].map(({id,bytes,protected:held,heldOther,locked,previewBytes,sourceBytes,blocked,pending})=>
        ({id,bytes,held,heldOther,locked,previewBytes,sourceBytes,blocked:blocked||"",pending}));
    return {bytes,inventory,candidates,trashBytes:(await stat(bin))?.isDirectory()?await diskUsage(bin):0,protectedBytes:[...records.values()].reduce((sum,item)=>sum+(item.protected?item.bytes:0),0)};
}

module.exports = {maintain};
