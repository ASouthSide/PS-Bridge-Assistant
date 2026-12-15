"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");

const taskName = /^psgpt-\d{13}-[a-f0-9]+$/;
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

async function removeRecord(record,known,now) {
    const job = record.job;
    const lockName = job && path.join(job,"cache-deleting");
    let lock;
    if (lockName) {
        const active = await stat(lockName);
        if (active && (!active.isFile() || now-active.mtimeMs<leaseDuration)) return false;
        if (active) await unlink(lockName);
        try { lock = await fs.open(lockName,"wx"); }
        catch(error) { if (error.code==="EEXIST" || error.code==="ENOENT") return false; throw error; }
    }
    let removed = false;
    try {
        if (await hasPreview(job,now)) return false;
        if (record.archive) {
            await unlink(record.archive.image);
            await unlink(record.archive.recipe);
        }
        if (job) {
            const entries = await fs.readdir(job,{withFileTypes:true});
            for (const entry of entries) {
                if (entry.isFile() && !controlNames.includes(entry.name) &&
                    (known.has(entry.name) || imageName.test(entry.name) || leaseName.test(entry.name))) {
                    await unlink(path.join(job,entry.name));
                }
            }
            for (const file of controlNames) if ((await stat(path.join(job,file)))?.isFile()) await unlink(path.join(job,file));
        }
        removed = true;
    } finally {
        if (lock) {
            await lock.close();
            await unlink(lockName);
            if (removed) await fs.rmdir(job).catch(error=>{if(!["ENOENT","ENOTEMPTY","EEXIST"].includes(error.code))throw error;});
        }
    }
    return removed;
}

async function maintain(root,known,log) {
    const now = Date.now();
    const settings = await read(path.join(root,"image-cache-settings.json"));
    const mb = Number.isSafeInteger(settings?.limitMb) && settings.limitMb >= 0 && settings.limitMb <= 1000000 ? settings.limitMb : 0;
    const records = new Map();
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
        if (status?.stage !== "done" || task?.id !== item.name) {
            record.protected = true;
            if (record.archive) records.set(item.name,record);
            continue;
        }
        record.job = job;
        record.pending = !Number.isFinite((await read(path.join(job,"placed.json")))?.placedAt);
        record.explicit = (await stat(path.join(job,"evict-image-cache")))?.isFile();
        record.protected = await hasPreview(job,now) || (record.pending && !record.explicit);
        for (const file of await fs.readdir(job,{withFileTypes:true})) {
            if (file.isFile() && imageName.test(file.name)) record.bytes += (await stat(path.join(job,file.name)))?.size || 0;
        }
        records.set(item.name,record);
    }
    let bytes = [...records.values()].reduce((total,item)=>total+item.bytes,0);
    let removed = 0;
    for (const record of [...records.values()].sort((a,b)=>a.id.localeCompare(b.id))) {
        if (record.protected || (!record.explicit && (!mb || bytes<=mb*1048576))) continue;
        try {
            if (!await removeRecord(record,known,now)) continue;
            bytes-=record.bytes;
            records.delete(record.id);
            removed++;
        } catch (error) {
            if (error.code!=="ENOENT") log("WARN",record.id+" · 成图缓存稍后重试清理。");
        }
    }
    if (removed) log("INFO","已清理 "+removed+" 项成图缓存。");
    return {bytes,protectedBytes:[...records.values()].reduce((sum,item)=>sum+(item.protected?item.bytes:0),0)};
}

module.exports = {maintain};
