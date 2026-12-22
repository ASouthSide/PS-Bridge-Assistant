const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {maintain} = require("../Image-Cache");

(async()=>{
    const temp=path.resolve(os.tmpdir());
    const root=await fs.mkdtemp(path.join(temp,"ps-bridge-cache-test-"));
    const put=(name,value)=>fs.writeFile(path.join(root,name),JSON.stringify(value));
    const exists=name=>fs.access(path.join(root,name)).then(()=>true,()=>false);
    const old="psgpt-1790000000000-a", viewing="ps bridge-1790000000001-b", pending="ps bridge-1790000000002-c";
    try {
        await fs.mkdir(path.join(root,"results"));
        for(const id of [old,viewing,pending]){
            await fs.mkdir(path.join(root,id));
            await put(path.join(id,"task.json"),{id});
            await put(path.join(id,"status.json"),{stage:"done"});
            await put(path.join(id,"pending-placement"),1);
            if(id!==pending) await put(path.join(id,"placed.json"),{placedAt:Date.now()});
            await put(path.join("results",id+".json"),{id});
            for(const file of [path.join(id,"result.png"),path.join("results",id+".png")]){
                await fs.writeFile(path.join(root,file),Buffer.alloc(350000));
            }
            await put(path.join(id,"selection.png"),["mask"]);
            await put(path.join(id,"repair-mask.png"),["repair"]);
        }
        // A newer archive must survive eviction even though its prefix sorts before the legacy one.
        const newer = "PSB-1790000000003-d";
        await put("results/"+newer+".png", ["keep"]);
        await put("results/"+newer+".json", {id:newer});
        await put("results/personal-picture.png",["keep"]);
        await put(path.join(viewing,"preview-abcd.lease"),"held");
        await put("image-cache-settings.json",{limitMb:2,review:true});
        const preview=await maintain(root,new Set(),()=>{});
        assert.deepEqual(preview.candidates,[old]);assert.ok(await exists(old));
        await put("image-cache-settings.json",{limitMb:2});
        await maintain(root,new Set(),()=>{});
        assert.ok(await exists("results/"+newer+".png"));
        assert.equal(await exists(old),false);
        await put("image-cache-settings.json",{limitMb:1});
        const stats=await maintain(root,new Set(),()=>{});
        assert.equal(await exists(old),false);
        assert.equal(await exists(path.join("results",old+".png")),false);
        assert.ok(stats.protectedBytes>1048576);
        assert.equal(stats.bytes,stats.protectedBytes);
        assert.ok(await exists(path.join(viewing,"repair-mask.png")));
        assert.ok(await exists(path.join(pending,"selection.png")));
        await fs.unlink(path.join(root,viewing,"preview-abcd.lease"));
        await maintain(root,new Set(),()=>{});
        assert.equal(await exists(viewing),false);
        assert.ok(await exists(pending));
        await put("image-cache-settings.json",{limitMb:0});
        await put(path.join(pending,"evict-image-cache"),1);
        await maintain(root,new Set(),()=>{});
        assert.equal(await exists(pending),false);
        await put(".ps-bridge-trash/"+pending+"/restore",1);
        await maintain(root,new Set(),()=>{});
        for(const n of ["result.png","task.json","selection.png","repair-mask.png","keep-cache"])assert.ok(await exists(pending+"/"+n));
        assert.ok(await exists("results/"+pending+".png"));
        await put(pending+"/evict-image-cache",1);
        await maintain(root,new Set(),()=>{});assert.ok(await exists(pending));
        await fs.unlink(path.join(root,pending,"keep-cache"));
        await maintain(root,new Set(),()=>{});
        assert.equal(await exists(pending),false);
        for(const stage of ["error","cancelled","running"]){
            const id="PSB-1790000000004-"+stage.length;
            await fs.mkdir(path.join(root,id));
            await put(id+"/task.json",{id});
            await put(id+"/status.json",{stage});
            await put(id+"/keep-cache",1);
            const info=(await maintain(root,new Set(),()=>{})).inventory.find(x=>x.id===id);
            assert.ok(info.locked);
            assert.equal(!!info.blocked,stage==="running");
            await fs.unlink(path.join(root,id,"keep-cache"));
            await put(id+"/evict-image-cache",1);
            await maintain(root,new Set(),()=>{});
            assert.equal(await exists(id),stage==="running");
        }
        assert.ok(await exists("results/personal-picture.png"));
        console.log("PASS oldest-first eviction, active preview and pending masks, manual deletion, and unrelated file preservation");
    } finally {
        assert.equal(path.dirname(root),temp);
        await fs.rm(root,{recursive:true,force:true});
    }
})().catch(error=>{console.error(error);process.exitCode=1;});
