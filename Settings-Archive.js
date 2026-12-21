"use strict";
// Only the desktop supplies paths and the DPAPI envelope, never the archive.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const header=Buffer.from("PSBRIDGE\x01"),limit=64*1024*1024;
const slots={
    "api.json":"local","desktop-design.txt":"local","appearance.txt":"local",
    "layout-order.json":"local","home.json":"local","panel-settings.json":"profile",
    "completion-sound":"profile","failure-sound":"profile","image-cache-settings.json":"root"
};
function check(ok){if(!ok)throw Error("invalid");}
function key(password,salt){
    check(typeof password==="string"&&password.trim().length>=10&&password.length<=256);
    return crypto.scryptSync(password,salt,32,{N:65536,r:8,p:1,maxmem:128*1024*1024});
}
function seal(data,password){
    const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12);
    const cipher=crypto.createCipheriv("aes-256-gcm",key(password,salt),iv);
    cipher.setAAD(header);
    return Buffer.concat([header,salt,iv,cipher.update(JSON.stringify(data),"utf8"),cipher.final(),cipher.getAuthTag()]);
}
function open(blob,password){
    const n=header.length;
    check(blob.length>n+44&&blob.subarray(0,n).equals(header));
    const decipher=crypto.createDecipheriv("aes-256-gcm",key(password,blob.subarray(n,n+16)),blob.subarray(n+16,n+28));
    decipher.setAAD(header);
    decipher.setAuthTag(blob.subarray(-16));
    const result=Buffer.concat([decipher.update(blob.subarray(n+28,-16)),decipher.final()]);
    return JSON.parse(result.toString("utf8"));
}
function read(file){
    const s=fs.lstatSync(file);check(s.isFile()&&s.size<=limit);
    return fs.readFileSync(file);
}
function decode(bytes){return JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/,""));}
function validate(items){
    check(items&&typeof items==="object"&&!Array.isArray(items)&&Object.keys(items).length);
    for(const [name,b64] of Object.entries(items)){
        check(Object.hasOwn(slots,name)&&typeof b64==="string");
        const b=Buffer.from(b64,"base64");check(b.toString("base64")===b64);
        if(!name.endsWith(".json"))continue;
        const obj=decode(b);check(obj&&typeof obj==="object"&&!Array.isArray(obj));
        if(name==="api.json")check(!obj.dpapiV1);
        if(name==="panel-settings.json"){
            check(Object.keys(obj).every(k=>k.startsWith("ps-gpt-")&&typeof obj[k]==="string"));
            if(obj["ps-gpt-panel-draft-v2"])JSON.parse(obj["ps-gpt-panel-draft-v2"]);
        }
    }
}
function save(file,content){
    const tmp=file+"."+crypto.randomUUID()+".tmp";
    try{
        fs.writeFileSync(tmp,content,{flag:"wx",mode:0o600});
        fs.renameSync(tmp,file);
    }finally{fs.rmSync(tmp,{force:true});}
}
function transfer(q){
    const file=q.file;
    check(path.extname(file).toLowerCase()===".psbridge");
    const dest=name=>path.join(q[slots[name]],name);
    if(q.action==="export"){
        const items={};
        for(const name of Object.keys(slots)){
            const source=dest(name);
            if(name==="api.json"){
                if(q.api)items[name]=q.api;
                else check(!fs.existsSync(source));
            }else if(fs.existsSync(source))items[name]=read(source).toString("base64");
        }
        validate(items);
        const blob=seal(items,q.password);
        check(blob.length<=limit);
        save(file,blob);
        return {count:Object.keys(items).length};
    }
    const raw=read(file),hash=crypto.createHash("sha256").update(raw).digest("hex");
    const items=open(raw,q.password);
    validate(items);
    const api=items["api.json"];
    if(q.action==="inspect")return {hash,count:Object.keys(items).length,api};
    check(q.action==="apply"&&q.hash===hash);
    const writes=new Map();
    for(const [name,text] of Object.entries(items)){
        let data=Buffer.from(text,"base64");
        if(name==="api.json"){
            const sealed=JSON.parse(q.sealed);
            check(typeof sealed.dpapiV1==="string"&&sealed.dpapiV1.length>0);
            data=Buffer.from(JSON.stringify({dpapiV1:sealed.dpapiV1}));
        }
        if(name==="panel-settings.json"){
            const profile=decode(data);
            profile["ps-gpt-folder-v1"]=q.root;
            profile["ps-gpt-browse-subdir"]="";
            data=Buffer.from(JSON.stringify(profile));
            writes.set(path.join(q.profile,"panel-settings.backup.json"),data);
        }
        writes.set(dest(name),data);
    }
    const undo=[];
    try{
        for(const [target,bytes] of writes){
            fs.mkdirSync(path.dirname(target),{recursive:true});
            const old=fs.existsSync(target)?read(target):null;
            if(path.basename(target)==="api.json"&&old)check(decode(old).dpapiV1);
            save(target,bytes);
            undo.push(()=>old?save(target,old):fs.unlinkSync(target));
        }
    }catch(e){
        for(const revert of undo.reverse())revert();
        throw e;
    }
    return {count:Object.keys(items).length};
}
if(require.main===module){
    try{
        const request=JSON.parse(fs.readFileSync(0,"utf8"));
        process.stdout.write(JSON.stringify(transfer(request)));
    }catch{process.exitCode=1;}
}
module.exports={transfer};
