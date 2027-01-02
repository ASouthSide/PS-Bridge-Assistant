const node = window.cep_node;
const disk = node.require("fs");
const path = node.require("path");
const buffers = node.require("buffer").Buffer;
const formats = { binary: "binary" };
const panelVersion = "1.0.0.8";
const taskIdPattern = /^(?:PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+$/;
function newTaskId() {
    return "PSB-" + Date.now() + "-" + node.require("crypto").randomBytes(8).toString("hex");
}
function displayTaskName(name) {
    return name.replace(/\bpsgpt-(?=\d{13}-[a-f0-9]+\b)/g, "ps bridge-");
}
function newestTaskFirst(a, b) {
    function time(name) {
        const match = /^(?:PSB|ps bridge|psgpt)-(\d{13})-/.exec(name);
        return match ? Number(match[1]) : 0;
    }
    return time(b.name) - time(a.name) || b.name.localeCompare(a.name);
}
function hideHostResizeGripper() {
    const runtime = node.require("process");
    if (runtime.platform !== "win32") return;
    const extension = decodeURIComponent(window.__adobe_cep__.getSystemPath("extension"))
        .replace(/^file:\/+/i,"").replace(/^\/(?=[a-z]:)/i,"");
    const native = path.join(extension,"PS Bridge Panel.exe");
    if (disk.existsSync(native)) {
        const child = node.require("child_process").spawn(native,[String(runtime.pid)],{windowsHide:true,stdio:"ignore"});
        child.on("error",error=>console.warn(error.message));
        child.unref();
        return;
    }
    const script = path.join(extension,"Hide-ResizeGripper.ps1");
    if (!disk.existsSync(script)) return;
    const executable = path.join(runtime.env.SystemRoot || "C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
    const helper = node.require("child_process").spawn(executable,
        ["-NoProfile","-NonInteractive","-WindowStyle","Hidden","-ExecutionPolicy","Bypass","-File",script,"-CepProcessId",String(runtime.pid)],
        {windowsHide:true,detached:true,stdio:"ignore"});
    helper.on("error",error=>console.warn(error.message));
    helper.unref();
}
class Entry {
    constructor(nativePath) { this.nativePath = nativePath; }
    get name() { return path.basename(this.nativePath); }
    get isFile() { return disk.lstatSync(this.nativePath).isFile(); }
    async getEntry(name) {
        const file = path.join(this.nativePath, name);
        if (!disk.existsSync(file)) throw Error("文件不存在：" + name);
        return new Entry(file);
    }
    async getEntries() { return disk.readdirSync(this.nativePath).map(name => new Entry(path.join(this.nativePath, name))); }
    async createFile(name) { return new Entry(path.join(this.nativePath, name)); }
    async createFolder(name) {
        const dir = path.join(this.nativePath, name);
        disk.mkdirSync(dir);
        return new Entry(dir);
    }
    async read(options) {
        if (!options || options.format !== formats.binary) return disk.readFileSync(this.nativePath, "utf8");
        const data = disk.readFileSync(this.nativePath);
        return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    }
    async write(data) {
        disk.writeFileSync(this.nativePath, typeof data === "string" ? data : buffers.from(data));
    }
    async delete() {
        if (disk.lstatSync(this.nativePath).isDirectory()) disk.rmdirSync(this.nativePath);
        else disk.unlinkSync(this.nativePath);
    }
}
function pick(result) {
    const data = result && result.data;
    const selected = Array.isArray(data) ? data[0] : data;
    return typeof selected === "string" && selected ? new Entry(selected) : null;
}
const fs = {
    async getFolder() { return pick(window.cep.fs.showOpenDialog(false, true, "选择交接目录")); },
    async getEntryForPersistentToken(value) {
        if (!disk.statSync(value).isDirectory()) throw Error("交接目录不存在。");
        return new Entry(value);
    },
    async createPersistentToken(entry) { return entry.nativePath; },
    async getFileForOpening({ types }) { return pick(window.cep.fs.showOpenDialog(false, false, "打开文件", "", types)); },
    async getFileForSaving(name, { types }) { return pick(window.cep.fs.showSaveDialogEx("保存文件", "", types, name)); }
};
function photoshopCall(method, values) {
    const base = decodeURIComponent(window.__adobe_cep__.getSystemPath("extension"))
        .replace(/^file:\/+/i, "").replace(/^\/(?=[a-z]:)/i, "").replace(/\\/g, "/");
    // Rebuild missing ExtendScript globals before dispatch. Never retry an operation
    // after dispatch: it could already have changed the user's document.
    return '(function(){try{' +
        'var folder=' + JSON.stringify(base) + ';' +
        'function load(name){var f=new File(folder+"/"+name);' +
        'if(!f.exists)throw Error("缺少插件脚本 "+name);' +
        'f.encoding="UTF-8";if(!f.open("r"))throw Error("无法读取 "+name);' +
        'var src;try{src=f.read();}finally{f.close();}eval(src);}' +
        'var g=$.global, name=' + JSON.stringify(method) + ';' +
        'if(!g.PSGPT || typeof g.PSGPT[name]!=="function" || g.PSGPT.selectionRevision!==16)load("photoshop.jsx");' +
        'return g.PSGPT[name](' + values.join(",") + ');' +
        '}catch(e){return "ERR|"+e.message+(e.line?"（JSX "+e.line+"）":"");}}())';
}
function host(method, args) {
    const values = args.map(value => JSON.stringify(value).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029"));
    return new Promise((resolve, reject) => {
        window.__adobe_cep__.evalScript(photoshopCall(method, values), result => {
            if (typeof result !== "string" || !result.startsWith("OK|")) {
                reject(Error(result && result.startsWith("ERR|") ? result.slice(4)
                    : "Photoshop 未能执行 " + method + "，请关闭弹窗或结束当前编辑后重试。" + (result || "")));
                return;
            }
            resolve(result.slice(3));
        });
    });
}
async function getContext() {
    const [version, id, width, height, sessionId] = (await host("context", [])).split("|");
    return { version, sessionId, doc: id ? { id: Number(id), width: Number(width), height: Number(height) } : null };
}
async function capture(job, doc, kind, fileName = "") {
    if (kind === "text") return null;
    if (!doc) throw Error("参考图或局部重绘需要打开 Photoshop 文档。");
    const result = await host("capture", [job.nativePath, doc.id, kind, fileName, window.PSStudio?.region() || null]);
    if (!result) return null;
    const [left, top, right, bottom] = result.split(",").map(Number);
    return { left, top, right, bottom };
}
function layerInfo(task, id) {
    return [id, task.presetName || "", task.providerName || task.provider || ""];
}
function placementOptions(repaired = false, tone = null) {
    return { match: true, smartObject: $("placeSmartObject").checked, align: $("autoAlignBackground").checked,
        mask: $("autoPlacementMask").checked ? $("placementMaskMode").value : "", repaired, tone,
        editable: tone?.kind==="channels" || !!$("editableTone")?.checked, skin: !!$("protectSkin")?.checked, colorSettings: matchSettings() };
}
async function place(job, task, result, repaired = false, savedOptions = null) {
    const bounds = task.bounds;
    const context=await getContext();
    if(task.documentId&&task.photoshopSession&&context.sessionId!==task.photoshopSession)
        throw Error("发起时的 Photoshop 文档已经关闭。");
    const session=context.sessionId;
    let tone = null, analysis;
    if(task.documentId && !task.transparentFx) try{
        analysis=await readPlacementAnalysis({job,task,result},repaired);
        tone=analysis.tone;
    }catch(_){tone={kind:"skip",reason:"无法验证原图基准"};}
    const options = savedOptions ? {...placementOptions(),...savedOptions,match:true,repaired,tone} : placementOptions(repaired,tone);
    // The stored choice belongs to the submitted task, not the current UI.
    options.smartObject=!!options.smartObject;
    options.transparentFx=task.transparentFx===true;
    delete options.subject;
    if(options.align && analysis && (task.kind==="layer"||task.kind==="selection")){
        try{
            const ref=path.join(job.nativePath,"reference.png");
            // The submitted layer may differ from the flattened background.
            const useReference=!task.frame && disk.existsSync(ref);
            let base=useReference?await loadLocalImage(ref):analysis.original;
            if(!useReference&&bounds){
                const {sx,sy,sw,sh}=analysis;
                const c=document.createElement("canvas"),factor=Math.min(1,900/Math.max(sw,sh));
                c.width=Math.max(1,Math.round(sw*factor));c.height=Math.max(1,Math.round(sh*factor));
                c.getContext("2d").drawImage(base,sx,sy,sw,sh,0,0,c.width,c.height);
                base=c;
            }
            const plan=PSPixels.subjectPlan(analysis.result,base);
            if(plan)options.subject=plan;
        }catch(e){console.warn("主体特征不足，使用 Photoshop 对齐。")}
    }
    if(tone?.kind==="channels")options.editable=true;
    options.session=session;
    options.series=task.series||"";
    if (window.PSStudio) writeCacheJson(job,"placing.json",{options,started:Date.now()});
    const response = await host("placeRetained", [job.nativePath, task.documentId || 0, task.documentWidth || 0, task.documentHeight || 0,
        task.kind, bounds ? [bounds.left, bounds.top, bounds.right, bounds.bottom].join(",") : "",
        result.width, result.height, ...layerInfo(task, task.id), options]);
    const [documentId,layerId,name,warning,colorStatus,colorPreview,parentId,roundId,alignment] = response.split("|");
    if(!Number(documentId) || !Number(layerId))throw Error("未能确认图层编号，请核对 Photoshop 后重试。");
    return {documentId:Number(documentId),layerId:Number(layerId),name:decodeURIComponent(name),warning,options,colorStatus,alignment,colorPreview:colorPreview==="1",session,parentId:+parentId||0,roundId:+roundId||0};
}
const $ = id => document.getElementById(id);
const fields = ["prompt", "kind", "model", "size", "quality", "background"];
// Keep CEP IME candidates local to the focused editor until Windows commits the string.
const composingFields=new WeakSet();
function typingChinese(field){return !!field&&composingFields.has(field)}
document.addEventListener("compositionstart",e=>composingFields.add(e.target),true);
document.addEventListener("compositionend",e=>{
    composingFields.delete(e.target);
    if(e.target.id==="prompt"&&(appliedPreset||activePresetCard))clearAppliedPreset();
    if(draftFields.includes(e.target.id))queueMicrotask(()=>saveDraft(e));
},true);
document.addEventListener("focusout",e=>composingFields.delete(e.target),true);
let lastCompositionEnd=0;
document.addEventListener("compositionend",()=>{lastCompositionEnd=Date.now()},true);
function compositionShortcut(e){return e.isComposing||e.keyCode===229||typingChinese(e.target)||(e.key==="Enter"&&Date.now()-lastCompositionEnd<100)}
document.addEventListener("keydown",e=>{
    if((e.isComposing||e.keyCode===229||typingChinese(e.target))&&e.target.matches?.("textarea,input,[contenteditable]"))
        e.stopPropagation();
},true);
const sourceBits = { sourcePrompt:1, sourceLayer:2, sourceSelection:4, sourceLocal:8 };
const legacySources = {text:1, promptImages:9, imagesOnly:8, layer:3, layerOnly:2, selection:13, edit:13};
const combinedSources = [...Array.from({length:16}, (_, i) => "mix-" + i),
    ...[4,5,6,7,12,13,14,15].map(bits => "redraw-" + bits)];
const kinds = [...Object.keys(legacySources), ...combinedSources];
for (const value of combinedSources) {
    const item = document.createElement("option");
    item.value = item.textContent = value;
    $("kind").appendChild(item);
}
function sourceMaterials(source) {
    const bits = legacySources[source] ?? Number(String(source).split("-")[1]);
    return { prompt:!!(bits & 1), layer:!!(bits & 2), selection:!!(bits & 4),
        local:!!(bits & 8) && (!["selection", "edit"].includes(source) || references.length > 0),
        redraw:source === "edit" || String(source).startsWith("redraw-") };
}
function syncSourceControls(source) {
    $("sourcePrompt").checked = source.prompt;
    $("sourceLayer").checked = source.layer;
    $("sourceSelection").checked = source.selection;
    $("sourceLocal").checked = source.local;
    $("sourceRedraw").checked = source.selection && source.redraw;
    $("sourceRedrawLabel").hidden = !source.selection;
}
function updateSourceControls() {
    const bits = Object.entries(sourceBits).reduce((mask, [id, bit]) => $(id).checked ? mask | bit : mask, 0);
    $("kind").value = ((bits & 4) && $("sourceRedraw").checked ? "redraw-" : "mix-") + bits;
    $("kind").dispatchEvent(new Event("change"));
}
for (const id of [...Object.keys(sourceBits), "sourceRedraw"]) $(id).addEventListener("change", updateSourceControls);
function setSourceControlsDisabled(disabled) {
    for (const id of [...Object.keys(sourceBits), "sourceRedraw"]) $(id).disabled = disabled;
}
const presetKey = "ps-gpt-presets-v1";
const defaultCategories = ["人像", "场景", "道具", "特效", "我的"];
const defaultLibrary = [
    ["人像","瓷感净肤","保留面部骨相、痣和表情，淡化零散痘印与鼻翼泛红。额头与脸颊呈柔和的瓷面漫反射，保留细小毛孔与原有明暗交界，避免蜡感、油亮和一片白。"],
    ["人像","自然润颜","以原片肤色为准，局部均匀眼下、嘴角和脸颊色差，顺应现有光线轻提凹陷暗部。保留眼袋结构、细纹和皮肤颗粒，不改脸型、表情、发际线及背景。"],
    ["人像","细描眼唇","沿原有眼型梳理睫毛和眼线，保留真实眼神光，唇峰与唇纹清晰。妆色延续原片，左右眼透视一致，不改变眼睛大小、眉形与面部轮廓。"],
    ["人像","微风扬发","根据衣摆与环境判断风向，从发根到发梢逐步增加弧度。大束定形、少量细丝收尾，发饰和贴脸发根固定，保留原发色与逆光，不遮住眼睛。"],
    ["人像","衣袂迎风","固定肩线、腰带和受力点，让宽松衣袖、披风或裙摆顺同一阵风展开。褶皱沿布料经纬延伸，保留图案、缝线与厚度，重建内侧阴影，姿势和镜头不变。"],
    ["人像","轻度战损","在衣摆、护甲边缘和受力处增加少量磨损、焦边与灰尘，损伤尺度随透视递减。保留角色辨识度、服装完整覆盖和材质差异，不增加伤口或血迹。"],
    ["人像","人像复焦","仅修复轻微失焦和拖影，优先恢复瞳孔边界、睫毛、唇纹与相邻发丝。以现有五官为依据，不虚构细节，保留背景虚化、镜头颗粒和人物身份。"],
    ["人像","上衣塑形","只调整成年模特上衣的立体裁剪与受力关系，让胸前面料更贴合，顺着原有曲线整理接缝和明暗。保持身体比例、衣领与覆盖范围，避免拉伸印花和周围环境。"],
    ["人像","柔润肤光","沿原主光方向，在受光皮肤的凸起处添加薄而连续的柔亮反射。高光随曲面衰减，保留毛孔、肤色与暗部层次，避开眼白、布料和头发。"],
    ["人像","学院风换装","将服饰改为学院风衬衫、合身外套与百褶裙，提取原服装的主色和装饰元素。保持人物年龄、姿势、遮挡与背景不变，衣领、袖口和褶线符合人体结构。"],
    ["人像","写实游戏人像","以原人物为建模依据，转为写实游戏过场风格。保留五官比例和神态，以皮肤次表面散射、分层发束和布料微纹理塑造体积，沿用原镜头与布光。"],
    ["人像","厚涂肖像","沿面部结构组织大色块，在眼睑、唇缘与发梢保留精细笔触，暗部使用柔和边缘。延续原有配色与光比，保留身份、姿态和构图，避免大面积涂抹模糊。"],
    ["人像","五官微调","依照用户指定的面部区域和角色参考，轻调整理五官转折与面部比例。保留原表情、视线、脸部朝向和辨识特征，发饰与耳朵轮廓连续，不改动其他人物。"],
    ["人像","发丝重建","按原发型分区梳理发束，从发根生长方向延伸至发梢。重建粗细变化、叠压阴影与细长反光，保留发量、分缝、渐变色和发饰，避免塑料亮条与重复纹理。"],
    ["人像","净理碎发","只移除横穿眼睛、嘴角及外轮廓突兀的零散乱发，按邻近皮肤和背景补齐遮挡。保留自然胎毛、鬓角和必要的逆光细丝，不削薄主体发量。"],
    ["人像","腰身线条","以原有骨架和姿势为约束，细调腰侧衣料线条及明暗过渡，保持肩胯比例自然。检查手臂、腰带和背景直线，避免局部扭曲。"],
    ["人像","腹部明暗","依照原姿势及肌肉走向，用低对比度明暗描绘腹部中线和两侧起伏，过渡随主光自然变化。保留肤色和真实纹理，不画硬线或夸大肌肉。"],
    ["人像","织物透光","按指定颜色和厚度调整腿部织物，保留原有覆盖范围和花纹。膝盖与脚踝处体现拉伸后的纤维疏密，透光和反射随曲率变化，消除摩尔纹。"],
    ["人像","旗袍衬里修整","整理旗袍开衩附近突兀的衬里边缘，用相邻面料的色泽、织纹和滚边衔接。维持原有衣物覆盖、开衩高度和姿态，保留自然内侧阴影。"],
    ["人像","腿部匀光","平衡腿部零散光斑与不规则色差，保留膝盖、脚踝的骨点和肌肉转折。保留自然阴影、肤色与衣物投影，不拉长腿部或抹去全部皮肤纹理。"],
    ["人像","消除绿标","仅清除人为画出的绿色引导笔迹，依照笔迹两侧的材质、结构与明暗补齐内容。保留场景里真实的绿色物体，边缘不留绿色溢色。"],
    ["场景","展厅净场","清除主角身后的人群、摄影灯、柔光箱、摊位杂物和散落线缆。延续展厅地砖、墙面与天花板透视，保留主体、服装、道具、原有投影与色温，不更换场地。"],
    ["场景","移除梯架","移除画面中的梯架及其投影，按周围纹理重建被遮挡的地面或墙面。仔细保留与梯架交叠的鞋底、衣摆、手指和道具，人物位置不变。"],
    ["场景","地垫清除","去掉脚下的毯子、地垫及卷边阴影，沿周边地面铺装方向补回纹理。保留鞋底和裙摆轮廓，在接触点恢复自然投影，避免漂浮。"],
    ["场景","路人消除","保留主角及与其互动的同伴，仅移除无关行人、残留肢体及对应倒影。用连续的地面、栏杆或墙面接回空缺，保持原景深、透视和光线。"],
    ["场景","清除灯具","移除穿帮的灯架、反光板、柔光箱及相连电线，按环境补全遮挡。保留灯光已经形成的主体照明、眼神光和自然投影。"],
    ["场景","人景融合","参照环境光方向、色温与远近雾化，修正人物边缘反光、脚底接触影和地面倒影。匹配背景颗粒与清晰度，保留人物身份、位置和背景结构，消除白边。"],
    ["场景","灰阶景深图","按相机距离输出单通道观感的灰阶深度图，近白远黑。同一表面保持平滑的深度变化，轮廓处准确分离前后景，忽略物体原色、图案和光照，不加图例。"],
    ["场景","分区色块图","按人物、头发、服装、道具、地面和背景划分可见区域，各类别使用互不相同的纯色平涂。轮廓严格对齐原图，无渐变、阴影、文字或描边。"],
    ["场景","表面法线图","按可见表面朝向绘制切线空间法线贴图，正面平坦区域接近 RGB(128,128,255)。保留褶皱、倒角与曲面转折，去除材质本色、投影和高光。"],
    ["场景","白模遮蔽","将画面还原为哑光白模，保留相机透视和物体轮廓。用灰阶表现缝隙、交叠、接触点的环境遮蔽，开阔表面保持干净，去掉色彩与直接光斑。"],
    ["场景","背景净化","仅清理干扰主体的零散物品、垃圾与杂乱标识，保留场景的主要陈设、建筑和空间层次。补全重复纹理时避免克隆痕迹，保持人物和原片色调。"],
    ["场景","纯色清场","准确分离主角、发丝、服饰与手持道具。将其余所有人物、物件、墙体和地面纹理替换为统一无图案的纯色，优先使用指定底色，否则取背景主色。不要留下场景结构或新增道具。"],
    ["场景","高清细化","按所选输出尺寸恢复织物、发丝与建筑细节，减轻压缩块和锯齿。保留原构图、明暗、肤质、景深与自然颗粒，不新增文字、过锐光边或虚假纹理。"],
    ["场景","雨后暮色","将背景光线调整为雨后阴天，远处降低对比度，地面保留少量湿润反射。暗部偏冷、暖光克制，肤色保持自然，保留主体动作和场景布局。"],
    ["道具","金属反射","仅改变指定道具的表面材质，边缘形成窄亮的倒角反射，平面映出环境色，暗部保留拉丝细纹。保留道具比例、握持关系、雕刻和文字。"],
    ["道具","道具精雕","保留道具的外形、图案和视角，把平淡的表面细化为影视级立体材质。区分金属、皮革和磨砂区域，按主光补足细小反光、磨损与接缝阴影。"],
    ["道具","刃上流火","火焰紧贴武器刃口向上卷起，根部明黄、外缘橙红，少量火星顺气流散开。保留武器造型与握持姿势，在相邻表面留下克制的暖色反射，避开面部。"],
    ["道具","道具合成","以第一张图为底，将后续参考里的指定道具按实际尺度放在手中或指定位置。对齐透视、握姿和遮挡，匹配色温、景深与接触影，不带入参考图的其他背景。"],
    ["道具","同款绒偶","按主角的发型、服装和标志性配饰制作小型绒布玩偶，保持刺绣五官、短绒纹理和柔软体积。按指定数量分散摆放，彼此轮廓清楚，姿态各异，接地投影自然，不遮挡主角。"],
    ["道具","衣料熨平","消除布料上零碎的挤压折痕，保留关节、腰部和受力点必要的结构褶皱。缝线、图案、纽扣与材质反光连续，维持衣物原有剪裁。"],
    ["道具","衣装合体","沿肩线、袖口与腰侧整理多余的堆布，使衣料自然贴合原有体态。保留松量与活动空间，避免穿模，衣物覆盖、图案比例和身体轮廓不变。"],
    ["道具","定制底座","沿绿色引导范围在脚下建立有实际厚度的展示底座，材质按角色风格选择石材或金属。顶面符合地面透视，鞋底接触影准确，清除绿色笔迹，保留人物比例。"],
    ["道具","圈选替物","仅替换绿圈标注的物体，准确还原参考物的外形、色彩与标识。沿原物占位匹配透视、遮挡和接触影，清除标线及旧物残影，不改动圈外主体。"],
    ["道具","平面立体化","将二维图案转换成立体渲染素材，保留原轮廓、配色和识别符号。为不同部件补足厚度、倒角和合理的前后关系，以柔光、接触影与环境反射呈现体积。"],
    ["道具","隐去支撑","移除道具周围的透明支架、鱼线、固定胶带和夹具，重建被遮挡的边缘、纹理和阴影。保留道具本身的连接件、手指与反光，不改变原有位置。"],
    ["特效","层叠晨雾","在中远景加入低密度晨雾，沿地形分层，光源方向呈淡淡透光。近景清透，雾气随距离渐浓，主体眼睛与面部不被遮挡，避免整幅泛白。"],
    ["特效","轨迹火焰","沿绿色笔迹的走向与宽度布置火焰，火芯亮黄，边缘橙红，以疏密不同的火星收尾。火舌随气流弯曲，匹配前后遮挡，彻底移除引导色。"],
    ["特效","轨迹雷光","以绿色引导线为主路径绘制冷白电弧，外围有窄幅蓝紫辉光，次级分支逐渐变细、衰减。保留清晰中轴和明暗层次，避免整幅过曝，不残留绿色。"],
    ["特效","定向发流","以红箭头为风向和曲率参考，让发梢沿指示路径延展，发根与发饰保持稳定。发束由粗到细自然分离，光泽与原发色一致，清除所有箭头和标记。"],
    ["特效","勾边柔光","根据环境主光，在背光侧的发丝、肩线与衣物边缘加入窄而柔和的轮廓光。暗面适度补光，保留原有光比和皮肤色相，不形成等宽白描边。"],
    ["特效","镜头散景","保持焦平面内的人物和道具清晰，前后景按实际距离逐渐虚化。点光源形成自然散景，发丝边缘过渡准确，避免主体周围出现抠图光晕。"],
    ["特效","电影光调","按原场景建立统一的冷暖关系，主光保留层次，暗部略收饱和度，高光平滑滚降。保持肤色、服饰关键配色与原画幅，不添加黑边、字幕或水印。"]
];
const renamedPresets = new Map([
    ["磨皮修脸","瓷感净肤"],
    ["自然精修","自然润颜"],
    ["自然感修容","自然润颜"],
    ["精致妆容","细描眼唇"],
    ["飘动头发","微风扬发"],
    ["飘动衣物","衣袂迎风"],
    ["战损伤痕","轻度战损"],
    ["人像去糊","人像复焦"],
    ["丰胸丰乳","上衣塑形"],
    ["胸部饱满优化","上衣塑形"],
    ["皮肤抹油","柔润肤光"],
    ["全身抹油光泽","柔润肤光"],
    ["换装JK","学院风换装"],
    ["三维质感修容","写实游戏人像"],
    ["厚涂质感修容","厚涂肖像"],
    ["面部特征重塑","五官微调"],
    ["头发写实优化","发丝重建"],
    ["发丝细节重绘","发丝重建"],
    ["全局去除碎发","净理碎发"],
    ["清理碎发","净理碎发"],
    ["沙漏身材优化","腰身线条"],
    ["柔和马甲线","腹部明暗"],
    ["丝袜质感替换","织物透光"],
    ["丝袜厚度调整","织物透光"],
    ["旗袍透肉还原","旗袍衬里修整"],
    ["腿部光影磨皮","腿部匀光"],
    ["移除绿引","消除绿标"],
    ["漫展去杂","展厅净场"],
    ["去除梯子","移除梯架"],
    ["去除毯子","地垫清除"],
    ["去除路人","路人消除"],
    ["去除路人（原版）","路人消除"],
    ["去除灯架","清除灯具"],
    ["人物融景","人景融合"],
    ["人物融景（原版）","人景融合"],
    ["深度图","灰阶景深图"],
    ["语义分割图","分区色块图"],
    ["法线贴图","表面法线图"],
    ["环境光遮蔽图","白模遮蔽"],
    ["背景杂物清理","背景净化"],
    ["背景去杂","背景净化"],
    ["清空背景","纯色清场"],
    ["画质提升放大","高清细化"],
    ["图像细化","高清细化"],
    ["伤感颓废氛围","雨后暮色"],
    ["道具金属","金属反射"],
    ["道具转3D","道具精雕"],
    ["材质增强","道具精雕"],
    ["武器燃烧","刃上流火"],
    ["溶图多图","道具合成"],
    ["FuFu玩偶","同款绒偶"],
    ["去除衣物褶皱","衣料熨平"],
    ["衣物紧身贴合","衣装合体"],
    ["生成写实底座","定制底座"],
    ["圈定物品替换","圈选替物"],
    ["二维转三维","平面立体化"],
    ["清理穿帮","隐去支撑"],
    ["添加晨雾","层叠晨雾"],
    ["火焰绿引","轨迹火焰"],
    ["雷电绿引","轨迹雷光"],
    ["按向生成飘发","定向发流"],
    ["补光与轮廓光","勾边柔光"],
    ["景深氛围","镜头散景"],
    ["电影氛围","电影光调"]
]);
const originalDigests = new Map([
    ["磨皮修脸","f8c052e8426503af5cffb241e59d2e8711f07ed41670b602df2d186164dc4499"],
    ["飘动头发","0771e4e7ab1de8d3c9987e3a5f65f1c469aa5652b2805bb37f58c5902169a9e8"],
    ["飘动衣物","a7159fd0d29082c3974be2d1a4e69d72f1a8b591b9d4a19fe40bb356a1eac367"],
    ["战损伤痕","0d4c6b86841f166f0f08a279ca1f7dd9d436a3cf1bfbfaea2ded2a0d8bdd50d4"],
    ["人像去糊","8dc8fb34a04d7d6b9ed623ded773e7646a2a4c8417f25f47c14abb50603c4416"],
    ["丰胸丰乳","98b8d4264299558e3614716e79a7a0c0283fa0f19aee92b27eb8c139a8d5434f"],
    ["皮肤抹油","8349b827ded1b0fab1231ed01dc639a9251e7f26096e09fac81fc247f6792272"],
    ["换装JK","93bffcdf34f217fcdb6b99cf804ee160e99be3706bf06fe80431dc9af9e1e697"],
    ["自然感修容","895e2e73c3df66c07d398dd14a98a84527bcf139356a79d1211bca3e7bd8e822"],
    ["三维质感修容","771236c7b1454584b53d330063274d4503b6b33751b11602f78f8790c0270bda"],
    ["厚涂质感修容","890980126c6dc03812d0e19b8b21d1867b38a9c0a7dc854129be00dd5d3fd41d"],
    ["面部特征重塑","25f518ec6f8e7bdf727793dff1d756840565d30739bd12a30de6a61e91168c58"],
    ["头发写实优化","f15965276b9ef82e1574c4871a03bbce0eb665048fa2535bf006a17c3b746e72"],
    ["全局去除碎发","361862abaf84eec39d63427a3c89555f8f9030a8bb8afa2ee5b7d468a0b490e1"],
    ["发丝细节重绘","0badeeb9eed3cef7bdd800346b5bdd7d13665fc12b02e86181c35d23dfa70ee7"],
    ["胸部饱满优化","2b689618744e75e6fdfba63f0fe81b61f52011a7b75dff55ed628ec618cb56cd"],
    ["沙漏身材优化","ffdf21be2a6cbe5e63cd0e90bfe974531df8e09e3673b8f23616356485e94e6c"],
    ["柔和马甲线","8f339091226cddec5792384fde5dbef239f696a6b06eb222284da46445cb2ef6"],
    ["全身抹油光泽","05a1db6adcee11cca864d04461d05daece50528459529da2d4bf91f135195693"],
    ["丝袜质感替换","89ce148e0d6c42eaf72ef78638b71a1841e9c7ca62158dace364c68ac6caff17"],
    ["丝袜厚度调整","2217defd5e449f2f17e578da3be7e5f654d28f4d467888b8aa6c406107c57f4d"],
    ["旗袍透肉还原","b9200614b5332031a2ed753bf2501f92f8cb12e6a85169bc69fd3d0aa989a3d7"],
    ["腿部光影磨皮","d640d7dc0471e08978ddf75372bdcacc51104640266ec729208e94f8cf7255db"],
    ["移除绿引","e157416995ffb55921e93ddbdb79b4eab1b0a645220b6d73ee375709e445d3f0"],
    ["自然精修","d83670823452b15929498a779579c642c4466af7b8ca6ada4ff5b6d54e86c7b7"],
    ["清理碎发","f269614f612f33de1bc338f658bed82ba91fd655e5eeed6f43aa6dc4f0fc753d"],
    ["精致妆容","6401ef3836dee8ee7dfe4432b8abdf9caeb48e20deddfa326be7ca4697291cf5"],
    ["漫展去杂","e7674160f3e5efc8a6788f0cb93c28967f3a39d751b53250e357a730ecff3837"],
    ["去除梯子","e04b83cfea78d59adf0793ef827b6a53df077ab568e4c925f5bf1751edffd76f"],
    ["去除毯子","17743c325b8f17cd7db908ec86e4d04bc06573f2d726b240fd9b9ec406271a51"],
    ["去除路人","641b32fa4472f166e8c161a1f68f24aa39526762304635053d3d44e8c2487cd1"],
    ["人物融景","f9022ebaf6bec15200074a5ed793fdaf02f3033886fa8e4e489d30a8c5f1b2c7"],
    ["深度图","5c67191e4c46869213443d00ffae4ed6891b1e9dea27390667bd0906c01d47ef"],
    ["语义分割图","08c326bbaf6c1d81cbda1fb552042c618d114d043a8e9c33212e0f2062739913"],
    ["法线贴图","e3bd7ec27952ae79d072a86552d560eb1c2e874cacafa8d0ad4e5d9c4ca8a2b0"],
    ["环境光遮蔽图","9e8c6218b914a054961e3edd8e7054fab1081c9f09bacc673e0cb67c878f4ae8"],
    ["背景杂物清理","d40b175cdc83e77bdd4776f7e1c3ddc638689d901ec3d4079df709d87ee6ea5b"],
    ["画质提升放大","9dd96e13c6af5e5796df1f5647a8be19b9a79f4fadbedb2fa1034f5ca6f849e8"],
    ["伤感颓废氛围","709fb07640575cd82a4b28b1b7acc2a9267a9b1515cc2250761cfa25d5daec0a"],
    ["背景去杂","13aead5e44f22dfa55781ec3de6ca48e79bb665af614d3ea9d221f08fbe7d45e"],
    ["清空背景","39036d369b16b5f99b3db53386cba950b47a82168dadfd2d55ed4688e5fcf57a"],
    ["去除路人（原版）","d5be1048e58fbbc798d067c9b1e9e769366f2881bcd0394313168effa361521b"],
    ["去除灯架","b96e1a97773ba3d000bca56efbca85de16f4fd99cc7ab5c5e958a4fedec41c65"],
    ["人物融景（原版）","a16dc4fc0abb3c466fabb3bd8e8f931e36dd37cabeb3268768fa35f78d85fc4d"],
    ["道具金属","0ce74ece97edfe9ec76c2f6d3683d8882fe16c3ac6bd2eea920918b77a9b8d3d"],
    ["道具转3D","dcd1006e1e91f607942b7f173c2192b7c5ef2101f4f0402f35fe4b1e9178404a"],
    ["武器燃烧","3b8e45ed579333c187518bf6d580f2e208c4faa6803e12839672213156f2235e"],
    ["溶图多图","34982938a94532b55ac3b4c9721a72eddb5f67cb569b6b8c47e74f862376ffcb"],
    ["FuFu玩偶","866d54d9421952435592993baae8551c034b4bd2d9eaec8cd21f1b1d748a1f1a"],
    ["去除衣物褶皱","15b9a904010a56a374d9b9c0dcd93db9e780ac784819a35c8e89d37853a6d5d9"],
    ["衣物紧身贴合","75a27ba86f9b1e67e6be2731842f908798a33d4657205276fc8d8837ebdf2a91"],
    ["生成写实底座","704552f9b5c1df1016f2bc9a9693908ece9d177141541274d982697f7923d427"],
    ["圈定物品替换","7def68290b09406181b86d9082294be7602234a06888131c24923cd606bc3fc7"],
    ["二维转三维","edaf18cb01ccb08c8336e4b0291b4af3cf87d0b8db456ca2f712a57117a0bb54"],
    ["清理穿帮","7700d076ad81d18ea10c49b19ac2c6e3ea85a3ae015a8b579ea38238e9eb81eb"],
    ["材质增强","8451d24d4b79fb94a3ed52bd04c067519f2414d233697f7153771914cd368ebc"],
    ["添加晨雾","c06037a78c88f9bccfc10e13aeae5d56b618946ae3e77fda7de80ae96a9a37fd"],
    ["火焰绿引","789f6d0591a206916ef547ce2f9bb8c17c33bd94b9e9ff58cf44875b7cecde14"],
    ["雷电绿引","6edd65a758c08c7d4286beef244ed582975542029ade01ab610da9d1d4dc4ac2"],
    ["按向生成飘发","ae293684dfc70a3e5243b9aa3b95cd06d0afc9da0816554856c8e381fe157519"],
    ["补光与轮廓光","a397b25a630af4190b1b734e7b789deaea1b920be7a7d5d4d7300ea4e74fcade"],
    ["景深氛围","f7bb9c36c86189c4aa53a48ccfccd55395d7b26bbf12e5359ae82e8d6de57d00"],
    ["电影氛围","9c14693dbdbc915d555a2aaa7da0fdfa4f30d3f703ba543a1dd716bdf357ad02"],
    ["图像细化","e82c89ae495886ca119f3300ea3cf61ee529592e6cdee2b812c7a93ed51822f2"]
]);
// Migrate only byte-identical copies of the shipped defaults. Leave edited text and user presets alone.
function isStockCopy(item){
    if(!item.promptOnly||!originalDigests.has(item.name))return false;
    return node.require("crypto").createHash("sha256").update(item.prompt).digest("hex")===originalDigests.get(item.name);
}
function currentPresetName(name){
    if(presets.some(p=>p.name===name))return name;
    return renamedPresets.get(name)||name;
}
let activePresetCategory = "场景";
let activePresetCard = "";
let appliedPreset = "";
function clearAppliedPreset() {
    appliedPreset = activePresetCard = "";
    renderPresetCards();
}
$("prompt").addEventListener("input", () => {
    if ((appliedPreset || activePresetCard)&&(typeof typingChinese!=="function"||!typingChinese($("prompt")))) clearAppliedPreset();
});
const folderKey = "ps-gpt-folder-v1";
const soundTypes = ["mp3", "wav", "ogg"];
const appData = node.require("process").env.APPDATA || path.join(node.require("os").homedir(), "AppData", "Roaming");
const soundDirectory = path.join(appData, "PS-GPT-Bridge");
// The disk profile is shared across CEP versions. A renderer cache may be older
// than that profile, so only replay edits with a matching pre-edit value.
const preferences = (() => {
    const file = path.join(soundDirectory, "panel-settings.json");
    const mirror = path.join(soundDirectory, "panel-settings.backup.json");
    const reset = path.join(soundDirectory, "reset-panel-once");
    const journal = "ps-bridge-pending-v1";
    const valid = key => /^ps-gpt-/.test(key);
    const changes = Object.create(null);
    let timer, retry=0, onMerge;
    function read(name) {
        if (!disk.existsSync(name)) return null;
        try {
            const obj=JSON.parse(disk.readFileSync(name,"utf8").replace(/^\uFEFF/,""));
            if (!obj || typeof obj!=="object" || Array.isArray(obj)) return null;
            const profile=Object.create(null);
            for (const [key,value] of Object.entries(obj)) {
                if (valid(key) && typeof value==="string") profile[key]=value;
            }
            if (profile["ps-gpt-panel-draft-v2"]!==undefined) {
                const draft=JSON.parse(profile["ps-gpt-panel-draft-v2"]);
                if(!draft||typeof draft!=="object"||Array.isArray(draft))return null;
            }
            return profile;
        } catch (_) { return null; }
    }
    function write(name,text) {
        const temp=name+"."+Date.now()+"-"+Math.random().toString(36).slice(2)+".tmp";
        try {
            disk.mkdirSync(soundDirectory,{recursive:true});
            disk.writeFileSync(temp,text,"utf8");
            disk.renameSync(temp,name);
        } catch (err) {
            try { if (disk.existsSync(temp)) disk.unlinkSync(temp); } catch (_) {}
            throw err;
        }
    }
    const initial=read(file), backup=read(mirror);
    const cache=initial || backup || Object.create(null);
    const resetting=disk.existsSync(reset);
    let recover=!initial && !!backup;
    function syncKey(key,value) {
        if (value==null) localStorage.removeItem(key);
        else localStorage.setItem(key,value);
    }
    function apply(obj,key,value) {
        if (value==null) delete obj[key]; else obj[key]=value;
    }
    // Merge only values edited by this panel. Two open CEP contexts must not
    // replace each other's prompt when one only changed an unrelated control.
    function merge(profile,key,edit) {
        const now=profile[key]??null;
        if (now===edit.base || now===edit.value) return edit.value;
        if (key!=="ps-gpt-panel-draft-v2" || !now || !edit.value) return now;
        try {
            const current=JSON.parse(now),base=JSON.parse(edit.base || "{}"),next=JSON.parse(edit.value);
            for (const field of Object.keys(next)) {
                if (JSON.stringify(current[field])===JSON.stringify(base[field]))
                    current[field]=next[field];
            }
            return JSON.stringify(current);
        } catch (_) { return now; }
    }
    try {
        const keys=Object.keys(localStorage).filter(valid);
        if (resetting) {
            localStorage.removeItem(journal);
            for(const key of keys)localStorage.removeItem(key);
            disk.unlinkSync(reset);
        } else {
            if (!initial && !backup) {
                for(const key of keys)cache[key]=localStorage.getItem(key);
                recover=keys.length>0 && !disk.existsSync(file) && !disk.existsSync(mirror);
            }
            const pending=JSON.parse(localStorage.getItem(journal)||"{}");
            for (const [key,edit] of Object.entries(pending)) {
                if (!valid(key)||!edit||![edit.base,edit.value].every(v=>v===null||typeof v==="string"))continue;
                changes[key]=edit;
                apply(cache,key,merge(cache,key,edit));
            }
        }
    } catch (_) { console.warn("面板缓存不可用，继续使用磁盘配置。"); }
    function flush() {
        clearTimeout(timer);
        if (!recover && !Object.keys(changes).length) return;
        let profile;
        try {
            profile=read(file)||read(mirror);
            if (!profile && !recover && (disk.existsSync(file)||disk.existsSync(mirror)))throw Error("配置暂不可读");
            profile=profile||Object.assign(Object.create(null),cache);
            for (const [key,edit] of Object.entries(changes))apply(profile,key,merge(profile,key,edit));
            const text=JSON.stringify(profile);
            write(file,text);
            try { write(mirror,text); } catch (_) { console.warn("面板配置副本写入失败。"); }
            for (const key of Object.keys(changes)) {
                if(onMerge && cache[key]!==profile[key])onMerge(key,profile[key]);
                apply(cache,key,profile[key]);
                try { syncKey(key,profile[key]); } catch (_) {}
                delete changes[key];
            }
            try { localStorage.removeItem(journal); } catch (_) {}
            recover=false;retry=0;
        } catch (_) {
            if (retry++<6) timer=setTimeout(flush,500);
            console.warn("面板设置暂时无法写入，保留待保存的更改。");
        }
    }
    function update(key,value) {
        if (cache[key]===value) return;
        if (!changes[key])changes[key]={base:cache[key]??null};
        changes[key].value=value??null;
        apply(cache,key,value);
        let logged=false;
        try {
            localStorage.setItem(journal,JSON.stringify(changes));
            logged=true;
            syncKey(key,value);
        } catch (_) {}
        clearTimeout(timer);
        retry=0;
        if (!logged || key.startsWith("ps-gpt-order-")) {
            flush();
            if (!logged && changes[key])throw Error("面板设置保存失败，请检查本地存储空间。");
        } else timer=setTimeout(flush,150);
    }
    if (recover || Object.keys(changes).length)flush();
    else if(initial&&!backup) {
        try { write(mirror,JSON.stringify(initial)); } catch (_) {}
    }
    // Refresh only our namespace so a subsequent CEP reload cannot revive stale data.
    try {
        for (const key of Object.keys(localStorage).filter(valid))if(!(key in cache))localStorage.removeItem(key);
        for (const [key,value] of Object.entries(cache))syncKey(key,value);
    } catch (_) {}
    window.addEventListener("pagehide",flush);
    window.addEventListener("beforeunload",flush);
    document.addEventListener("visibilitychange",()=>{if(document.hidden)flush()});
    return {getItem:key=>cache[key]??null, setItem:(key,value)=>update(key,String(value)),
        removeItem:key=>update(key,undefined),flush,onMerge:fn=>{onMerge=fn;}};
})();
const completionSound = { key: "ps-gpt-completion-sound-v1", file: "completion-sound", notes: [660, 880] };
const failureSound = { key: "ps-gpt-failure-sound-v1", file: "failure-sound", notes: [440, 294] };
let folder;
let running;
let audioContext;
let modes = [];
let references = [];
const referenceTypes = ["png", "jpg", "jpeg", "bmp"];
const referenceScreenshotThreshold = 10 * 1024 * 1024;
const referenceScreenshotNotice = "原图文件过大，已经截图上传";

const exchangePointer=path.join(soundDirectory,"exchange.txt");
function sharedDirectory() {
    try {
        const value=disk.readFileSync(exchangePointer,"utf8").replace(/^\uFEFF/,"").trim();
        return path.isAbsolute(value)?value:"";
    } catch (_) {return "";}
}
function saveSharedDirectory(value) {
    if(!/^[A-Za-z]:[\\/].+/.test(value)||path.parse(value).root===value||/[<>:"|?*]/.test(value.slice(2)))
        throw Error("请选择本机磁盘上的专用交接文件夹。");
    for(let dir=value;dir!==path.dirname(dir);dir=path.dirname(dir)){
        const rel=path.relative(dir,value);
        if(disk.existsSync(path.join(dir,"installed-files.txt"))&&disk.existsSync(path.join(dir,"PS Bridge.exe"))
           &&rel!==""&&!/^Exchange([\\/]|$)/i.test(rel))
            throw Error("交接目录不能放在程序内部子目录中，可与安装目录一致或使用 Exchange 文件夹。");
    }
    const suffix=".ps-bridge-"+Date.now()+"-"+Math.random().toString(36).slice(2);
    const test=path.join(value,suffix);
    const temp=exchangePointer+suffix+".tmp";
    try{
        disk.writeFileSync(test,"",{flag:"wx"});
        disk.unlinkSync(test);
        disk.mkdirSync(soundDirectory,{recursive:true});
        disk.writeFileSync(temp,value,"utf8");
        disk.renameSync(temp,exchangePointer);
    }catch(_){
        try{if(disk.existsSync(temp))disk.unlinkSync(temp);}catch(_){}
        throw Error("无法保存交接目录，请检查写入权限。原设置已保留。");
    }
}
function syncSharedDirectory(){
    if(running)return false;
    const shared=sharedDirectory();
    if(!shared||shared===preferences.getItem(folderKey))return false;
    folder=null;
    preferences.setItem(folderKey,shared);
    preferences.setItem("ps-gpt-browse-subdir","");
    return true;
}
syncSharedDirectory();
const draftKey = "ps-gpt-panel-draft-v2";
const draftFields = [...fields, "roleName", "halfComposite", "linkSkill", "upscaleTarget",
    "psAnalysis", "aiAnalysis", "autoAlignBackground", "autoPlacementMask", "placementMaskMode",
    "name", "presetCategory", "preset", "presetPrompt", "presetSettings", "replaceSettings"];
function readPreference(key, fallback) {
    try { return JSON.parse(preferences.getItem(key)) || fallback; } catch (_) { return fallback; }
}
const draft = readPreference(draftKey, {});
preferences.onMerge((key,value)=>{
    if(key===draftKey && value)Object.assign(draft,JSON.parse(value));
});
function syncPromptActions() {
    const prompt=$("prompt");
    $("clearPrompt").disabled=prompt.readOnly || !prompt.value;
}
let draftReady=false;
const lastControlValue=Object.create(null);
function saveDraft(event) {
    if(!draftReady)return;
    syncPromptActions();
    for (const id of draftFields) {
        const input = $(id);
        if(typingChinese(input))continue;
        const value=input.type==="checkbox"?input.checked:input.value;
        if(event?.target && event.target!==input)continue;
        if(!event && id==="prompt" && !value && draft.prompt)continue;
        if(value===lastControlValue[id] && event?.target!==input)continue;
        lastControlValue[id]=value;
        draft[id]=value;
    }
    draft.category = activePresetCategory;
    draft.presetCard = activePresetCard;
    draft.appliedPreset = appliedPreset;
    draft.referencePaths = references.slice();
    try { preferences.setItem(draftKey, JSON.stringify(draft)); }
    catch (_) { show("无法保存草稿，请检查插件本地存储空间。"); }
}
function renderRoleMode() {
    const enabled = $("halfComposite").checked;
    const linked = $("linkSkill").checked;
    $("linkSkillHint").hidden = !linked;
    $("linkSkillHint").textContent = "优化提示词或应用技能时，将" + (enabled ? "半合成要求、" : "") +
        "所选技能、当前提示词和角色一起提交。使用 PS 选区，图层来源时使用当前图层。生成使用回填后的提示词。";
    $("applySkill").textContent = linked ? "融合并回填" : "应用选区技能";
    $("rolePrompt").textContent = enabled ? "写半合成提示词" : "根据角色写提示词";
    $("rolePrompt").title = "仅提交角色名和当前图层，结果回填提示词栏";
}
function restoreDraft() {
    if (draft.upscaleTarget === undefined && draft.upscale4k === true) draft.upscaleTarget = "4K";
    if (presetCategories.includes(draft.category)) activePresetCategory = draft.category;
    appliedPreset = typeof draft.appliedPreset === "string" ? currentPresetName(draft.appliedPreset) : "";
    activePresetCard = appliedPreset && typeof draft.presetCard === "string" ? activePresetCategory+":"+appliedPreset : "";
    if (Array.isArray(draft.referencePaths)) references = draft.referencePaths.filter(file =>
        typeof file === "string" && path.isAbsolute(file) && referenceTypes.includes(path.extname(file).slice(1).toLowerCase()));
    for (const id of draftFields) {
        const input = $(id);
        if (typeof draft[id] === "boolean" && input.type === "checkbox") input.checked = draft[id];
        if (typeof draft[id] === "string" && (!input.options || Array.from(input.options).some(o => o.value === draft[id]))) input.value = draft[id];
        if (input.type === "range") input.nextElementSibling.value = input.value;
        lastControlValue[id]=input.type==="checkbox"?input.checked:input.value;
        input.addEventListener("input",e=>{if(!e.isComposing&&!typingChinese(input))saveDraft(e)});
        input.addEventListener("change", saveDraft);
    }
    $("halfComposite").addEventListener("change", renderRoleMode);
    $("linkSkill").addEventListener("change", renderRoleMode);
    renderRoleMode();
    syncPromptActions();
    // Never resnapshot an unloaded or partially initialized form.
    draftReady=true;
}
const folds = new Map();
const prefersReducedMotion = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
function getFoldSummary(card) {
    if (card.querySelector("#prompt")) {
        const len = $("prompt")?.value.trim().length || 0;
        return len ? len + " 字" : "未填写";
    }
    if (card.querySelector("#imageProvider")) {
        const sel = $("imageProvider");
        return sel?.selectedOptions?.[0]?.textContent?.trim() || "";
    }
    if (card.querySelector("#roleName")) {
        return $("roleName")?.value.trim() || ($("halfComposite")?.checked ? "半合成" : "");
    }
    if (card.querySelector("#promptSkill")) {
        const sel = $("promptSkill");
        return sel?.selectedOptions?.[0]?.textContent?.trim() || "";
    }
    if (card.querySelector("#presetCards")) {
        const active = card.querySelector(".preset-card[aria-pressed='true']");
        return active ? active.textContent.trim() : "";
    }
    if (card.querySelector("#referenceList")) {
        const n = $("referenceCount")?.textContent?.trim();
        return n && n !== "0" ? n + " 张" : "";
    }
    if (card.querySelector("#connectionState")) {
        return $("connectionState")?.dataset.state === "ready" ? "已连接" : "等待连接";
    }
    return "";
}
function refreshFoldBadges() {
    for (const card of document.querySelectorAll("main .card")) {
        const badge = card.querySelector(":scope > .fold-head > .fold-badge");
        if (badge) badge.textContent = getFoldSummary(card);
    }
}
function animateCardFold(card, closed, animate=true) {
    const fromHeight=card.offsetHeight;
    if(card._foldAnim)card._foldAnim.cancel();
    card._foldAnim=null;
    card.classList.remove("fold-animating");
    if(card.tagName==="DETAILS")card.open=!closed;
    else card.classList.toggle("folded",closed);
    if(!animate || !card.animate || prefersReducedMotion())return;
    const toHeight=card.offsetHeight;
    if(Math.abs(fromHeight-toHeight)<2)return;
    card.classList.add("fold-animating");
    const anim=card._foldAnim=card.animate([{height:fromHeight+"px"},{height:toHeight+"px"}],
        {duration:450,easing:"cubic-bezier(.34,1.3,.64,1)"});
    anim.onfinish=anim.oncancel=()=>{
        if(card._foldAnim!==anim)return;
        card._foldAnim=null;
        card.classList.remove("fold-animating");
    };
}
function installFolds() {
    function collapseOthers(card){
        for(const other of card.closest("section").querySelectorAll(".card")){
            if(other!==card && (other.tagName==="DETAILS"?other.open:!other.classList.contains("folded")))
                folds.get(other)?.(true);
        }
    }
    for (const card of document.querySelectorAll("main .card")) {
        const first = card.firstElementChild;
        const isBar = first.classList.contains("bar");
        const caption = isBar ? first.firstElementChild : first;
        const title = caption.textContent.trim();
        const key = "ps-gpt-fold-" + card.closest("section").id + "-" + title;
        const saved=preferences.getItem(key);
        const folded=saved==null ? card!==card.closest("section").querySelector(".card") : saved==="1";
        if (card.tagName === "DETAILS") {
            card.open=!folded;
            const change=closed=>{
                if(!closed)collapseOthers(card);
                animateCardFold(card,closed);
                preferences.setItem(key,closed?"1":"0");
            };
            folds.set(card,change);
            first.addEventListener("click",e=>{
                if(e.target.closest("button"))return;
                e.preventDefault();change(card.open);
            });
            continue;
        }
        const head = isBar ? first : document.createElement("div");
        if (!isBar) { first.before(head); head.appendChild(first); }
        head.classList.add("bar", "fold-head");
        const badge = document.createElement("span");
        badge.className = "fold-badge";
        badge.setAttribute("aria-hidden", "true");
        head.appendChild(badge);
        const toggle = document.createElement("button");
        toggle.className = "fold-toggle";
        toggle.type = "button";
        toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
        head.appendChild(toggle);
        const setFold = (closed, persist = true) => {
            if(persist && !closed)collapseOthers(card);
            if (persist && !card.closest("section")?.hidden) animateCardFold(card, closed);
            else card.classList.toggle("folded", closed);
            badge.textContent = getFoldSummary(card);
            toggle.setAttribute("aria-expanded", String(!closed));
            toggle.title = (closed ? "展开" : "收起") + title;
            toggle.setAttribute("aria-label", toggle.title);
            if (persist) preferences.setItem(key, closed ? "1" : "0");
            if (persist && !closed && card.id === "exchangeCard") refreshExchange();
        };
        head.addEventListener("click", event => {
            if (event.target.closest("button") && !toggle.contains(event.target)) return;
            if (!toggle.contains(event.target) && event.target !== head && !caption.contains(event.target) && !badge.contains(event.target)) return;
            event.preventDefault();
            setFold(!card.classList.contains("folded"));
        });
        folds.set(card, setFold);
        setFold(folded, false);
    }
}
function revealField(id) {
    const field = $(id);
    const card = field.closest(".card");
    if (card && folds.has(card)) folds.get(card)(false);
    if (card && card.tagName === "DETAILS") card.open = true;
    field.scrollIntoView({ block:"nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}
let finishDeck;
let tabIndicatorReady = false;
function syncTabIndicator(instant = false) {
    const nav = document.querySelector(".tabs");
    const indicator = nav?.querySelector(".tab-indicator");
    const active = nav?.querySelector('[role="tab"][aria-selected="true"]');
    if (!indicator || !active || !active.offsetWidth) return;
    const patterns = {generate:[10,7,7,14,24,32,38],references:[34,38,30,22,8,6,6],
        presets:[14,8,6,16,26,34,40],connection:[22,30,38,34,24,14,8]};
    const heights=patterns[active.getAttribute("aria-controls")];
    if (!indicator.firstElementChild) indicator.innerHTML='<span class="lt-bars">'+ '<i></i>'.repeat(7)+'</span>';
    indicator.querySelectorAll("i").forEach((bar,i)=>{
        bar.style.height=heights[i]*.42+"px";
        bar.style.transitionDelay=i*35+"ms";
        bar.style.opacity=heights[i]>18?"1":".58";
    });
    const x=active.offsetLeft, forward=x>indicator.offsetLeft;
    nav.classList.add("has-indicator");
    indicator.style.transition=instant || !tabIndicatorReady || prefersReducedMotion() ? "none" :
        (forward?"right":"left")+" .25s cubic-bezier(.5,0,.2,1), "+(forward?"left":"right")+" .45s var(--spring) .08s";
    indicator.style.left=x+"px";
    indicator.style.right=nav.clientWidth-x-active.offsetWidth+"px";
    indicator.style.opacity="1";
    tabIndicatorReady=true;
}
function installPanelDesign(){
    const html=document.documentElement;
    $("panelVersion").textContent=$("aboutVersion").textContent="v"+panelVersion;
    const theme=$("themeSwitch");
    const themeOrder=["atlas","native","mac-light","mac-dark"];
    const themeNames={"atlas":"晴蓝","native":"暖雾","mac-light":"Mac 浅色","mac-dark":"Mac 深色"};
    function updateHint(){
        const cur=html.dataset.design;
        const next=themeOrder[(themeOrder.indexOf(cur)+1)%themeOrder.length];
        theme.title="切换到 "+themeNames[next]+" · Shift + 单击"+(html.dataset.glass==="true"?"关闭":"开启")+"背景磨砂";
    }
    function apply(design){
        const valid=themeOrder.includes(design)?design:"atlas";
        html.dataset.design=valid;
        theme.querySelector("span").textContent=themeNames[valid];
        updateHint();
        requestAnimationFrame(()=>syncTabIndicator(true));
    }
    html.dataset.glass=String(preferences.getItem("ps-gpt-panel-frost")!=="0");
    apply(preferences.getItem("ps-gpt-panel-design")||"atlas");
    theme.onclick=e=>{
        if(e.shiftKey){
            const enabled=html.dataset.glass!=="true";
            html.dataset.glass=String(enabled);
            preferences.setItem("ps-gpt-panel-frost",enabled?"1":"0");
            updateHint();
            return;
        }
        const idx=themeOrder.indexOf(html.dataset.design);
        apply(themeOrder[(idx+1)%themeOrder.length]);
        preferences.setItem("ps-gpt-panel-design",html.dataset.design);
    };
    $("quickSearch").onclick=()=>$("findPreset").click();
    $("bridgeBadge").onclick=()=>{selectTab("connection");revealField("check")};
    for(const row of document.querySelectorAll("#sourceChecks label,#sourceRedrawLabel")){
        const input=row.querySelector("input"),label=document.createElement("span");
        label.textContent=row.textContent.trim();
        row.classList.add("ck-row");
        row.replaceChildren(input,label,document.createElement("small"));
        input.addEventListener("change",()=>{
            if(!prefersReducedMotion())row.animate([0,5,-2,0].map(x=>({transform:"translateX("+x+"px)"})),{duration:450,easing:"ease-out"});
        });
    }
    for(const track of [$("progressTrack"),$("repairProgressTrack")]){
        track.classList.add("dom");
        for(let i=0;i<8;i++){
            const bar=document.createElement("i");
            bar.style.setProperty("--fa",22+(7-i)*7+"deg");
            bar.style.setProperty("--delay",i*.09+"s");
            track.appendChild(bar);
        }
    }
}
function changePage(previous, next) {
    if (finishDeck) finishDeck();
    if (!previous || previous === next) return;
    const main = $("panelContent");
    const offset = previous.offsetTop - main.scrollTop;
    main.scrollTop = 0;
    if (!next.animate || prefersReducedMotion()) return;
    const order = Array.from(document.querySelectorAll('.tabs [role="tab"]'));
    const direction = order.indexOf($("tab-" + next.id)) > order.indexOf($("tab-" + previous.id)) ? 1 : -1;
    previous.classList.add("deck-back");
    previous.style.top = offset + "px";
    previous.setAttribute("aria-hidden", "true");
    previous.inert = true;
    next.classList.add("deck-front");
    const back = previous.animate([
        { transform: "translate3d(0, 0, 0) scale(1)", opacity: 1 },
        { transform: "translate3d(" + (-direction * 18) + "px, 0, 0) scale(0.985)", opacity: 0 }
    ], { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" });
    const front = next.animate([
        { transform: "translate3d(" + (direction * 24) + "px, 4px, 0) scale(0.988)", opacity: 0.05 },
        { transform: "translate3d(0, 0, 0) scale(1)", opacity: 1 }
    ], { duration: 245, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" });
    const cards = Array.from(next.querySelectorAll(".card")).filter(c => !c.hidden).slice(0, 6);
    const cardAnims = cards.map((card, i) => card.animate([
        { transform: "translate3d(0, " + (6 + i * 2) + "px, 0)", opacity: 0.65 },
        { transform: "translate3d(0, 0, 0)", opacity: 1 }
    ], { duration: 175, delay: i * 12, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" }));
    const finish = () => {
        if (finishDeck !== finish) return;
        finishDeck = null;
        previous.hidden = true;
        previous.style.top = "";
        previous.inert = false;
        previous.removeAttribute("aria-hidden");
        previous.classList.remove("deck-back");
        next.classList.remove("deck-front");
        front.cancel(); back.cancel();
        cardAnims.forEach(a => a.cancel());
    };
    finishDeck = finish;
    // CEP can cancel a transition when docking or collapsing the host.
    // In that case retire the outgoing page as well.
    front.onfinish = front.oncancel = finish;
}
function selectTab(id, focus = false) {
    const current = document.querySelector('[role="tab"][aria-selected="true"]');
    const previous = current && $(current.getAttribute("aria-controls"));
    if (previous && previous.id === id) {
        $("panelContent").scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
        if (focus) current.focus();
        return;
    }
    changePage(previous, $(id));
    preferences.setItem("ps-gpt-tab", id);
    if (id === "connection") requestAnimationFrame(() => refreshExchange());
    for (const tab of document.querySelectorAll('[role="tab"]')) {
        const panelId = tab.getAttribute("aria-controls");
        const selected = id === panelId;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        $(panelId).hidden = !selected && !$(panelId).classList.contains("deck-back");
        if (selected && focus) tab.focus();
    }
    updateRunContext();
    requestAnimationFrame(() => { syncTabIndicator(); refreshFoldBadges(); });
}
const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
tabs.forEach(tab => {
    tab.addEventListener("click", () => selectTab(tab.getAttribute("aria-controls")));
    tab.addEventListener("keydown", event => {
        const offset = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        if (!offset) return;
        event.preventDefault();
        const order = Array.from(document.querySelectorAll('.tabs [role="tab"]'));
        const next = order[(order.indexOf(tab) + offset + order.length) % order.length];
        selectTab(next.getAttribute("aria-controls"), true);
    });
});
function updateRunContext() {
    const bar = $("runContext");
    if (!bar) return;
    bar.hidden = $("tab-generate").getAttribute("aria-selected") !== "true";
    if (bar.hidden) return;
    const flags = sourceMaterials($("kind").value);
    const inputs = [flags.prompt && "提示词", flags.layer && "图层",
        flags.selection && (flags.redraw ? "选区重绘" : "选区"),
        flags.local && ("本地 " + references.filter(f=>(window.PSStudio?.weightOf?.(f)??50)>0).length)].filter(Boolean);
    const selected = $("imageProvider").selectedOptions[0];
    const service = selected?.textContent.trim() || "选择出图服务";
    const source = $("sourceJump");
    source.dataset.empty = String(!inputs.length);
    for (const [button, value, hint] of [[source, inputs.join(" · ") || "选择素材", "更改参考来源"],
        [$("providerJump"), service, "更改出图服务"]]) {
        button.querySelector("span").textContent = value;
        button.title = hint + " · " + value;
        button.setAttribute("aria-label", button.title);
    }
}
function renderReferences() {
    const kind = $("kind").value;
    const source = sourceMaterials(kind);
    const photoshopImageCount = Number(source.layer) + Number(source.selection);
    syncSourceControls(source);
    updateRunContext();
    $("referenceCount").textContent = String((source.local ? references.filter(f=>(window.PSStudio?.weightOf?.(f)??50)>0).length : 0) + photoshopImageCount);
    $("referenceHelp").textContent = "本地参考图 " + references.length
        + " 张 · PNG、JPEG、BMP。超过 10 MB 会生成截图版。服务商的数量和总大小限制仍然适用"
        + (source.local ? (photoshopImageCount ? "。本地图片排在 PS 素材之后。" : "。") : "。勾选「本地参考图」后随任务提交。");
    $("clearReferences").disabled = Boolean(running) || references.length === 0;
    $("addReferences").disabled = Boolean(running);
    const list = $("referenceList");
    list.textContent = "";
    references.forEach((file, index) => {
        const item = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = (index + 1 + (source.local ? photoshopImageCount : 0)) + ". " + path.basename(file);
        name.title = path.basename(file);
        const remove = document.createElement("button");
        remove.textContent = "移除";
        remove.disabled = Boolean(running);
        remove.setAttribute("aria-label", "移除 " + path.basename(file));
        remove.addEventListener("click", () => { references.splice(index, 1); saveDraft(); renderReferences(); });
        const thumbnail = document.createElement("img");
        thumbnail.alt = "";
        thumbnail.loading = "lazy";
        thumbnail.src = node.require("url").pathToFileURL(file).href;
        thumbnail.addEventListener("error", () => { thumbnail.remove(); name.textContent += "（文件不可用）"; });
        item.appendChild(thumbnail);
        item.appendChild(name);
        item.appendChild(remove);
        list.appendChild(item);
        window.PSStudio?.referenceRow(item,file,index);
    });
}
function validateReference(file) {
    const ext = path.extname(file).slice(1).toLowerCase();
    const stat = disk.statSync(file);
    if (!referenceTypes.includes(ext) || !stat.isFile() || stat.size <= 0) {
        throw Error("参考图格式或大小不符：" + path.basename(file));
    }
    return { ext, bytes:stat.size };
}
async function loadLocalImage(file) {
    const image = new Image();
    const url = URL.createObjectURL(new Blob([disk.readFileSync(file)]));
    try {
        image.src = url;
        await image.decode();
        return image;
    } finally { URL.revokeObjectURL(url); }
}
async function referenceScreenshot(file) {
    let image;
    try { image = await loadLocalImage(file); }
    catch (_) { throw Error("无法生成参考图截图：" + path.basename(file)); }
    const canvas = document.createElement("canvas");
    const fit = Math.min(1, 1536 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * fit));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * fit));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob || blob.size > referenceScreenshotThreshold) throw Error("无法压缩参考图截图：" + path.basename(file));
    return new Uint8Array(await blob.arrayBuffer());
}
async function stageReferences(job, files, offset = 0) {
    const names = [], screenshots = [];
    for (const file of files) {
        const { ext, bytes } = validateReference(file);
        const screenshot = bytes > referenceScreenshotThreshold;
        const name = "attachment-" + (names.length + 1 + offset) + "." + (screenshot ? "png" : ext);
        const destination = path.join(job.nativePath, name);
        if (screenshot) {
            disk.writeFileSync(destination, await referenceScreenshot(file), {flag:"wx"});
            screenshots.push(name);
        } else disk.copyFileSync(file, destination, disk.constants.COPYFILE_EXCL);
        names.push(name);
    }
    return {names,screenshots};
}
const categoryKey = "ps-gpt-preset-categories-v1";
const savedCategories = readPreference(categoryKey, {});
const isCategory = name => typeof name === "string" && name.trim() === name && name.length > 0 && name.length <= 32 && !/[\r\n\0]/.test(name);
const categoryNames = Array.isArray(savedCategories.names) ? [...new Set(savedCategories.names.filter(isCategory))] : [];
if (!categoryNames.length) categoryNames.push(...defaultCategories);
const priorCategories = savedCategories.order || readPreference("ps-gpt-order-v1-choices-presetCategories",
    readPreference("ps-gpt-order-v1-choices-presetCategory", []));
const presetCategories = [...new Set([...(Array.isArray(priorCategories) ? priorCategories : []), ...categoryNames])]
    .filter(name => categoryNames.includes(name));
const categoryOrigins = Object.fromEntries(defaultCategories.map(name => [name,
    categoryNames.includes(savedCategories.origins?.[name]) ? savedCategories.origins[name] :
    categoryNames.includes(name) ? name : presetCategories[0]]));
if (!presetCategories.includes(activePresetCategory)) activePresetCategory = categoryOrigins["场景"];
let presets = readPresets().filter(item=>!isStockCopy(item));
for (const item of presets) if (!categoryNames.includes(item.category)) item.category = categoryOrigins["我的"];
function storeCategories() {
    preferences.setItem(categoryKey, JSON.stringify({names:categoryNames, order:presetCategories, origins:categoryOrigins}));
}
function fillCategories(selected) {
    $("presetCategory").replaceChildren();
    for (const name of presetCategories) option($("presetCategory"), name, name);
    $("presetCategory").value = presetCategories.includes(selected) ? selected : presetCategories[0];
}
const hiddenPresetKey = "ps-gpt-hidden-presets-v1";
const hiddenPresets = new Set(readPreference(hiddenPresetKey, []).map(name=>renamedPresets.get(name)||name));
const builtinPresets = defaultLibrary.map(([category,name,prompt])=>
    ({name,prompt,category:categoryOrigins[category],promptOnly:true,builtin:true}));
function hideBuiltin(name) {
    name=renamedPresets.get(name)||name;
    if (builtinPresets.some(item => item.name === name)) hiddenPresets.add(name);
}
function allPresets() {
    const names = new Set(presets.map(p => p.name));
    const copies=new Set(presets.filter(p=>p.promptOnly).map(p=>p.prompt.trim()));
    return presets.concat(builtinPresets.filter(p=>!hiddenPresets.has(p.name)&&!names.has(p.name)&&!copies.has(p.prompt)));
}

function readPresets() {
    try { return JSON.parse(preferences.getItem(presetKey) || "[]"); }
    catch (_) { return []; }
}
const progressStages = {
    prepare: [0, "准备素材", "第 1 / 4 阶段"],
    upload: [1, "上传参考图", "第 2 / 4 阶段"],
    generating: [1, "正在生成", "第 2 / 4 阶段"],
    upscaling: [2, "正在放大", "Gemini 官方 API"],
    download: [2, "接收成图", "第 3 / 4 阶段"],
    place: [2, "置入 Photoshop", "第 3 / 4 阶段"],
    preview: [2, "等待预览确认", "第 3 / 4 阶段"],
    cleanup: [3, "清理临时文件", "第 4 / 4 阶段"],
    optimizePrepare: [0, "准备提示词和参考图", "第 1 / 3 阶段"],
    optimizing: [1, "正在优化", "第 2 / 3 阶段"],
    optimizeApply: [3, "回填提示词", "第 3 / 3 阶段"],
    optimized: [4, "提示词已回填", "100%"],
    complete: [4, "已完成", "100%"]
};
let progressStage = "idle";
let progressCheckpoint = 0;
function setProgress(stage, actionLabel) {
    progressStage = stage;
    const panel = $("taskProgress");
    const track = $("progressTrack");
    const checkpoint = progressStages[stage];
    const terminal = stage === "error" || stage === "cancelled";
    if (checkpoint) progressCheckpoint = checkpoint[0];
    const label = actionLabel || (checkpoint ? checkpoint[1] : stage === "error" ? "任务失败" : "已取消");
    panel.hidden = false;
    panel.dataset.state = ["generating", "upload", "optimizing", "upscaling"].includes(stage) ? "active"
        : ["complete", "optimized"].includes(stage) ? "complete" : terminal ? stage : "running";
    $("progressLabel").textContent = label;
    $("progressDetail").textContent = checkpoint ? checkpoint[2] : "";
    $("progressFill").style.width = (100 * progressCheckpoint / 4) + "%";
    track.setAttribute("aria-valuetext", label + (checkpoint ? "，" + checkpoint[2] : ""));
    if (panel.dataset.state === "active") track.removeAttribute("aria-valuenow");
    else track.setAttribute("aria-valuenow", String(progressCheckpoint));
}
function show(text) { $("status").textContent = text; }
function bind(id, handler) {
    $(id).addEventListener("click", async () => {
        try { await handler(); } catch (error) { show(error.message || String(error)); }
    });
}
function installDialogBackdropDismiss() {
    for (const dialog of document.querySelectorAll("dialog")) {
        let start = null;
        const isOutside = event => {
            if (event.target !== dialog || !dialog.open) return false;
            const bounds = dialog.getBoundingClientRect();
            return event.clientX < bounds.left || event.clientX >= bounds.right ||
                event.clientY < bounds.top || event.clientY >= bounds.bottom;
        };
        dialog.addEventListener("pointerdown",event=>{
            start=event.button===0 && isOutside(event) ? [event.clientX,event.clientY] : null;
        });
        dialog.addEventListener("pointercancel",()=>{start=null;});
        dialog.addEventListener("click",event=>{
            const dismiss=start && isOutside(event) && Math.hypot(event.clientX-start[0],event.clientY-start[1])<8;
            start=null;
            if (!dismiss) return;
            event.preventDefault();
            event.stopPropagation();
            // The Adobe CEP Chromium runtime can predate requestClose().
            if (typeof dialog.requestClose === "function") dialog.requestClose();
            else if (dialog.dispatchEvent(new Event("cancel",{cancelable:true}))) dialog.close();
        });
        dialog.addEventListener("close",()=>{start=null;});
    }
}
function unlockSound() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) throw Error("当前 Photoshop 面板不支持音频播放。");
    if (!audioContext) audioContext = new AudioContext();
    return audioContext.state === "running" ? Promise.resolve() : audioContext.resume();
}
function decodeSound(data) {
    return audioContext.decodeAudioData(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
}
function playDefaultSound(notes) {
    notes.forEach((frequency, index) => {
        const start = audioContext.currentTime + index * 0.12;
        const tone = audioContext.createOscillator();
        const gain = audioContext.createGain();
        tone.frequency.value = frequency;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.17);
        tone.connect(gain);
        gain.connect(audioContext.destination);
        tone.start(start);
        tone.stop(start + 0.18);
    });
}
async function playSound(sound, preview = false) {
    await unlockSound();
    if (preferences.getItem(sound.key)) {
        try {
            const source = audioContext.createBufferSource();
            source.buffer = await decodeSound(disk.readFileSync(path.join(soundDirectory, sound.file)));
            source.connect(audioContext.destination);
            source.start();
            return;
        } catch (_) {
            if (preview) throw Error("自定义提示音无法播放，请重新选择音频。");
        }
    }
    playDefaultSound(sound.notes);
}
function bindSound(sound, suffix = "") {
    const soundFile = path.join(soundDirectory, sound.file);
    function render() {
        const customName = preferences.getItem(sound.key);
        $("soundName" + suffix).textContent = customName || "默认提示音";
        $("resetSound" + suffix).disabled = !customName;
    }
    bind("chooseSound" + suffix, async () => {
        await unlockSound();
        const file = await fs.getFileForOpening({ types: soundTypes });
        if (!file) return;
        const stat = disk.statSync(file.nativePath);
        if (!soundTypes.includes(path.extname(file.name).slice(1).toLowerCase()) ||
            !stat.isFile() || stat.size <= 0 || stat.size > 10 * 1024 * 1024) {
            throw Error("请选择不超过 10 MB 的 MP3、WAV 或 OGG 音频。");
        }
        const data = disk.readFileSync(file.nativePath);
        try { await decodeSound(data); }
        catch (_) { throw Error("无法解码这段音频，请选择其他文件。"); }
        disk.mkdirSync(soundDirectory, { recursive: true });
        const temporary = soundFile + ".tmp";
        disk.writeFileSync(temporary, data);
        disk.renameSync(temporary, soundFile);
        preferences.setItem(sound.key, file.name);
        render();
        show("已保存自定义提示音。");
    });
    bind("previewSound" + suffix, () => playSound(sound, true));
    bind("resetSound" + suffix, () => {
        if (disk.existsSync(soundFile)) disk.unlinkSync(soundFile);
        preferences.removeItem(sound.key);
        render();
        show("已恢复默认提示音。");
    });
    render();
}
function option(select, value, text) {
    const item = document.createElement("option");
    item.value = value;
    item.textContent = text;
    select.appendChild(item);
}
function updatePresets(selected = "") {
    $("preset").innerHTML = "";
    option($("preset"), "", "选择预设");
    for (const item of allPresets()) option($("preset"), item.name, (item.category || "我的") + " · " + item.name);
    $("restorePresets").hidden = !hiddenPresets.size;
    $("preset").value = selected;
    renderPresetCards();
}
function renderPresetCards() {
    const categories = $("presetCategories");
    const cards = $("presetCards");
    categories.textContent = cards.textContent = "";
    for (const category of presetCategories) {
        const button = document.createElement("button");
        button.textContent = category;
        button.setAttribute("aria-pressed", String(category === activePresetCategory));
        button.addEventListener("click", () => { activePresetCategory = category; renderPresetCards(); saveDraft(); });
        categories.appendChild(button);
    }
    const visible = allPresets().filter(item => (item.category || "我的") === activePresetCategory);
    for (const preset of visible) {
        const button = document.createElement("button");
        const cardKey = activePresetCategory + ":" + preset.name;
        button.className = "preset-card";
        button.textContent = preset.name;
        button.title = preset.prompt || preset.name;
        button.setAttribute("aria-pressed", String(activePresetCard === cardKey));
        button.addEventListener("click", () => {
            if ($("prompt").readOnly) return;
            applyPreset(preset);
            revealField("prompt");
            show("已套用预设：" + preset.name);
        });
        cards.appendChild(button);
    }
    if (!visible.length) {
        const empty = document.createElement("p");
        empty.className = "help";
        empty.textContent = "可在「管理预设」中保存当前提示词。";
        cards.appendChild(empty);
    }
}
function persist(selected) {
    preferences.setItem(presetKey, JSON.stringify(presets));
    preferences.setItem(hiddenPresetKey, JSON.stringify([...hiddenPresets]));
    updatePresets(selected);
    saveDraft();
}
function validate(preset, categories = presetCategories) {
    if (!preset || typeof preset.name !== "string" || !preset.name.trim() || preset.name.length > 100)
        throw Error("预设名应为 1–100 个字符。");
    const clean = { name: preset.name.trim(), category: categories.includes(preset.category) ? preset.category : categoryOrigins["我的"] };
    for (const field of fields) {
        const value = preset[field];
        if (value !== undefined && (typeof value !== "string" || value.length > 20000))
            throw Error("预设字段无效：" + field);
        clean[field] = value || "";
    }
    if (preset.promptOnly === true) return {name:clean.name, category:clean.category, prompt:clean.prompt, promptOnly:true};
    if (!kinds.includes(clean.kind)) clean.kind = "text";
    if (!clean.model) clean.model = "default";
    return clean;
}
async function readJson(dir, name) {
    try {
        const file = await dir.getEntry(name);
        return JSON.parse((await file.read()).replace(/^\uFEFF/, ""));
    } catch (_) { return null; }
}
async function write(dir, name, data, binary = false) {
    const file = await dir.createFile(name, { overwrite: true });
    await file.write(data, { format: binary ? formats.binary : formats.utf8 });
}
function writeCacheJson(dir,name,value) {
    const destination=path.join(dir.nativePath,name);
    const temporary=destination+"."+Math.random().toString(16).slice(2)+".tmp";
    try {
        disk.writeFileSync(temporary,JSON.stringify(value),{flag:"wx"});
        disk.renameSync(temporary,destination);
    } finally {
        if(disk.existsSync(temporary))disk.unlinkSync(temporary);
    }
}
function retainPlacement(job,placement) {
    const status=[...new Set([placement.alignment,placement.colorStatus,placement.warning].filter(Boolean))].join("。");
    try {
        writeCacheJson(job,"placed.json",{...placement,placedAt:Date.now()});
        if(disk.existsSync(path.join(job.nativePath,"placing.json")))disk.unlinkSync(path.join(job.nativePath,"placing.json"));
        if (placement.colorStatus) {
            const level=placement.colorStatus.includes("未完成") || placement.colorStatus.includes("缺少") ? "WARN":"INFO";
            const stamp=new Date().toLocaleString("sv-SE",{hour12:false});
            try {
                disk.appendFileSync(path.join(path.dirname(job.nativePath),"bridge-events.log"),
                    `[${stamp}] [${level}] ${displayTaskName(job.name)} · ${placement.colorStatus}。\r\n`,"utf8");
            } catch(error) { console.warn(error.message); }
        }
        return status;
    } catch(error) {
        return [status,"已置入，预览仍在，但未能记录原图层定位信息"].filter(Boolean).join("；");
    }
}
function holdImageCache(job) {
    const lock=path.join(job.nativePath,"cache-deleting");
    const locked=()=>Date.now()-(disk.lstatSync(lock,{throwIfNoEntry:false})?.mtimeMs || 0)<120000;
    if(locked())throw Error("此成图缓存正在清理。");
    const lease=path.join(job.nativePath,"preview-"+Math.random().toString(16).slice(2)+".lease");
    disk.writeFileSync(lease,"",{flag:"wx"});
    if(locked()){disk.unlinkSync(lease);throw Error("此成图缓存正在清理。");}
    const renewal=setInterval(()=>{
        const now=new Date();
        try {disk.utimesSync(lease,now,now);} catch (_) {}
    },8000);
    return ()=>{
        clearInterval(renewal);
        try {disk.unlinkSync(lease);} catch (_) {}
    };
}
async function getFolder() {
    const saved = preferences.getItem(folderKey);
    if (!saved) throw Error("请在「连接」页设置交接目录。");
    try {
        if (!folder || folder.nativePath !== saved) folder = await fs.getEntryForPersistentToken(saved);
        else if (!disk.statSync(saved).isDirectory()) throw Error();
    } catch (_) {
        folder = null;
        throw Error("交接目录暂不可用，已保留原路径。请检查磁盘或网络。");
    }
    return folder;
}
let resolutionCapabilities = {};
let resolutionSignature = "";
function renderOutputMode(provider) {
    updateRunContext();
    const field = $("model");
    const service = $("imageProvider").selectedOptions[0]?.textContent || "";
    const selected = field.value;
    const available = provider === "codex" ? modes : [];
    const label = service && provider ? service + " · 出图" : "请选择出图服务";
    const signature = JSON.stringify([label,available]);
    if (field.dataset.outputModes === signature) return;
    field.dataset.outputModes = signature;
    field.textContent = "";
    option(field,"default",label);
    for (const mode of available) option(field,mode,mode);
    field.value = available.includes(selected) ? selected : "default";
}
function tierPreferenceKey(provider) {
    if (provider === "gemini" || provider === "geminiApp") return "ps-gpt-resolution-" + provider;
    const capability = resolutionCapabilities.providers?.[provider];
    const savedModel = preferences.getItem("ps-gpt-model-" + provider);
    const model = savedModel && capability?.models?.[savedModel] ? savedModel : capability?.model || "";
    return "ps-gpt-resolution-" + provider + ":" + model;
}
function renderModelTiers(provider) {
    const capability = resolutionCapabilities.providers?.[provider];
    const requestedModel = preferences.getItem("ps-gpt-model-" + provider);
    const available = capability?.models?.[requestedModel] || capability?.options || [];
    const key = tierPreferenceKey(provider);
    const signature = JSON.stringify([key,available]);
    if (signature === resolutionSignature) return;
    resolutionSignature = signature;
    const select = $("resolution");
    select.textContent = "";
    option(select,"","模型默认");
    for (const item of available) option(select,item.value,item.label);
    const saved = preferences.getItem(key);
    if (available.some(item => item.value === saved)) select.value = saved;
    $("resolutionHelp").textContent = available.length ? "按本次所选档位向接口请求。"
        : "此渠道暂未提供可确认的分辨率档位，采用模型默认尺寸。";
}
function renderResolution() {
    const provider = $("imageProvider").value;
    renderOutputMode(provider);
    $("jimengUrlField").hidden = provider !== "jimeng";
    $("jimengWebHint").hidden = provider !== "jimengWeb";
    const gemini = provider === "gemini" || provider === "geminiApp";
    $("resolutionField").hidden = false;
    $("geminiModelField").hidden = provider !== "gemini";
    $("geminiThinkingField").hidden = true;
    $("upscaleField").hidden = !gemini || !resolutionCapabilities.geminiUpscale4k;
    $("upscaleTarget").querySelector('[value="8K"]').disabled = !resolutionCapabilities.geminiUpscale8k;
    if (!gemini) { renderModelTiers(provider); return; }
    const capability = resolutionCapabilities[provider] || {};
    const models = capability.models || [];
    const selectedModel = preferences.getItem("ps-gpt-gemini-image-model");
    const chosen = models.find(item => item.id === selectedModel) || models.find(item => item.id === capability.model);
    $("geminiThinkingField").hidden = provider !== "gemini" || !chosen?.thinking?.length;
    const sizes = chosen ? Object.keys(chosen.prices) : capability.sizes || [];
    const signature = JSON.stringify([provider, capability.model, chosen?.id, models, sizes]);
    if (signature === resolutionSignature) return;
    resolutionSignature = signature;
    const modelSelect = $("geminiModel");
    modelSelect.textContent = "";
    option(modelSelect, "", capability.model ? "桌面默认 · " + capability.model : "桌面默认");
    for (const item of models) option(modelSelect, item.id, item.name);
    if (models.some(item => item.id === selectedModel)) modelSelect.value = selectedModel;
    const thinking = $("geminiThinking");
    thinking.textContent = "";
    option(thinking, "", "模型默认");
    const levels = { minimal: "快速", medium: "均衡", high: "深度" };
    for (const level of chosen?.thinking || []) option(thinking, level, levels[level] || level);
    const savedThinking = preferences.getItem("ps-gpt-gemini-thinking");
    if (chosen?.thinking.includes(savedThinking)) thinking.value = savedThinking;
    const select = $("resolution");
    select.textContent = "";
    if (provider !== "geminiApp" || !sizes.length) option(select, "", "模型默认");
    for (const size of sizes) {
        const price = chosen?.prices[size];
        option(select, size, price ? size + " · 约 US$" + price + "/张" : size);
    }
    const saved = preferences.getItem("ps-gpt-resolution-" + provider);
    if (sizes.includes(saved)) select.value = saved;
    $("resolutionHelp").textContent = provider === "geminiApp"
        ? "静默回传支持 1K。请先退出前台 Gemini，任务期间会短暂使用剪贴板。"
        : chosen?.id ? "标准图像输出参考价，文字、参考图及思考另计。" : "连接新版 PS Bridge 后显示可选档位。";
}
$("imageProvider").addEventListener("change", renderResolution);
$("geminiModel").addEventListener("change", () => {
    preferences.setItem("ps-gpt-gemini-image-model", $("geminiModel").value);
    renderResolution();
});
$("geminiThinking").addEventListener("change", () => {
    preferences.setItem("ps-gpt-gemini-thinking", $("geminiThinking").value);
});
$("resolution").addEventListener("change", () => {
    preferences.setItem(tierPreferenceKey($("imageProvider").value), $("resolution").value);
});
const originalChoices = new Map();
function syncServices(services) {
    if (!Array.isArray(services)) return;
    const signature = JSON.stringify(services);
    for (const id of ["imageProvider", "optimizeProvider"]) {
        const field = $(id);
        if (field.dataset.services === signature) continue;
        if (!originalChoices.has(id)) originalChoices.set(id,
            Array.from(field.options, item => [item.value, item.textContent]));
        const defaults = originalChoices.get(id);
        const wanted = preferences.getItem("ps-gpt-" + id) || field.value;
        const choices = services.filter(s => id === "imageProvider" ? s.image : s.chat);
        field.textContent = "";
        for (const [value, label] of defaults) {
            const service = choices.find(s => s.id === value);
            if (service || ["geminiApp", "codex"].includes(value)) option(field, value, service?.name || label);
        }
        for (const service of choices) {
            if (/^svc_[a-f0-9]{32}$/.test(service.id)) option(field, service.id, service.name);
        }
        field.value = wanted;
        if (!field.value) {
            option(field, "", "原服务不可用，请重新选择");
            field.value = "";
        }
        field.dataset.services = signature;
    }
}
bind("copyGroup",async()=>{await copyPath("894822156");show("QQ群号已复制。");});
for(const [id,url] of Object.entries({
    surveyLink:"https://wj.qq.com/s2/29048082/ou0c/",mailLink:"mailto:2170224306@qq.com",
    projectLink:"https://github.com/ASouthSide/PS-Bridge-Assistant"
}))bind(id,()=>window.cep.util.openURLInDefaultBrowser(url));
bind("refreshQuota",async()=>{
    const root=await getFolder();
    if(!freshBridge(await readJson(root,"bridge.json"))) throw Error("请先启动 PS Bridge。");
    try { disk.writeFileSync(path.join(root.nativePath,"quota-refresh.request"),"1",{flag:"wx"}); }
    catch(e) { if(e.code!=="EEXIST") throw e; }
    show("额度刷新请求已发送，结果将自动更新。");
});
function renderServiceUsage(rows) {
    const box=$("serviceUsage"), signature=JSON.stringify(rows||[]);
    if(box.dataset.stamp===signature) return;
    box.dataset.stamp=signature;
    const top=box.scrollTop;
    box.replaceChildren();
    if(!rows?.length) box.textContent="等待助手同步…";
    for(const item of [...(rows||[])].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned))){
        const card=document.createElement("article");
        const add=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;card.appendChild(el);};
        add("strong",item.name);
        add("p",item.quota);
        if(item.unavailable) add("p","本机用量暂不可用");
        else {
            if(item.budget) add("p",item.budget);
            add("p",item.totalCap ? "本机累计剩余 "+item.totalLeft+" / 总量 "+item.totalCap+" 次" : "本机总额度未设置");
            if(item.cap) add("p","本机月额度剩余 "+item.left+" / "+item.cap+" 次");
            add("p","本月 "+item.current+" 次 · 累计 "+item.total+" 次");
            add("small",item.reported ? "累计 "+item.tokens.toLocaleString()+" tokens"+(item.reported<item.total?"（仅 "+item.reported+" 次有数据）":"") : "未提供 token 统计");
        }
        box.appendChild(card);
    }
    box.scrollTop=top;
}
function refreshResolution(state) {
    renderServiceUsage(state?.imageCapabilities?.serviceUsage);
    syncServices(state?.imageCapabilities?.services);
    resolutionCapabilities = state?.imageCapabilities || {};
    modes = Array.isArray(state?.modes) ? state.modes : [];
    resolutionCapabilities.codex = { models: state?.codexModels || [] };
    renderResolution();
    renderAdditionalModels();
    updateRoleService();
    renderSkills();
    const usage = resolutionCapabilities.geminiApiUsage;
    const usd = value => Number.isFinite(value) ? "$" + value.toFixed(4) : "—";
    $("geminiCost").textContent = usd(usage?.monthlyUsd);
    $("geminiRemaining").textContent = usd(usage?.remaining);
    const lines = [];
    if (!usage) lines.push("等待 PS Bridge 同步。");
    else if (usage.unavailable) lines.push("本机费用记录暂时无法读写。");
    else {
        if (usage.limited) lines.push("最近请求触发限流（HTTP 429）。");
        lines.push("本月本机 " + (usage.count || 0) + " 次 · 按官方标准价估算。");
        if (Number.isFinite(usage.tokens)) lines.push("最近一次 " + usage.tokens + " tokens · " + usd(usage.usd));
        if (usage.unknown) lines.push(usage.unknown + " 次缺少计价数据，未计入费用。");
        else if (usage.remaining == null) lines.push("在桌面助手的 API 设置中可填写月预算。");
    }
    $("geminiQuota").textContent = lines.join(" ");
}
let additionalSignature = "";
function renderAdditionalModels() {
    const provider = $("imageProvider").value;
    const field = $("additionalModelFields");
    field.hidden = !["openai", "codex", "runninghub"].includes(provider);
    $("additionalQualityField").hidden = provider === "runninghub";
    if (field.hidden) return;
    const cap = resolutionCapabilities[provider] || {};
    const items = cap.models || [];
    const key = "ps-gpt-model-" + provider;
    const selected = preferences.getItem(key);
    const detail = items.find(item => item.id === selected) || items.find(item => item.id === cap.model);
    const signature = JSON.stringify([provider, selected, cap.model, items]);
    if (additionalSignature === signature) return;
    additionalSignature = signature;
    const models = $("additionalModel");
    const quality = $("additionalQuality");
    models.textContent = quality.textContent = "";
    option(models, "", cap.model ? "默认 · " + cap.model : "模型默认");
    for (const model of items) option(models, model.id, model.name);
    if (items.some(item => item.id === selected)) models.value = selected;
    option(quality, "", "模型默认");
    const levels = provider === "runninghub" ? [] : provider === "codex" ? (selected ? detail?.thinking || [] : [])
        : detail?.extended ? ["low","medium","high","xhigh","max"] : ["low","medium","high"];
    const labels = { minimal:"极低", low:"低", medium:"中", high:"高", xhigh:"极高", max:"最高" };
    for (const level of levels) option(quality, level, labels[level] || level);
    const saved = preferences.getItem("ps-gpt-quality-" + provider);
    if (levels.includes(saved)) quality.value = saved;
    $("additionalPrice").textContent = provider === "runninghub" ? "实际费用以 RunningHub 任务账单为准。"
        : provider === "codex" ? "思考档影响 Codex 处理，使用登录账户的额度。"
        : detail?.outputRate ? "图像输出 US$" + detail.outputRate + "/百万 tokens。单张随尺寸和质量变化，输入另计。"
        : "此模型按官方账单计费。";
}
$("imageProvider").addEventListener("change", renderAdditionalModels);
$("additionalModel").addEventListener("change", () => {
    preferences.setItem("ps-gpt-model-" + $("imageProvider").value, $("additionalModel").value);
    renderAdditionalModels();
    renderResolution();
});
$("additionalQuality").addEventListener("change", () => {
    preferences.setItem("ps-gpt-quality-" + $("imageProvider").value, $("additionalQuality").value);
});
bind("geminiApiLimits", () => window.cep.util.openURLInDefaultBrowser("https://aistudio.google.com/rate-limit"));
bind("geminiBilling", () => window.cep.util.openURLInDefaultBrowser("https://aistudio.google.com/billing"));
bind("geminiSpend", () => window.cep.util.openURLInDefaultBrowser("https://aistudio.google.com/spend"));
bind("geminiAppLimits", () => window.cep.util.openURLInDefaultBrowser("https://gemini.google.com/app"));

async function reportPanelStatus() {
    if(syncSharedDirectory()){
        exchangeSubdir=exchangeStamp=thumbStamp="";
        exchangeRequest++;
        updateExchangePath();
        refreshExchange("",true);
    }
    let entry;
    try {
        entry = await getFolder();
    } catch (_) {
        showConnectionState(preferences.getItem(folderKey) ? "交接目录暂不可用，已保留原路径。" : "等待选择交接目录");
        updateExchangePath();
        return;
    }
    try {
        const hostInfo = JSON.parse(window.__adobe_cep__.getHostEnvironment());
        const target = path.join(entry.nativePath, "photoshop-panel.json");
        const temporary = target + ".tmp";
        disk.writeFileSync(temporary, JSON.stringify({
            updatedAt: new Date().toISOString(),
            photoshopVersion: hostInfo.appVersion, panelBuild:panelVersion, sourceCombinations:true, sortHandles:document.querySelectorAll("main .card-grip").length
        }), "utf8");
        disk.renameSync(temporary, target);
    } catch (_) {
        showConnectionState("无法写入插件连接状态");
        return;
    }
    const state = await readJson(entry, "bridge.json");
    await refreshImageCache(entry);
    refreshResolution(freshBridge(state) ? state : null);
    if (freshBridge(state)) recoverAutomaticPlacement(entry).catch(error=>console.warn(error.message));
    if (!freshBridge(state)) {
        showConnectionState("PS Bridge 离线");
    } else if (!state.available) {
        showConnectionState(state.apiProviders ? "桥接已连接，Codex 未登录。已配置的 API 可用。" : state.message || "PS Bridge 暂不可用", !!state.apiProviders);
    } else {
        showConnectionState("PS Bridge 已连接", true);
    }
}

let cacheSettingsRoot="", cacheLimitSaved="0";
async function refreshImageCache(root, syncInput = false) {
    const field=$("imageCacheLimit");
    if(syncInput || cacheSettingsRoot!==root.nativePath || (field.value===cacheLimitSaved && document.activeElement!==field)) {
        const cached=await readJson(root,"image-cache-settings.json");
        if(syncInput || cacheSettingsRoot!==root.nativePath)$("reviewCache").checked=!!cached?.review;
        cacheLimitSaved=String(cached?.limitMb || 0);
        field.value=cacheLimitSaved;
        cacheSettingsRoot=root.nativePath;
    }
    const stats=await readJson(root,"image-cache-status.json");
    $("imageCacheUsage").textContent=Number.isFinite(stats?.bytes)
        ? "成图缓存 "+(stats.bytes/1048576).toFixed(1)+" MB"+
            (stats.protectedBytes ? " · 待置入或查看中的缓存 "+(stats.protectedBytes/1048576).toFixed(1)+" MB" : "")
        : "等待助手统计成图缓存。";
}
bind("saveImageCache",async()=>{
    const root=await getFolder(), field=$("imageCacheLimit");
    if(!field.value.trim() || !field.checkValidity())throw Error("请输入有效的整数 MB，0 表示关闭自动清理。");
    writeCacheJson(root,"image-cache-settings.json",{limitMb:Number(field.value),review:$("reviewCache").checked});
    await refreshImageCache(root,true);
    show("成图缓存设置已保存。");
});
function showConnectionState(message, ready = false) {
    const indicator = $("connectionState");
    if (indicator.textContent !== message) indicator.textContent = message;
    indicator.dataset.state = ready ? "ready" : "waiting";
    $("connectionDot").dataset.state = indicator.dataset.state;
    $("tab-connection").title = message;
}
function freshBridge(state) {
    return state && Math.abs(Date.now() - Date.parse(state.updatedAt)) <= 20000;
}
async function checkBridge(requireCodex = true) {
    const state = await readJson(await getFolder(), "bridge.json");
    if (!freshBridge(state))
        throw Error("PS Bridge 离线。请启动 PS Bridge，等待自动重连。");
    refreshResolution(state);
    if (requireCodex && !state.available) throw Error(state.message || "ChatGPT 桌面端不可用。");
    return state;
}
async function removeTask(job) {
    const known = ["ready", "task.json", "status.json", "status.json.tmp", "reference.raw", "reference.json",
        "mask.raw", "mask.json", "cancel", "result.png", "reference.png", "selection.png", "placement-original.png", "placement-color-preview.png", "repair-mask.png", "repair-result.png", "cleanup", "remote.json","recover-remote","placing.json", "result.tmp", "optimized.txt", "app-prompt.txt", "app-result.png", "app-status.txt", "app-submitted", "pending-placement", "placed.json", "auto-placement-attempted"];
    for (let attempt = 0; attempt < 12; attempt++) {
        try {
            if (!disk.existsSync(job.nativePath)) return true;
            const entries = await job.getEntries();
            for (const entry of entries) {
                if (entry.isFile && (known.includes(entry.name) || /^element-[1-9]\d*\.png$/.test(entry.name) || /^attachment-[1-9]\d*\.(png|jpe?g|bmp)$/.test(entry.name))) await entry.delete();
            }
            if ((await job.getEntries()).length) return false;
            await job.delete();
            return true;
        } catch (error) {
            if (error.code === "ENOENT") continue;
            if (error.code !== "EBUSY" && error.code !== "EPERM" && error.code !== "EACCES") throw error;
            if (attempt < 11) await sleep(750);
        }
    }
    if (disk.existsSync(job.nativePath)) await write(job, "cleanup", "1");
    return false;
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function focusRunField(id) {
    revealField(id);
    const field = $(id);
    field.focus({preventScroll:true});
    // After unfolding, align the card with the top of the scroll area.
    field.closest(".card").scrollIntoView({block:"start", behavior:prefersReducedMotion() ? "auto" : "smooth"});
}
bind("sourceJump", () => { selectTab("references"); focusRunField("sourcePrompt"); });
bind("providerJump", () => focusRunField("imageProvider"));
bind("jumpReferences", () => { selectTab("references", true); revealField("addReferences"); });
bind("addReferences", async () => {
    const selection = await host("pickReferences", []);
    const selected = selection ? selection.split("|").map(decodeURIComponent) : [];
    if (!selected.length || running) return;
    const found = new Set(references.map(file => path.resolve(file).toLowerCase()));
    const added = [];
    for (const file of selected) {
        const normalized = path.resolve(file).toLowerCase();
        if (found.has(normalized)) continue;
        validateReference(file);
        added.push(file);
        found.add(normalized);
    }
    references = references.concat(added);
    saveDraft();
    renderReferences();
});
bind("clearReferences", () => { references = []; saveDraft(); renderReferences(); });
$("kind").addEventListener("change", renderReferences);
// Browsing subfolders never changes the root used for submitting tasks.
let exchangeSubdir = preferences.getItem("ps-gpt-browse-subdir") || "";
let exchangeStamp = "", exchangeRequest = 0;
let exchangeFile = "", exchangeBlob = "";
function checkedExchangePath(root, relative) {
    if (relative && (path.isAbsolute(relative) || relative.split(/[\\/]/).some(part => !part || part === ".." || part === "." || part.includes(":")))) {
        throw Error("无法读取交接目录之外的路径。");
    }
    const base = disk.realpathSync(root);
    const target = disk.realpathSync(path.join(base, relative));
    const diff = path.relative(base, target);
    if (path.isAbsolute(diff) || diff === ".." || diff.startsWith(".." + path.sep)) throw Error("无法访问目录外的链接。");
    return target;
}
function updateExchangePath() {
    const saved = preferences.getItem(folderKey);
    const label = saved || "尚未选择交接目录。";
    if ($("folderPath").textContent !== label) $("folderPath").textContent = label;
    const current = saved && exchangeSubdir ? path.join(saved, exchangeSubdir) : label;
    if ($("exchangePath").textContent !== current) $("exchangePath").textContent = current;
    $("exchangePath").title=current;
    $("exchangeCopy").disabled = !saved;
    $("exchangeOpen").disabled = $("exchangeResults").disabled = !folder;
    $("exchangeUp").disabled = $("exchangeRoot").disabled = !exchangeSubdir;
}
async function copyPath(value) {
    try { await navigator.clipboard.writeText(value); }
    catch (_) {
        const input = document.createElement("textarea");
        input.value = value;
        const parent = $("exchangeView").open ? $("exchangeView") : document.body;
        parent.appendChild(input);
        input.select();
        try { if (!document.execCommand("copy")) throw Error("请选中路径后复制。"); }
        finally { input.remove(); }
    }
    show("路径已复制。");
}
let thumbStamp = "", placingArchive = false;
async function refreshThumbs(root, relative, request, force) {
    const grid = $("exchangeThumbs");

    try {
        const dir = checkedExchangePath(root, "results");
        const stamp = dir + "|" + (await disk.promises.stat(dir)).mtimeMs + "|" + relative;
        if (request !== exchangeRequest || (!force && stamp === thumbStamp)) return;
        const files = (await disk.promises.readdir(dir,{withFileTypes:true}))
            .filter(f => f.isFile() && /\.png$/i.test(f.name)).sort(newestTaskFirst);
        if (request !== exchangeRequest) return;
        $("exchangeCount").textContent=files.length+" 张成图";
        $("exchangeTrail").textContent=files.length?"":"生成的图片将在这里显示。";
        thumbStamp = stamp;
        grid.replaceChildren();
        let offset = 0;
        const more = document.createElement("button");
        more.className = "more";
        more.onclick = () => {
            more.remove();
            for (const entry of files.slice(offset,offset+(relative ? 12 : 4))) {
                const key = path.join("results",entry.name);
                const tile = document.createElement("button"), img = new Image();
                tile.title = displayTaskName(entry.name);
                img.alt = tile.title;
                img.loading = "lazy";
                img.src = node.require("url").pathToFileURL(checkedExchangePath(root,key)).href;
                tile.appendChild(img);
                tile.onclick = () => viewExchangeFile(key).catch(e=>show(e.message));
                grid.appendChild(tile);
                offset++;
            }
            if (offset < files.length) {
                more.textContent = "更多成图  ·  还有 " + (files.length-offset) + " 张";
                grid.appendChild(more);
            }
        };
        more.onclick();
    } catch (_) {
        if (request === exchangeRequest) { thumbStamp = ""; grid.replaceChildren(); $("exchangeCount").textContent=""; $("exchangeTrail").textContent="暂无可预览的成图。"; }
    }
}
$("exchangeView").addEventListener("cancel", event => { if (placingArchive) event.preventDefault(); });
function releaseExchangePreview() {
    $("exchangePlace").hidden = true;
    $("exchangePlace").onclick = null;
    $("exchangeImage").onload = $("exchangeImage").onerror = null;
    $("exchangeImage").removeAttribute("src");
    if (exchangeBlob) URL.revokeObjectURL(exchangeBlob);
    exchangeBlob = exchangeFile = "";
    $("exchangeText").textContent = "";
}
async function viewExchangeFile(relative) {
    const root = await getFolder();
    const file = checkedExchangePath(root.nativePath, relative);
    const stat = disk.statSync(file);
    if (!stat.isFile()) throw Error("此文件已移动或不可用。");
    releaseExchangePreview();
    exchangeFile = file;
    $("exchangeName").textContent = displayTaskName(path.basename(file));
    const image = $("exchangeImage"), text = $("exchangeText");
    image.hidden = text.hidden = true;
    const size = stat.size < 1048576 ? Math.ceil(stat.size / 1024) + " KB" : (stat.size / 1048576).toFixed(1) + " MB";
    $("exchangeMeta").textContent = size + " · " + stat.mtime.toLocaleString();
    const ext = path.extname(file).toLowerCase();
    const mime = {".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".bmp":"image/bmp"}[ext];
    if (mime && (stat.size <= 64*1024*1024 ||
        (/^results[\\/](?:PSB|ps bridge|psgpt)-\d{13}-[a-f0-9]+\.png$/i.test(relative) && stat.size <= 180*1024*1024))) {
        const data = await disk.promises.readFile(file);
        if (exchangeFile !== file) return;
        exchangeBlob = URL.createObjectURL(new Blob([data], {type:mime}));
        image.hidden = false;
        image.onload = () => {
            const meta = $("exchangeMeta"), button = $("exchangePlace");
            meta.textContent = image.naturalWidth+" × "+image.naturalHeight+" px · "+size;
            if (!/^results[\\/][^\\/]+\.png$/i.test(relative)) return;
            meta.textContent += " · 置入当前文档，无文档时新建";
            button.hidden = false;
            button.onclick = async () => {
                if (placingArchive) return;
                placingArchive = button.disabled = $("exchangeClose").disabled = true;
                let release=()=>{};
                try {
                    const base = (await getFolder()).nativePath;
                    const now = disk.statSync(checkedExchangePath(base,relative));
                    if (file !== checkedExchangePath(base,relative) || now.size !== stat.size || now.mtimeMs !== stat.mtimeMs)
                        throw Error("文件已变更，请重新预览。");
                    const id = path.basename(file).slice(0,-4);
                    let job = null, task = {};
                    if (taskIdPattern.test(id) && disk.existsSync(path.join(base,id,"pending-placement"))) {
                        const dir = checkedExchangePath(base,id);
                        if (dir !== path.join(disk.realpathSync(base),id)) throw Error("任务目录异常。");
                        job = new Entry(dir);
                        release=holdImageCache(job);
                        task = await readJson(job,"task.json");
                        if (task?.id !== id || (await readJson(job,"status.json"))?.stage !== "done") throw Error("任务尚未就绪。");
                    }
                    let recipe = task;
                    if (!job && taskIdPattern.test(id)) {
                        try {
                            const sidecar = checkedExchangePath(base, path.join("results", id + ".json"));
                            const saved = JSON.parse(disk.readFileSync(sidecar, "utf8"));
                            if (saved.id === id) recipe = saved;
                        } catch (_) { /* Older archives may contain only a PNG. */ }
                    }
                    meta.textContent = "正在置入…";
                    let warning;
                    if (job) {
                        const saved=await readJson(job,"placed.json");
                        const target=task;
                        const placed=await place(job,target,{width:image.naturalWidth,height:image.naturalHeight},false,saved?.options || task.placementOptions);
                        warning=retainPlacement(job,placed);
                    } else {
                        if(recipe?.kind==="edit")throw Error("原任务选区已清理，请从待置入恢复原任务。");
                        const receipt=await host("placeArchive",[file,image.naturalWidth,image.naturalHeight,"",recipe?.documentId||0,recipe?.documentWidth||0,recipe?.documentHeight||0,
                            "text","",...layerInfo(recipe,id),{...(recipe?.placementOptions||placementOptions()),smartObject:!!(recipe?.placementOptions?.smartObject??$("placeSmartObject").checked),transparentFx:!!recipe?.transparentFx,session:recipe?.photoshopSession,series:recipe?.series}]);
                        warning=receipt.split("|").slice(3,5).filter(Boolean).join(" · ");
                    }
                    $("exchangeView").close();
                    show("已置入 Photoshop，成图保留在交接目录。" + (warning ? " " + warning + "。" : ""));
                } catch (e) { meta.textContent = e.message; }
                finally { release(); placingArchive = button.disabled = $("exchangeClose").disabled = false; }
            };
        };
        image.onerror = () => { $("exchangeMeta").textContent = "无法解码图片。"; };
        image.src = exchangeBlob;
    } else {
        text.hidden = false;
        if ([".txt",".json",".md",".log"].includes(ext)) {
            const length = Math.min(stat.size, 128*1024);
            const bytes = buffers.alloc(length);
            const fd = disk.openSync(file, "r");
            try { disk.readSync(fd,bytes,0,length,ext === ".log" ? stat.size-length : 0); }
            finally { disk.closeSync(fd); }
            text.textContent = ext === ".log" ? displayTaskName(bytes.toString("utf8")) : bytes.toString("utf8");
            if (length < stat.size) $("exchangeMeta").textContent += ext === ".log" ? " · 仅显示末尾" : " · 仅显示开头";
        } else text.textContent = mime ? "图片超过 64 MB，请在文件夹中查看。" : "该文件仅支持查看文件信息。";
    }
    if (!$("exchangeView").open) $("exchangeView").showModal();
    if (ext === ".log") text.scrollTop = text.scrollHeight;
}
async function refreshExchange(relative=exchangeSubdir,force=false){
    if(!force&&(document.hidden||$("connection").hidden||$("exchangeCard").classList.contains("folded")))return;
    const request=++exchangeRequest;
    try{
        const root=await getFolder();
        checkedExchangePath(root.nativePath,relative);
        if(request!==exchangeRequest)return;
        if(relative!==exchangeSubdir)preferences.setItem("ps-gpt-browse-subdir",relative);
        exchangeSubdir=relative;
        updateExchangePath();
        await refreshThumbs(root.nativePath,relative,request,force);
    }catch(_){
        if(request!==exchangeRequest)return;
        if(relative&&relative!==exchangeSubdir){show("该目录暂不可用。");return}
        thumbStamp="";
        $("exchangeThumbs").replaceChildren();
        $("exchangeCount").textContent="";
        $("exchangeTrail").textContent=preferences.getItem(folderKey)?"目录暂不可用，已保留原路径。":"请先选择交接目录。";
        updateExchangePath();
    }
}
bind("exchangeRefresh", () => refreshExchange(exchangeSubdir,true));
bind("exchangeRoot", () => refreshExchange("",true));
bind("exchangeUp", () => refreshExchange(exchangeSubdir.split(/[\\/]/).slice(0,-1).join(path.sep),true));
bind("exchangeResults", () => refreshExchange("results",true));
bind("exchangeCopy", () => copyPath($("exchangePath").textContent));
bind("exchangeFileCopy", () => copyPath(exchangeFile));
bind("exchangeClose", () => $("exchangeView").close());
$("exchangeView").addEventListener("close", releaseExchangePreview);
bind("exchangeOpen", async () => host("openFolder", [checkedExchangePath((await getFolder()).nativePath, exchangeSubdir)]));
bind("browseExchange", () => { selectTab("connection"); revealField("exchangePath"); refreshExchange(exchangeSubdir,true); });
async function chooseExchange() {
    if (running || $("run").disabled) return;
    const picked = await fs.getFolder();
    if (!picked || running) return;
    const selected = await fs.getEntryForPersistentToken(picked.nativePath);
    saveSharedDirectory(selected.nativePath);
    if (preferences.getItem(folderKey) !== selected.nativePath) {
        exchangeSubdir = exchangeStamp = thumbStamp = "";
        preferences.setItem("ps-gpt-browse-subdir", "");
    }
    preferences.setItem(folderKey, await fs.createPersistentToken(selected));
    preferences.flush();
    folder = selected;
    updateExchangePath();
    await refreshExchange(exchangeSubdir,true);
    await reportPanelStatus();
    show("交接目录已保存。桌面应用将自动重连，旧文件保留在原处。");
}
bind("folder", chooseExchange);
bind("exchangeChoose", chooseExchange);
bind("check", async () => {
    const { doc, version } = await getContext();
    const ps = "Photoshop " + version + (doc ? " · 文档已打开" : " · 无文档");
    try {
        const state = await checkBridge();
        show(ps + (state.provider === "codex" ? "\nCodex 后台已连接（ChatGPT 登录）。" : "\nGPT 桌面窗口可用。"));
    }
    catch (error) { show(ps + "\n" + error.message); }
});
bind("loadPrompt", async () => {
    const file = await fs.getFileForOpening({ types: ["txt"] });
    if (file) { clearAppliedPreset(); $("prompt").value = (await file.read()).replace(/^\uFEFF/, ""); saveDraft(); }
});
bind("clearPrompt", () => {
    const prompt=$("prompt");
    if (prompt.readOnly || !prompt.value) return;
    prompt.value="";
    prompt.dispatchEvent(new Event("input", {bubbles:true}));
    preferences.flush();
    prompt.focus();
});
const categoryGroup = "choices-presetCategories";
let managedCategory;
function syncCategories(selected = $("presetCategory").value) {
    storeCategories();
    fillCategories(selected);
    persist($("preset").value);
    updatePresetEditor();
    registerCategoryOrder();
}
function registerCategoryOrder() {
    const ids = categoryNames.slice(), order = presetCategories.slice();
    groups.set(categoryGroup,{ids, labels:ids, order, apply(save) {
        if (!save) return;
        presetCategories.splice(0,presetCategories.length,...order);
        syncCategories();
    }});
    $("orderGroup").querySelector('option[value="'+categoryGroup+'"]').disabled = ids.length < 2;
}
function remapCategory(from, to) {
    const selected = $("presetCategory").value;
    for (const key of defaultCategories) if (categoryOrigins[key] === from) categoryOrigins[key] = to;
    for (const item of [...presets,...builtinPresets]) if (item.category === from) item.category = to;
    if (activePresetCategory === from) activePresetCategory = to;
    if (appliedPreset && activePresetCard === from + ":" + appliedPreset) activePresetCard = to + ":" + appliedPreset;
    const key = "ps-gpt-order-v1-choices-presetCards-";
    const oldOrder = readPreference(key+from, []);
    if (oldOrder.length) preferences.setItem(key+to, JSON.stringify([...new Set([...readPreference(key+to, []),...oldOrder])]));
    preferences.removeItem(key+from);
    syncCategories(selected === from ? to : selected);
}
function renderCategories(name, notice = "") {
    managedCategory = name;
    $("categoryName").value = name;
    $("categoryNotice").textContent = notice;
    $("categoryDelete").hidden = true;
    $("categoryEdit").hidden = false;
    $("deleteCategory").disabled = presetCategories.length < 2;
    const list = $("categoryList");
    list.replaceChildren();
    const items = allPresets();
    renderMoves(list, presetCategories, (from,to) => {
        const moved = presetCategories[from];
        presetCategories.splice(to,0,presetCategories.splice(from,1)[0]);
        syncCategories();
        renderCategories(moved, "顺序已保存");
    }, (row, title) => {
        const pick = document.createElement("button");
        pick.textContent = "⠿  " + title + "  ·  " + items.filter(p => p.category === title).length;
        pick.setAttribute("aria-pressed", String(title === name));
        pick.onclick = () => { renderCategories(title); $("categoryName").select(); };
        row.appendChild(pick);
    });
    list.children[presetCategories.indexOf(name)]?.scrollIntoView({block:"nearest"});
}
bind("manageCategories", () => {
    $("categoryDialog").showModal();
    renderCategories($("presetCategory").value || activePresetCategory);
});
bind("categoryDone", () => $("categoryDialog").close());
for (const action of ["addCategory","renameCategory"]) bind(action, () => {
    const name = $("categoryName").value.trim();
    if (!isCategory(name) || presetCategories.includes(name)) {
        $("categoryNotice").textContent = !name ? "请填写分类名称。" : "分类名重复或无效，请换一个名称。";
        $("categoryName").select();
        return;
    }
    for (const list of [categoryNames,presetCategories]) {
        if (action === "addCategory") list.push(name);
        else list[list.indexOf(managedCategory)] = name;
    }
    if (action === "renameCategory") remapCategory(managedCategory,name);
    else syncCategories($("preset").value ? $("presetCategory").value : name);
    renderCategories(name, "分类已保存");
});
bind("deleteCategory", () => {
    if (presetCategories.length < 2) return;
    const count = allPresets().filter(item => item.category === managedCategory).length;
    $("categoryTarget").replaceChildren();
    for (const name of presetCategories) if (name !== managedCategory) option($("categoryTarget"),name,name);
    $("categoryDeleteNote").textContent = "删除「" + managedCategory + "」？其中 " + count + " 个预设将保留并移至所选分类。";
    $("categoryNotice").textContent = "";
    $("categoryEdit").hidden = true;
    $("categoryDelete").hidden = false;
    $("categoryTarget").focus();
});
bind("cancelCategoryDelete", () => renderCategories(managedCategory));
bind("confirmCategoryDelete", () => {
    const to = $("categoryTarget").value;
    if (!presetCategories.includes(to) || to === managedCategory) return;
    for (const list of [categoryNames,presetCategories]) list.splice(list.indexOf(managedCategory),1);
    remapCategory(managedCategory,to);
    renderCategories(to,"分类已删除，预设已移至「" + to + "」");
});
function selectedPreset() {
    return allPresets().find(item => item.name === $("preset").value);
}
function updatePresetEditor() {
    const current = selectedPreset();
    $("presetEditTitle").textContent = current ? "编辑预设" : "新建预设";
    $("remove").disabled = !current;
    $("save").textContent = current ? "保存修改" : "保存";
    $("replaceSettingsRow").hidden = !current || !!current.promptOnly || !$("presetSettings").checked;
    if ($("replaceSettingsRow").hidden) $("replaceSettings").checked = false;
    $("presetSettingsHelp").textContent = !$("presetSettings").checked ? "仅套用提示词，保留生成页参数。" :
        current && !current.promptOnly && !$("replaceSettings").checked ? "保留预设原有的生成参数。" :
        "保存当前来源、出图模式、尺寸、质量和背景。";
}
function editPreset(item) {
    $("preset").value = item?.name || "";
    $("name").value = item?.name || "";
    $("presetCategory").value = item?.category || (item ? "我的" : activePresetCategory);
    $("presetPrompt").value = item ? item.prompt : $("prompt").value;
    $("presetSettings").checked = !!item && !item.promptOnly;
    $("replaceSettings").checked = false;
    updatePresetEditor();
    saveDraft();
}
function editorValue() {
    const current = selectedPreset();
    const data = {name:$("name").value, category:$("presetCategory").value,
        prompt:$("presetPrompt").value, promptOnly:!$("presetSettings").checked};
    if (!data.prompt.trim() && data.promptOnly) throw Error("请填写预设提示词。");
    for (const field of fields.slice(1)) {
        if (!data.promptOnly) data[field] = current && !current.promptOnly && !$("replaceSettings").checked ? current[field] : $(field).value;
    }
    return validate(data);
}
bind("managePresets", () => {
    selectTab("presets", true);
    revealField("preset");
});
bind("newPreset", () => {
    editPreset(null);
    revealField("name");
    $("name").focus();
});
bind("copyPresetPrompt", () => {
    $("presetPrompt").value = $("prompt").value;
    saveDraft();
});
$("presetSettings").addEventListener("change", updatePresetEditor);
$("replaceSettings").addEventListener("change", updatePresetEditor);
$("preset").addEventListener("change", () => {
    editPreset(selectedPreset());
    revealField("name");
});
function savePreset() {
    const previous = selectedPreset();
    const valid = editorValue();
    if (previous?.name !== valid.name && allPresets().some(p => p.name === valid.name))
        throw Error("已有同名预设，请换一个名称。");
    valid.uid=previous?.uid||newTaskId();
    valid.base=previous?.base;
    window.PSStudio?.renamePreset(previous?.name,valid.name);
    if (previous && previous.name !== valid.name) hideBuiltin(previous.name);
    const index = presets.findIndex(p => p.name === previous?.name);
    if (index < 0) presets.push(valid);
    else presets[index] = valid;
    if (previous && appliedPreset === previous.name) {
        appliedPreset = valid.name;
        activePresetCard = valid.category + ":" + valid.name;
    }
    activePresetCategory = valid.category;
    persist(valid.name);
    editPreset(valid);
    show("已保存预设「" + valid.name + "」");
    return valid;
}
bind("save", savePreset);
bind("usePreset", () => {
    if (running || $("prompt").readOnly) throw Error("请等待当前任务完成。");
    const item = selectedPreset();
    if (!item || item.name !== $("name").value || (item.category || "我的") !== $("presetCategory").value ||
        item.prompt !== $("presetPrompt").value || !!item.promptOnly === $("presetSettings").checked || $("replaceSettings").checked)
        throw Error("请先保存预设，再套用。");
    applyPreset(item);
    selectTab("generate", true);
    revealField("prompt");
    show("已套用预设：" + item.name);
});
bind("remove", async () => {
    const item = selectedPreset();
    if (!item) return;
    const dialog = $("deletePresetDialog");
    $("deletePresetText").textContent = "将从预设页和生成页移除「" + item.name + "」。当前生成提示词会保留。";
    dialog.returnValue = "cancel";
    dialog.showModal();
    await new Promise(resolve => dialog.addEventListener("close", resolve, {once:true}));
    if (dialog.returnValue !== "remove") return;
    if(item.uid)preferences.setItem("ps-gpt-deleted-uids",JSON.stringify([...new Set([...readPreference("ps-gpt-deleted-uids",[]),item.uid])]));
    hideBuiltin(item.name);
    presets = presets.filter(p => p.name !== item.name);
    if (appliedPreset === item.name) appliedPreset = activePresetCard = "";
    persist("");
    editPreset(null);
    show("已删除预设「" + item.name + "」");
});
bind("restorePresets", () => {
    hiddenPresets.clear();
    persist($("preset").value);
    show("已恢复内置预设，同名自定义内容保留。");
});
bind("import", async () => {
    const file = await fs.getFileForOpening({ types: ["json"] });
    if (!file) return;
    const packet = JSON.parse((await file.read()).replace(/^\uFEFF/, ""));
    if (packet.version !== 1 || !Array.isArray(packet.presets) || packet.presets.length > 200) throw Error("不支持的预设文件。");
    const incoming = Array.isArray(packet.categories) ? packet.categories.filter(isCategory) : [];
    const merged = [...new Set([...categoryNames, ...incoming])];
    const imported = packet.presets.map(item => {
        const value=validate(item,merged);
        if(typeof item.uid==="string"&&taskIdPattern.test(item.uid))value.uid=item.uid;
        return value;
    });
    const uids=imported.map(v=>v.uid).filter(Boolean);
    if(new Set(imported.map(v=>v.name)).size!==imported.length||new Set(uids).size!==uids.length)throw Error("导入文件存在同名或重复编号的预设，请先检查。");
    const extras=window.PSStudio?.presetExtras();
    disk.mkdirSync(soundDirectory,{recursive:true});
    writeCacheJson({nativePath:soundDirectory},"presets-before-import.json",{version:1,presets,categories:presetCategories,hiddenPresets:[...hiddenPresets],extras});
    let kept=0;
    for (const name of merged) if (!categoryNames.includes(name)) {
        categoryNames.push(name);
        presetCategories.push(name);
    }
    if (Array.isArray(packet.hiddenPresets)) packet.hiddenPresets.forEach(hideBuiltin);
    const deleted=new Set(readPreference("ps-gpt-deleted-uids",[]));
    for(const value of imported){
        if(isStockCopy(value)||deleted.has(value.uid)){kept++;continue}
        const current=presets.find(v=>v.name===value.name||value.uid&&v.uid===value.uid);
        if(current){
            // Only fast-forward a previously imported, unchanged record.
            if(!current.base||!value.uid||current.uid!==value.uid||current.base!==presetDigest(current)||
                presets.some(v=>v!==current&&v.name===value.name)){kept++;continue}
            window.PSStudio?.renamePreset(current.name,value.name);
            presets=presets.filter(v=>v!==current);
        }
        value.uid=value.uid||newTaskId();
        value.base=presetDigest(value);
        presets.push(value);
    }
    window.PSStudio?.mergeExtras(packet.extras,new Set(allPresets().map(v=>v.name)));
    syncCategories();
    editPreset(null);
    show("已导入 "+(imported.length-kept)+" 个预设，保留本机修改 "+kept+" 个。已保存导入前备份。");
});
function presetDigest(v){
    return node.require("crypto").createHash("sha256").update(JSON.stringify([v.name,v.category,!!v.promptOnly,...fields.map(k=>v[k]||"")])).digest("hex");
}
bind("export", async () => {
    const file = await fs.getFileForSaving("PSB-presets.json", { types: ["json"] });
    if(file){
        for(const p of presets)if(!p.uid)p.uid=newTaskId();
        persist($("preset").value);
        await file.write(JSON.stringify({version:1,presets,categories:presetCategories,hiddenPresets:[...hiddenPresets],extras:window.PSStudio?.presetExtras()},null,2));
    }
});
function matchingPresetName(text) {
    const prompt = text.trim();
    if (!prompt) return "";
    const names = new Set();
    for (const item of allPresets()) if (item.prompt.trim() === prompt) names.add(item.name);
    return names.size === 1 ? [...names][0] : "";
}
function applyPreset(value) {
    appliedPreset = value.name;
    activePresetCard = (value.category || "我的") + ":" + value.name;
    activePresetCategory = value.category || "我的";
    $("prompt").value = value.prompt;
    window.PSStudio?.preset(value);
    if (!value.promptOnly) for (const field of fields.slice(1)) {
        if (field === "model" && value.model !== "default" && !modes.includes(value.model)) {
            option($("model"), value.model, value.model + "（待检测）");
        }
        $(field).value = value[field];
    }
    editPreset(value);
    renderReferences();
    renderPresetCards();
}
bind("cancel", async () => {
    if (running) {
        running.cancelled = true;
        if (running.published) await write(running.job, "cancel", "1");
        show("已请求取消。");
    }
});
async function runArtifactRepair(job, task, notify, scope=null) {
    notify("prepare","正在整理要发送的成图。");
    const root = await getFolder();
    const id = newTaskId();
    const repair = await root.createFolder(id);
    let submitted = false, finished = false;
    try {
        const names=scope?["attachment-1.png"]:(await stageReferences(repair,[path.join(job.nativePath,"result.png")])).names;
        if(scope)await write(repair,names[0],await (await canvasPng(scope.crop)).arrayBuffer(),true);
        const prompt = "Repair only localized compositing defects in the supplied image: visible seams, ghosting, edge halos and stray fragments. Preserve framing, subject, colors, transparency, and all unaffected pixels. Return the entire corrected image with the original aspect ratio. Preserve the original if no defects are visible.";
        const request = {...task,id,kind:"text",prompt,attachments:names,bounds:null,jimengUrls:[],
            manifest:await Promise.all(names.map(async file=>{
                const src=path.join(repair.nativePath,file),image=await loadLocalImage(src);
                return {file,kind:"修复",width:image.naturalWidth,height:image.naturalHeight,bytes:disk.statSync(src).size,
                    sha256:node.require("crypto").createHash("sha256").update(disk.readFileSync(src)).digest("hex")};
            })),
            roleAction:"",analysisSource:"",skill:"",linkedSkill:false,confirmPlacement:false,autoPlace:false,
            upscaleTarget:"",upscale4k:false,internalRepair:true};
        await write(repair,"task.json",JSON.stringify(request));
        await write(repair,"ready","1");
        submitted = true;
        notify("queued","等待 PS Bridge 接收任务。");
        const deadline = Date.now() + 12*60*1000;
        while (Date.now() < deadline) {
            const state = await readJson(repair,"status.json");
            if (state && ["done","error","cancelled"].includes(state.stage)) {
                finished = true;
                if (state.stage !== "done") throw Error(state.message || "AI 修复未完成。");
                notify("mask","已收到成图，正在计算白色修复区域。");
                await buildRepairMask(job,path.join(repair.nativePath,"result.png"),scope);
                return;
            }
            if (state?.stage === "generating" || state?.stage === "upload") {
                notify("service",state.message || "");
            }
            await sleep(850);
        }
        throw Error("AI 修复请求等待超时。");
    } finally {
        if (submitted && !finished) {
            try { await write(repair,"cancel","1"); } catch (_) {}
        } else try { await removeTask(repair); } catch(error) { console.warn(error.message); }
    }
}

async function buildRepairMask(job, repairedFile, scope=null) {
    const [original,repaired] = await Promise.all([
        loadLocalImage(path.join(job.nativePath,"result.png")),loadLocalImage(repairedFile)
    ]);
    const w=original.naturalWidth,h=original.naturalHeight;
    if (Math.abs((repaired.naturalWidth/repaired.naturalHeight)/(scope?scope.crop.width/scope.crop.height:w/h)-1)>.015)
        throw Error("修复结果改变了宽高比，已保留原成图。");
    const make = () => {
        const canvas=document.createElement("canvas");
        canvas.width=w;canvas.height=h;
        return canvas;
    };
    const out=make(), candidate=make(), mask=make();candidate.height=Math.min(128,h);
    const a=out.getContext("2d"),b=candidate.getContext("2d"),m=mask.getContext("2d");
    a.drawImage(original,0,0);

    let changed=0;
    for(let y=0;y<h;y+=128){
        const rows=Math.min(128,h-y);
        b.clearRect(0,0,w,rows);
        if(scope)b.drawImage(repaired,scope.x,scope.y-y,scope.crop.width,scope.crop.height);
        else b.drawImage(repaired,0,-y,w,h);
        const base=a.getImageData(0,y,w,rows),next=b.getImageData(0,0,w,rows),matte=m.createImageData(w,rows);
        for(let i=0;i<base.data.length;i+=4){
            let delta=0;
            for(let j=0;j<4;j++) delta=Math.max(delta,Math.abs(base.data[i+j]-next.data[i+j]));
            const different=(!scope||scope.includes(i/4%w,y+Math.floor(i/4/w))) && delta>=28 && Boolean(base.data[i+3] || next.data[i+3]);
            matte.data[i]=matte.data[i+1]=matte.data[i+2]=different?255:0;
            matte.data[i+3]=255;
            if(different){
                changed++;
                for(let j=0;j<4;j++) base.data[i+j]=next.data[i+j];
            }
        }
        a.putImageData(base,0,y);
        m.putImageData(matte,0,y);
    }
    if(!changed) throw Error("未识别到明显修改，已保留原成图。");
    if(changed/(w*h)>.35) throw Error("AI 修改范围超过 35%，已保留原成图。");
    const save=async(canvas,name)=>{
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
        if(!blob) throw Error("无法保存修复预览。");
        disk.writeFileSync(path.join(job.nativePath,name),new Uint8Array(await blob.arrayBuffer()));
    };
    await save(mask,"repair-mask.png");
    await save(out,"repair-result.png");
}

async function readPlacementAnalysis(entry,repaired=false) {
    const {job,task}=entry;
    const originalFile=path.join(job.nativePath,"placement-original.png");
    if (!disk.existsSync(originalFile)) {
        if (!task.documentId) throw Error("需要 PS 原画面作为分析基准。");
        await host("capturePlacementOriginal",[job.nativePath,task.documentId]);
    }
    const [original,result]=await Promise.all([
        loadLocalImage(originalFile),loadLocalImage(path.join(job.nativePath,repaired?"repair-result.png":"result.png"))
    ]);
    const w=result.naturalWidth,h=result.naturalHeight;
    const factor=Math.min(1,850/Math.max(w,h));
    const aw=Math.max(1,Math.round(w*factor)),ah=Math.max(1,Math.round(h*factor));
    const canvas=document.createElement("canvas");
    canvas.width=aw;canvas.height=ah;
    const ctx=canvas.getContext("2d");
    ctx.drawImage(result,0,0,aw,ah);
    const after=ctx.getImageData(0,0,aw,ah).data;
    ctx.clearRect(0,0,aw,ah);
    let sx=0,sy=0,sw=original.naturalWidth,sh=original.naturalHeight;
    if(["layer","selection","edit"].includes(task.kind) && task.bounds && task.documentWidth && task.documentHeight) {
        const b=task.bounds;
        sx=b.left*sw/task.documentWidth;sy=b.top*sh/task.documentHeight;
        sw=(b.right-b.left)*sw/task.documentWidth;sh=(b.bottom-b.top)*sh/task.documentHeight;
    }
    ctx.drawImage(original,sx,sy,sw,sh,0,0,aw,ah);
    const before=ctx.getImageData(0,0,aw,ah).data;
    const consistent=Math.abs((sw/sh)/(w/h)-1)<=.03;
    let selection=null,protect=null;
    if(task.kind==="edit"&&disk.existsSync(path.join(job.nativePath,"selection.png"))){
        selection=await loadLocalImage(path.join(job.nativePath,"selection.png"));
        ctx.drawImage(selection,0,0,aw,ah);
        const d=ctx.getImageData(0,0,aw,ah).data;
        protect=Uint8Array.from({length:aw*ah},(_,i)=>d[4*i]);
    }
    let tone=consistent?PSBridgeElements.tonePlan(before,after,protect):{kind:"skip",reason:"参考图比例不一致"};
    if(consistent&&!repaired&&task.frame?.bar){
        const state=await readJson(job,"status.json");
        if(state?.chartChannels)tone={kind:"channels",channels:state.chartChannels};
    }
    const {mask,fraction,low}=consistent?PSBridgeElements.difference(before,after,aw):{mask:null,fraction:1};
    if(mask&&protect)for(let i=0;i<mask.length;i++)if(!protect[i])mask[i]=0;
    return {result,w,h,aw,ah,mask,fraction,tone,repaired,before,after,selection,original,sx,sy,sw,sh,low};
}
function canvasPng(canvas) {
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("无法建立 Photoshop 图层缓存。")),"image/png"));
}
async function placeElementRegions(entry, analysis, regions) {
    const files=[], parts=[], {job,task}=entry;
    const {result,w,h,aw,ah,mask,ids}=analysis;
    try {
        for(const box of regions) {
            const x=Math.floor(box.x1*w/aw),y=Math.floor(box.y1*h/ah);
            const width=Math.ceil(box.x2*w/aw)-x,height=Math.ceil(box.y2*h/ah)-y;
            const canvas=document.createElement("canvas");
            canvas.width=width;canvas.height=height;
            const ctx=canvas.getContext("2d");
            ctx.drawImage(result,x,y,width,height,0,0,width,height);
            // Bound readback memory even for an 8K region. Coordinates stay in the original frame.
            const softMask=!!mask&&placementOptions().mask==="auto";
            const matte=document.createElement("canvas");
            matte.width=width;matte.height=height;
            const m=matte.getContext("2d"),tile=document.createElement("canvas");
            tile.width=tile.height=512;
            const t=tile.getContext("2d",{willReadFrequently:true});
            let left=width,top=height,right=0,bottom=0;
            for(let row=0;row<height;row+=512){
                if($("elementDialog")&&!$("elementDialog").open)throw Error("已取消分层。");
                for(let col=0;col<width;col+=512){
                    const tw=Math.min(512,width-col),th=Math.min(512,height-row);
                    const pixels=ctx.getImageData(col,row,tw,th),alpha=m.createImageData(tw,th);
                    const sample=(im,sx,sy,sw,sh)=>{
                        t.clearRect(0,0,tw,th);
                        t.drawImage(im,sx,sy,sw,sh,-x-col,-y-row,w,h);
                        return t.getImageData(0,0,tw,th).data;
                    };
                    const ref=analysis.low&&analysis.original&&sample(analysis.original,analysis.sx,analysis.sy,analysis.sw,analysis.sh);
                    const sel=analysis.selection&&sample(analysis.selection,0,0,analysis.selection.naturalWidth,analysis.selection.naturalHeight);
                    for(let j=0;j<th;j++)for(let i=0;i<tw;i++){
                        const u=col+i,v=row+j,k=4*(j*tw+i);
                        const index=Math.floor((y+v)*ah/h)*aw+Math.floor((x+u)*aw/w);
                        let a=(!mask||(box.id?ids[index]===box.id:mask[index]))?(sel?sel[k]:255):0;
                        // Object masks represent visible pixels, not a changed-pixel intensity.
                        // Preserve the original alpha and color rather than dimming unchanged parts.
                        if(a&&ref&&!analysis.objectMode){
                            const delta=Math.max(...[0,1,2,3].map(c=>Math.abs(pixels.data[k+c]-ref[k+c])));
                            const start=analysis.low*.5;
                            a=Math.round(a*Math.min(1,Math.max(0,(delta-start)/(32-start))));
                        }
                        alpha.data[k]=alpha.data[k+1]=alpha.data[k+2]=a;alpha.data[k+3]=255;
                        if(!softMask)pixels.data[k+3]=Math.round(pixels.data[k+3]*a/255);
                        if(a&&pixels.data[k+3]){
                            left=Math.min(left,u);top=Math.min(top,v);right=Math.max(right,u+1);bottom=Math.max(bottom,v+1);
                        }
                    }
                    if(!softMask)ctx.putImageData(pixels,col,row);
                    else m.putImageData(alpha,col,row);
                }
                await sleep(0);
            }
            if(right<=left||bottom<=top)continue;
            const file="element-"+(parts.length+1)+".png";
            const storeCrop=async(src,name)=>{
                const cut=document.createElement("canvas");cut.width=right-left;cut.height=bottom-top;
                cut.getContext("2d").drawImage(src,-left,-top);
                const location=path.join(job.nativePath,name),blob=await canvasPng(cut);
                disk.writeFileSync(location,new Uint8Array(await blob.arrayBuffer()),{flag:"wx"});
                files.push(location);cut.width=0;src.width=0;
            };
            await storeCrop(canvas,file);
            if(softMask)await storeCrop(matte,file.replace(".png","-mask.png"));
            parts.push({file,softMask,x:x+left,y:y+top,w:right-left,h:bottom-top,name:box.name.trim()||PSBridgeElements.describe(box,aw,ah)});
        }
        if(!parts.length) throw Error("选择范围内没有可置入的新增像素。");
        const options=placementOptions(analysis.repaired,analysis.objectMode?{kind:"balanced"}:analysis.tone);
        const targetBounds = options.align || entry.placement?.options?.align;
        if(analysis.objectMode){options.align=false;options.editable=false;options.skin=false;options.mask="";}
        options.session=entry.placement?.session||entry.placement?.options?.session||task.photoshopSession;
        if(task.kind==="edit")options.patch={bounds:task.bounds,width:task.documentWidth,height:task.documentHeight};
        else if(analysis.objectMode&&targetBounds&&["layer","selection"].includes(task.kind)&&task.bounds&&task.documentWidth&&task.documentHeight)
            options.patch={bounds:task.bounds,width:task.documentWidth,height:task.documentHeight,fit:true};
        const previous=entry.placement;
        const replacePlacement=previous ? {documentId:previous.documentId,layerId:previous.layerId,name:previous.name} : null;
        const reply=await host("placeElements",[job.nativePath,previous?.documentId||task.documentId||0,w,h,parts,...layerInfo(task,task.id),
            {...options,remember:true,replacePlacement}]);
        const [count,documentId,layerId,name,warning,colorStatus,colorPreview]=reply.split("|");
        return {count:Number(count),documentId:Number(documentId),layerId:Number(layerId),name:decodeURIComponent(name),warning,options,colorStatus,colorPreview:colorPreview==="1"};
    } finally {
        for(const file of files)try {disk.unlinkSync(file);}catch(error){console.warn(error.message);}
    }
}
async function readObjectAnalysis(entry,repaired=false){
    // A reference image is useful for changed-object proposals, but is not
    // required for separating objects already present in a generated frame.
    try{return await readPlacementAnalysis(entry,repaired);}
    catch(_){
        const image=await loadLocalImage(path.join(entry.job.nativePath,repaired?"repair-result.png":"result.png"));
        const w=image.naturalWidth,h=image.naturalHeight,factor=Math.min(1,850/Math.max(w,h));
        const aw=Math.max(1,Math.round(w*factor)),ah=Math.max(1,Math.round(h*factor));
        const c=document.createElement("canvas");c.width=aw;c.height=ah;
        const g=c.getContext("2d");g.drawImage(image,0,0,aw,ah);
        return {result:image,w,h,aw,ah,after:g.getImageData(0,0,aw,ah).data,mask:null,fraction:1,repaired};
    }
}
function showElementEditor(entry,analysis) {
    const dialog=$("elementDialog"),canvas=$("elementCanvas"),ctx=canvas.getContext("2d");
    const {aw:w,ah:h,result}=analysis,P=PSBridgeElements;
    const pixels=analysis.after,originalDifference=analysis.mask?.slice();
    let ids=new Int32Array(w*h),names=new Map(),next=1,selected=0,points=[],brush=null,busy=false,undo=null;
    let boxes=[];
    canvas.width=w;canvas.height=h;
    const status=$("elementStatus"),list=$("elementList"),apply=$("elementApply");
    const toolbar=$("elementTools"),mode=$("elementMode"),tol=$("elementTolerance"),radius=$("elementRadius");
    const snapshot=()=>{undo={ids:ids.slice(),names:new Map(names),selected,next}};
    const restore=()=>{if(!undo||busy)return;({ids,names,selected,next}=undo);undo=null;points=[];render()};
    const maskColor=id=>id===selected?[70,160,255]:[25+(id*43)%180,80+(id*71)%150,45+(id*97)%180];
    const draw=()=>{
        ctx.clearRect(0,0,w,h);ctx.drawImage(result,0,0,w,h);
        const image=ctx.getImageData(0,0,w,h);
        for(let i=0;i<ids.length;i++){
            const id=ids[i];if(!id)continue;
            const rgb=maskColor(id),a=id===selected?.50:.27,j=i*4;
            for(let k=0;k<3;k++) image.data[j+k]=Math.round(image.data[j+k]*(1-a)+rgb[k]*a);
        }
        ctx.putImageData(image,0,0);
        if(points.length){ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(const p of points.slice(1))ctx.lineTo(p.x,p.y);ctx.strokeStyle="#b6dbff";ctx.lineWidth=Math.max(2,w/230);ctx.stroke();}
    };
    const render=()=>{
        boxes=P.regionsOf(ids,w,h);
        if(!boxes.some(b=>b.id===selected))selected=boxes[0]?.id||0;
        list.replaceChildren();apply.disabled=busy||!boxes.length;
        for(const b of boxes){
            if(!names.has(b.id))names.set(b.id,"物体 "+b.id);
            const row=document.createElement("div"),choose=document.createElement("button"),name=document.createElement("input"),remove=document.createElement("button");
            row.className="row";choose.type="button";choose.textContent=selected===b.id?"已选":"选择";choose.disabled=busy||selected===b.id;
            choose.onclick=()=>{selected=b.id;render()};
            name.value=names.get(b.id);name.setAttribute("aria-label","物体 "+b.id+" 的图层名称");name.oninput=()=>names.set(b.id,name.value);name.disabled=busy;
            remove.type="button";remove.textContent="移除";remove.disabled=busy;
            remove.onclick=()=>{snapshot();for(let i=0;i<ids.length;i++)if(ids[i]===b.id)ids[i]=0;names.delete(b.id);render()};
            row.append(choose,name,remove);list.appendChild(row);
        }
        draw();
    };
    const detect=(changed=false,keepUndo=true)=>{
        if(busy)return;
        if(keepUndo)snapshot();
        const proposal=changed?{mask:originalDifference,kind:"difference"}:P.objectMask(pixels,w,h,+tol.value);
        const mask=proposal.mask;
        const result=mask?P.objectComponents(mask,pixels,w,h,+tol.value):{ids:new Int32Array(w*h),regions:[]};
        ids=result.ids;const kept=new Set(result.regions.map(b=>b.id));
        for(let i=0;i<ids.length;i++)if(!kept.has(ids[i]))ids[i]=0;
        names=new Map();next=result.regions.reduce((n,b)=>Math.max(n,b.id+1),1);selected=0;points=[];
        status.textContent=result.regions.length?"已生成 "+result.regions.length+" 个轮廓候选，可逐物体修边、移除或合并。"
            :"背景复杂或没有独立候选。请点选相近颜色或沿真实轮廓描绘，不会按矩形输出。";
        render();
    };
    const point=(e,start=false)=>{
        const r=canvas.getBoundingClientRect();
        const scale=Math.min(r.width*canvas.clientWidth/canvas.offsetWidth/w,r.height*canvas.clientHeight/canvas.offsetHeight/h);
        const x=(e.clientX-r.left-(r.width-w*scale)/2)/scale,y=(e.clientY-r.top-(r.height-h*scale)/2)/scale;
        // Ignore the margins of an object-fit:contain canvas, but allow a stroke to reach its edges.
        if(start&&(x<0||y<0||x>=w||y>=h))return null;
        // Polygon vertices mark pixel boundaries, including the bottom and right edges.
        if(mode.value==="outline")return {x:Math.max(0,Math.min(w,x)),y:Math.max(0,Math.min(h,y))};
        return {x:Math.max(0,Math.min(w-1,Math.floor(x))),y:Math.max(0,Math.min(h-1,Math.floor(y)))};
    };
    const addMask=(mask,id)=>{
        for(let i=0;i<mask.length;i++)if(mask[i]&&pixels[i*4+3])ids[i]=id;
        selected=id;render();
    };
    const paint=p=>{
        const r=Math.max(1,+radius.value||1);
        for(let y=Math.max(0,p.y-r);y<=Math.min(h-1,p.y+r);y++)
            for(let x=Math.max(0,p.x-r);x<=Math.min(w-1,p.x+r);x++)if((x-p.x)**2+(y-p.y)**2<=r*r){
                const i=y*w+x;if(mode.value==="erase"){if(ids[i]===selected)ids[i]=0;}
                else if(pixels[i*4+3])ids[i]=selected;
            }
    };
    const stroke=p=>{const n=Math.max(1,Math.ceil(Math.hypot(p.x-brush.x,p.y-brush.y)));
        for(let j=1;j<=n;j++)paint({x:Math.round(brush.x+(p.x-brush.x)*j/n),y:Math.round(brush.y+(p.y-brush.y)*j/n)});
        brush=p;draw();
    };
    canvas.onpointerdown=e=>{
        if(busy||e.button!==0||!e.isPrimary)return;
        const p=point(e,true);if(!p)return;
        const id=ids[p.y*w+p.x];
        if(mode.value==="select"){if(id){selected=id;render()}return;}
        if(mode.value==="merge"){
            if(!selected||!id||id===selected)return;
            snapshot();for(let i=0;i<ids.length;i++)if(ids[i]===id)ids[i]=selected;names.delete(id);render();return;
        }
        if(mode.value==="grow"){
            snapshot();addMask(P.regionAt(pixels,w,h,p.x,p.y,+tol.value),next++);return;
        }
        canvas.setPointerCapture(e.pointerId);
        snapshot();
        if(mode.value==="outline"){points=[p];draw();return;}
        if(!selected&&mode.value==="paint")selected=next++;
        if(selected){brush=p;paint(p);draw();}
    };
    canvas.onpointermove=e=>{
        if(busy||!e.isPrimary)return;
        if(points.length){points.push(point(e));draw();}
        else if(brush)stroke(point(e));
    };
    canvas.onpointercancel=e=>{if(e.isPrimary&&!busy&&(points.length||brush)){brush=null;points=[];restore()}};
    canvas.onpointerup=e=>{
        if(busy||!e.isPrimary)return;
        if(points.length){points.push(point(e));const path=points;points=[];addMask(P.polygonMask(path,w,h),next++);}
        else if(brush){stroke(point(e));brush=null;render();}
    };
    return new Promise(resolve=>{
        let layers=null;
        dialog.onclose=()=>{points=[];brush=null;resolve(layers);};
        dialog.oncancel=e=>{if(busy)e.preventDefault()};
        $("elementDetect").onclick=()=>detect(false);
        const diff=$("elementDifference");diff.disabled=!originalDifference||analysis.fraction>=.35;diff.onclick=()=>detect(true);
        $("elementUndo").onclick=restore;
        $("elementClear").onclick=()=>{if(!busy){snapshot();ids.fill(0);names.clear();render();}};
        $("elementCancel").onclick=()=>{if(!busy)dialog.close()};
        apply.onclick=async()=>{
            busy=true;render();toolbar.querySelectorAll("button,input,select").forEach(e=>e.disabled=true);
            $("elementClear").disabled=$("elementCancel").disabled=true;
            status.textContent="正在建立透明独立 Photoshop 图层…";
            const mask=Uint8Array.from(ids,id=>id?1:0);
            const request=boxes.map(b=>({...b,name:names.get(b.id)}));
            try{
                layers=await placeElementRegions(entry,{...analysis,mask,ids,objectMode:true,selection:null},request);
                dialog.close();
            }catch(e){status.textContent=e.message;render();}
            finally{busy=false;toolbar.querySelectorAll("button,input,select").forEach(e=>e.disabled=false);
                diff.disabled=!originalDifference||analysis.fraction>=.35;$("elementClear").disabled=$("elementCancel").disabled=false;render();}
        };
        mode.value="select";detect(false,false);
        if(!boxes.length&&originalDifference&&analysis.fraction<.35)detect(true,false);
        dialog.showModal();
    });
}

let lastPlacementWarning = "";
function matchSettings() {
    return { lightness:Number(draft.matchLightness ?? 100), colorRange:Number(draft.matchIntensity ?? 100), fade:Number(draft.matchFade ?? 0) };
}
function bindPlacementAnalysis() {
    const psMode = $("psAnalysis"), aiMode = $("aiAnalysis");
    const changeMode = useAI => {
        psMode.checked = !useAI;
        aiMode.checked = useAI;
        saveDraft();
    };
    psMode.onchange = () => changeMode(!psMode.checked);
    aiMode.onchange = () => changeMode(aiMode.checked);
}
function showCacheFeedback(){
    document.querySelector(".cleanup-feedback")?.remove();
    const status=document.createElement("div");
    status.className="cleanup-feedback";
    status.setAttribute("role","status");
    status.innerHTML='<div class="td" aria-hidden="true"><div class="td-file"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 2h9l5 5v15H5zM14 2v6h5M8 12h8M8 16h6"/></svg></div><div class="td-can"><b class="td-lid"></b><div class="td-body"><i></i><i></i><i></i></div></div></div>已提交清理请求';
    (document.querySelector("dialog[open]")||document.body).appendChild(status);
    setTimeout(()=>status.remove(),prefersReducedMotion()?1800:3050);
}
function previewPlacement(entries, action = "") {
    const dialog = $("placementPreview");
    const image = $("previewImage");
    const viewport=$("previewViewport"), zoom=$("previewZoom"), reset=$("previewZoomReset");
    function setZoom(value){
        const oldX=viewport.scrollLeft,oldY=viewport.scrollTop,previous=+zoom.dataset.previous||100;
        zoom.value=String(Math.max(100,Math.min(400,value)));
        image.style.width=zoom.value+"%"; image.style.height=zoom.value+"%";
        viewport.scrollLeft=(oldX+viewport.clientWidth/2)*+zoom.value/previous-viewport.clientWidth/2;
        viewport.scrollTop=(oldY+viewport.clientHeight/2)*+zoom.value/previous-viewport.clientHeight/2;
        zoom.dataset.previous=zoom.value;
    }
    zoom.oninput=()=>setZoom(+zoom.value); reset.onclick=()=>setZoom(100);
    viewport.onwheel=e=>{e.preventDefault();setZoom(+zoom.value-Math.sign(e.deltaY)*10)};
    let drag;
    viewport.onpointerdown=e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};viewport.setPointerCapture(e.pointerId)};
    viewport.onpointermove=e=>{if(drag){viewport.scrollLeft=drag.left+drag.x-e.clientX;viewport.scrollTop=drag.top+drag.y-e.clientY}};
    viewport.onpointerup=viewport.onpointercancel=()=>{drag=null};
    setZoom(100);
    const choice = $("previewChoice");
    const confirm = $("confirmPlacement");
    const later = $("deferPlacement");
    const locate = $("focusPlacement");
    const psMode = $("psAnalysis");
    const aiMode = $("aiAnalysis");
    const checkArtifacts = $("checkPSArtifacts");
    const splitElements = $("splitAddedElements");
    const colorToggle = $("colorPreviewToggle");
    const currentEntry = () => entries[Number(choice.value)];
    const hasRepair = entry => !optedOut.has(entry.job.name) && disk.existsSync(path.join(entry.job.nativePath,"repair-result.png"));
    const controls = [confirm,later,locate,choice,checkArtifacts,splitElements,colorToggle];
    const setBusy = busy => controls.forEach(control => { control.disabled = busy; });
    let imageUrl;
    let releaseCache = () => {};
    let showingDifference = false, showingColor = false;
    let outcome = "later";
    const repairBox = $("repairConsentBox");
    const repairView = $("repairViewBox");
    const optedOut = new Set();
    const reassign = new Set();
    const progress = $("repairProgress");
    const stageNames = {
        prepare:[0,"准备修复素材"], queued:[1,"等待后台接收"], service:[2,"AI 正在修复"],
        mask:[3,"生成黑白蒙版"], done:[4,"修复完成"], error:[null,"修复未完成"]
    };
    let repairStarted = 0, currentStage = 0, repairClock;
    function updateRepairProgress(stage,message) {
        const [step,title] = stageNames[stage];
        if (step !== null) currentStage = step;
        progress.dataset.state=stage==="done"?"complete":stage==="error"?"error":"active";
        $("repairProgressStage").textContent = title;
        $("repairProgressFill").style.width = (currentStage / 4 * 100) + "%";
        $("repairProgressTrack").setAttribute("aria-valuenow", String(currentStage));
        $("repairProgressTrack").setAttribute("aria-valuetext", title);
        const status = $("repairProgressMessage");
        if (status.textContent !== message) status.textContent = message;
    }
    function updateRepairClock() {
        const elapsed = Math.max(0,Math.floor((Date.now()-repairStarted)/1000));
        $("repairProgressTime").textContent = elapsed < 60 ? "已用 " + elapsed + " 秒"
            : "已用 " + Math.floor(elapsed/60) + " 分 " + (elapsed%60) + " 秒";
    }
    progress.hidden = true;
    const showEntry = (mask = false, color = false) => {
        if (imageUrl) URL.revokeObjectURL(imageUrl);
        showingDifference = false;
        showingColor = color;
        checkArtifacts.textContent = "查看黑白差异蒙版";
        checkArtifacts.hidden = !psMode.checked;
        const entry = currentEntry();
        if(typeof window!=="undefined")window.PSStudio?.preview(entry);
        const colorFile="placement-color-preview.png";
        colorToggle.hidden = !(entry.placement?.colorPreview && disk.existsSync(path.join(entry.job.nativePath,colorFile)));
        colorToggle.textContent = color ? "返回生成图" : "查看校色后画面";
        $("placementColorStatus").textContent = entry.placement?.colorStatus || "";
        locate.hidden = !entry.placement?.layerId;
        confirm.textContent = entry.placement || reassign.has(entry.job.name) ? "置入当前文档" : "确认置入";
        later.textContent = entry.placement ? "清除缓存" : "放弃并清除缓存";
        $("previewDimensions").textContent = entry.result.width && entry.result.height
            ? entry.result.width + " × " + entry.result.height + " px" : "";
        $("previewDimensions").textContent += " · " + (entry.task.presetName || "自定义");
        $("previewDimensions").textContent += entry.placement ? " · 已置入" : " · 待置入";
        const repaired = hasRepair(entry);
        const file = color ? colorFile : mask && repaired ? "repair-mask.png" : repaired ? "repair-result.png" : "result.png";
        repairView.hidden = !repaired;
        repairBox.hidden = !!entry.task.transparentFx || !(aiMode.checked && !repaired && !optedOut.has(entry.job.name) && entry.task.provider && entry.task.provider !== "jimeng");
        $("repairConsentDetails").textContent = "将成图发送至 " + (entry.task.providerName || entry.task.provider) +
            " 修复穿帮。这是额外一次 AI 请求，可能计费。";
        if(mask && repaired) $("previewDimensions").textContent = "白色：实际修改区域 · 黑色：保留原图";
        if(color) $("previewDimensions").textContent = "置入后的 Photoshop 画面";
        const data = disk.readFileSync(path.join(entry.job.nativePath,file));
        imageUrl = URL.createObjectURL(new Blob([data], { type: "image/png" }));
        image.src = imageUrl;
        $("previewError").textContent = entry.result.upscaleWarning || "";
    };
    choice.innerHTML = "";
    entries.forEach(({ job,placement }, index) => option(choice,String(index),
        (placement?"已置入 · ":"待置入 · ")+new Date(Number(job.name.split("-")[1])).toLocaleString()));
    choice.hidden = entries.length === 1;
    choice.value = "0";
    function selectPreviewEntry() {
        releaseCache();
        releaseCache = holdImageCache(currentEntry().job);
        showEntry();
    }
    try { selectPreviewEntry(); } catch(error) { releaseCache(); throw error; }
    setBusy(false);
    choice.onchange = () => {
        progress.hidden = true;
        try { selectPreviewEntry(); confirm.disabled = false; } catch (error) {
            image.removeAttribute("src");
            confirm.disabled = true;
            $("previewError").textContent = error.message;
        }
    };
    return new Promise(resolve => {
        dialog.oncancel = event => { if (later.disabled) event.preventDefault(); };
        dialog.onclose = () => {
            clearInterval(repairClock);
            releaseCache();
            if (imageUrl) URL.revokeObjectURL(imageUrl);
            image.removeAttribute("src");
            resolve(outcome);
        };
        $("openPreviewFolder").onclick = async () => {
            const { job } = entries[Number(choice.value)];
            const archive = path.join(path.dirname(job.nativePath), "results");
            const target = disk.existsSync(path.join(archive, job.name + ".png")) ? archive : job.nativePath;
            try { await host("openFolder", [target]); }
            catch (error) { $("previewError").textContent = error.message; }
        };
        later.onclick = async () => {
            setBusy(true);
            try {
                if(disk.existsSync(path.join(currentEntry().job.nativePath,"keep-cache"))) throw Error("请先在连接页的成图缓存中取消锁定。");
                if(!window.confirm("将此项和对应蒙版移到回收站？"))return;
                await write(currentEntry().job,"evict-image-cache","1");
                outcome = "abandoned";
                dialog.close();
                showCacheFeedback();
            } catch (error) {
                $("previewError").textContent = "缓存清理失败：" + error.message;
            } finally {
                setBusy(false);
            }
        };
        locate.onclick = async () => {
            const placement=currentEntry().placement;
            if (!placement?.layerId) return;
            try {
                await host("focusPlacement",[placement.documentId,placement.layerId,placement.name]);
                outcome="focused";
                dialog.close();
            } catch(error) {
                $("previewError").textContent=error.message;
            }
        };
        colorToggle.onclick = () => {
            try { showEntry(false,!showingColor); }
            catch(error) { $("previewError").textContent=error.message; }
        };
        checkArtifacts.onclick = async () => {
            if (!psMode.checked) return;
            if (showingDifference) { showEntry(); return; }
            setBusy(true);
            $("previewError").textContent = "正在比较原画面和成图…";
            try {
                const entry = currentEntry();
                const {mask,aw,ah} = await readPlacementAnalysis(entry,hasRepair(entry));
                if (!mask) throw Error("原画面与成图比例不同，无法生成可信的差异蒙版。");
                const canvas = document.createElement("canvas");
                canvas.width = aw;
                canvas.height = ah;
                const context = canvas.getContext("2d"), pixels = context.createImageData(aw,ah);
                for(let i=0;i<mask.length;i++) {
                    const offset=i*4, shade=mask[i]?255:0;
                    pixels.data[offset]=pixels.data[offset+1]=pixels.data[offset+2]=shade;
                    pixels.data[offset+3]=255;
                }
                context.putImageData(pixels,0,0);
                const blob = await canvasPng(canvas);
                if (imageUrl) URL.revokeObjectURL(imageUrl);
                imageUrl = URL.createObjectURL(blob);
                image.src = imageUrl;
                showingDifference = true;
                showingColor = false;
                colorToggle.textContent = "查看校色后画面";
                checkArtifacts.textContent = "返回成图";
                $("previewDimensions").textContent = "白色为画面差异，黑色为保留区域";
                $("previewError").textContent = "";
            } catch (error) {
                $("previewError").textContent = error.message;
            } finally {
                setBusy(false);
            }
        };
        splitElements.onclick = async () => {
            const entry = currentEntry();
            setBusy(true);
            $("previewError").textContent = "正在分析新增元素…";
            try {
                const analysis = await readObjectAnalysis(entry,hasRepair(entry));
                $("previewError").textContent = "";
                const inserted = await showElementEditor(entry,analysis);
                if (!inserted) return;
                lastPlacementWarning=retainPlacement(entry.job,{
                    ...inserted,warning:["已建立 "+inserted.count+" 个独立图层",inserted.warning].filter(Boolean).join("。")
                });
                outcome = "inserted";
                dialog.close();
            } catch (error) {
                $("previewError").textContent = error.message;
            } finally {
                setBusy(false);
            }
        };
        $("repairMaskView").onclick = () => showEntry(true);
        $("repairImageView").onclick = () => showEntry();
        $("repairOriginal").onclick = () => {
            optedOut.add(entries[Number(choice.value)].job.name);
            showEntry();
        };
        $("repairSkip").onclick = $("repairOriginal").onclick;
        $("repairAccept").onclick = async () => {
            if (!aiMode.checked) return;
            const {job,task} = entries[Number(choice.value)];
            setBusy(true);
            repairBox.hidden = true;
            $("previewError").textContent = "";
            progress.hidden = false;
            currentStage = 0;
            repairStarted = Date.now();
            updateRepairProgress("prepare","将提交到 " + (task.providerName || task.provider) + "。");
            updateRepairClock();
            repairClock = setInterval(updateRepairClock,1000);
            try {
                await runArtifactRepair(job,task,updateRepairProgress);
                showEntry(true);
                updateRepairProgress("done","白色区域采用修复结果，黑色区域保留原图。");
            } catch(error) {
                updateRepairProgress("error",error.message + " 可继续置入原成图。");
            } finally {
                clearInterval(repairClock);
                updateRepairClock();
                setBusy(false);
            }
        };
        confirm.onclick = async () => {
            setBusy(true);
            const { job, task, result, placement } = currentEntry();
            $("previewError").textContent = "正在置入 Photoshop…";
            try {
                const repaired = !optedOut.has(job.name) && disk.existsSync(path.join(job.nativePath,"repair-result.png"));
                const useCurrent = placement || reassign.has(job.name);
                const current = useCurrent || task.photoshopSession ? await getContext() : null;
                if (!useCurrent && task.documentId && task.photoshopSession && task.photoshopSession!==current.sessionId)
                    throw Error("发起时的 Photoshop 文档已经关闭。");
                if (useCurrent && task.kind==="edit" && !current.doc) throw Error("请先打开要置入局部蒙版的 Photoshop 文档。");
                if(useCurrent&&task.documentId&&(current.doc?.id!==task.documentId||task.photoshopSession&&current.sessionId!==task.photoshopSession)
                    &&!window.confirm("原文档与当前文档不一致。确认改放到当前文档？"))return;
                const target = useCurrent ? {...task,documentId:current.doc?.id || 0,photoshopSession:current.sessionId} : task;
                const inserted = await place(job,target,result,repaired,placement?.options || task.placementOptions);
                lastPlacementWarning = retainPlacement(job,inserted);
                outcome = "inserted";
                dialog.close();
            } catch (error) {
                if (error.message.includes("Photoshop 文档已经关闭")) {
                    reassign.add(job.name);
                    confirm.textContent = "置入当前文档";
                    $("previewError").textContent = "原文档已关闭。可切换到目标文档，再点击「置入当前文档」。";
                } else {
                    $("previewError").textContent = error.message + " 图片已保留，可调整文档后再试。";
                }
            } finally {
                setBusy(false);
            }
        };
        dialog.showModal();
        const actionButton = action === "split" ? splitElements : action === "mask" ? checkArtifacts : null;
        if (actionButton && !actionButton.hidden) {
            if (entries.length===1) actionButton.click();
            else choice.focus();
        } else if (action==="mask" && hasRepair(currentEntry())) showEntry(true);
        else if (action==="mask") $("previewError").textContent="AI 分析下，可在确认修复后查看修复蒙版。";
    });
}
async function placementEntries(root) {
    const entries = [];
    for (const job of (await root.getEntries()).sort(newestTaskFirst)) {
        if (!taskIdPattern.test(job.name) ||
            !disk.lstatSync(job.nativePath,{throwIfNoEntry:false})?.isDirectory() ||
            !disk.existsSync(path.join(job.nativePath, "pending-placement")) ||
            !disk.existsSync(path.join(job.nativePath, "result.png")) ||
            disk.existsSync(path.join(job.nativePath,"evict-image-cache"))) continue;
        const task = await readJson(job, "task.json");
        const result = await readJson(job, "status.json");
        if (task?.id === job.name && result?.stage === "done") entries.push({ job, task, result, placement:await readJson(job,"placed.json") });
    }
    return entries;
}
function placementOwner() {
    const key="ps-gpt-placement-owner";
    let owner=preferences.getItem(key);
    if(!owner){
        owner=node.require("crypto").randomBytes(16).toString("hex");
        preferences.setItem(key,owner);
        preferences.flush();
    }
    return owner;
}
async function autoPlaceResult(job,task,result) {
    if(result.late||disk.existsSync(path.join(job.nativePath,"cancel")))return;
    disk.writeFileSync(path.join(job.nativePath,"auto-placement-attempted"),"",{flag:"wx"});
    setProgress("place");
    show("成图已就绪，正在自动置入 Photoshop…");
    try {
        if (task.documentId && task.photoshopSession && (await getContext()).sessionId!==task.photoshopSession)
            throw Error("Photoshop 已重启，请重新选择置入目标。");
        const inserted=await place(job,task,result,false,task.placementOptions);
        const warning=retainPlacement(job,inserted);
        setProgress("complete");
        show(["已自动置入 Photoshop，可从「待置入」回看。",warning,result.upscaleWarning].filter(Boolean).join(" "));
        playSound(completionSound).catch(error=>console.warn(error.message));
    } catch(error) {
        setProgress("preview");
        show("自动置入未完成。"+error.message+" 成图已保留，可从「待置入」确认置入。");
    }
}
let recoveringPlacement=false;
async function recoverAutomaticPlacement(root) {
    if(recoveringPlacement || running || $("run").disabled || document.querySelector("dialog[open]")) return;
    recoveringPlacement=true;
    try {
        const owner=preferences.getItem("ps-gpt-placement-owner");
        if(!owner)return;
        const waiting=(await placementEntries(root)).reverse();
        for(const {job,task,result,placement} of waiting){
            if(running || $("run").disabled || document.querySelector("dialog[open]")) break;
            if(placement || task.autoPlace!==true || task.autoPlaceOwner!==owner ||
                disk.existsSync(path.join(job.nativePath,"auto-placement-attempted")) ||
                disk.existsSync(path.join(job.nativePath,"cancel"))) continue;
            await autoPlaceResult(job,task,result);
        }
    } finally { recoveringPlacement=false; }
}
async function openPendingPlacement(action = "") {
    if ($("run").disabled || recoveringPlacement || $("placementPreview").open) return;
    const entries = await placementEntries(await getFolder());
    if (!entries.length) { show("暂无可查看的成图缓存。"); return; }
    const outcome = await previewPlacement(entries,action);
    if (outcome === "inserted") {
        setProgress("complete");
        show("已置入 Photoshop，预览已保留。" + (lastPlacementWarning ? " " + lastPlacementWarning + "。" : ""));
        playSound(completionSound).catch(error => console.warn(error.message));
    } else if (outcome === "abandoned") { show("已提交成图缓存清理。"); }
    else if (outcome === "focused") { show("已切回原生成图层。"); }
}
bind("pendingPreview", () => openPendingPlacement());
bind("openPlacementMask", () => openPendingPlacement("mask"));
bind("openElementSplit", () => openPendingPlacement("split"));

const skillStoreKey = "ps-gpt-custom-skills-v1";
const skillLibrary = readPreference(skillStoreKey, { custom:[], removed:[] });
const builtinSkills = [
    {id:"wig-naturalization",name:"假发原生化"},
    {id:"cos-portrait-retouch-prompts",name:"美貌还原"},
    {id:"cos-orbit-effects-prompts",name:"环绕特效"}
];
let editingSkill = null;
function currentCustomSkill() {
    return skillLibrary.custom.find(item => item.id === $("promptSkill").value);
}
function refreshSkillControls() {
    const id = $("promptSkill").value;
    $("editSkill").disabled = !!running || !currentCustomSkill();
    $("deleteSkill").disabled = !!running || !id;
    $("deleteSkill").textContent = currentCustomSkill() ? "删除" : "移除";
    $("restoreSkills").hidden = !skillLibrary.removed.length;
    if (!running) $("applySkill").disabled = !id;
}
function renderSkills(selected = preferences.getItem("ps-gpt-active-skill")) {
    const list = builtinSkills.filter(item => !skillLibrary.removed.includes(item.id)).concat(skillLibrary.custom);
    const select = $("promptSkill");
    const signature = JSON.stringify(list.map(s => [s.id, s.name]));
    if (select.dataset.signature !== signature) {
        select.textContent = "";
        for (const item of list) option(select, item.id, item.name);
        if (!list.length) option(select, "", "暂无技能");
        select.dataset.signature = signature;
    }
    if (selected && list.some(item => item.id === selected)) select.value = selected;
    refreshSkillControls();
}
function storeSkills(custom, removed, selected) {
    preferences.setItem(skillStoreKey, JSON.stringify({ custom, removed }));
    skillLibrary.custom = custom;
    skillLibrary.removed = removed;
    preferences.setItem("ps-gpt-active-skill", selected || "");
    renderSkills(selected);
}
function openSkillEditor(item, remove = false) {
    editingSkill = { id: item.id, remove };
    $("skillTitle").textContent = remove ? "确认移除技能" : item.id ? "编辑 Skill" : item.upload ? "确认上传 Skill 名称" : "新建 Skill";
    $("skillName").value = item.name;
    $("skillText").value = item.text || "";
    $("skillName").readOnly = remove;
    $("skillText").parentElement.hidden = remove;
    $("saveSkill").textContent = remove ? "确认移除" : item.upload ? "确认名称并添加" : "保存";
    $("skillHint").textContent = remove ? (item.text ? "将删除此自定义技能的本地副本，原文件不受影响。" : "将从插件列表移除，之后可恢复内置技能。")
        : "仅在应用时将技能说明和参考图发送给优化服务。支持 UTF-8 文本，最多 64 KB。";
    $("skillDialog").showModal();
}
$("promptSkill").addEventListener("change", () => {
    preferences.setItem("ps-gpt-active-skill", $("promptSkill").value);
    refreshSkillControls();
});
bind("newSkill", () => openSkillEditor({name:""}));
bind("editSkill", () => openSkillEditor(currentCustomSkill()));
bind("deleteSkill", () => openSkillEditor(currentCustomSkill() || builtinSkills.find(s => s.id === $("promptSkill").value), true));
bind("restoreSkills", () => storeSkills(skillLibrary.custom, [], $("promptSkill").value));
bind("cancelSkill", () => $("skillDialog").close());
bind("uploadSkill", async () => {
    const file = await fs.getFileForOpening({types:["md","txt"]});
    if (!file) return;
    if (!file.isFile || !/\.(md|txt)$/i.test(file.name) || disk.statSync(file.nativePath).size > 65536)
        throw Error("请选择 64 KB 以内的 SKILL.md、Markdown 或 TXT 文件。");
    let text;
    try { text = new TextDecoder("utf-8",{fatal:true}).decode(new Uint8Array(disk.readFileSync(file.nativePath))).trim(); }
    catch (_) { throw Error("Skill 文件格式不正确，请上传 UTF-8 编码的 .md 或 .txt 文件。"); }
    if (!text || /[\x00-\x08\x0b\x0c\x0e-\x1f\uFFFD]/.test(text)) throw Error("Skill 文件为空或含有二进制内容，请上传有效文本。");
    const name = text.match(/^name:\s*["']?([^\r\n"']+)/m)?.[1] ||
        (/^skill\.md$/i.test(file.name) ? path.basename(path.dirname(file.nativePath)) : file.name.replace(/\.[^.]+$/,""));
    openSkillEditor({name:name.trim().slice(0,48),text,upload:true});
});
bind("saveSkill", () => {
    try {
        const { id, remove } = editingSkill;
        if (remove) {
            const custom = skillLibrary.custom.filter(item => item.id !== id);
            const removed = custom.length === skillLibrary.custom.length ? [...skillLibrary.removed,id] : skillLibrary.removed;
            storeSkills(custom,removed,"");
        } else {
            const name = $("skillName").value.trim(), text = $("skillText").value.trim();
            if (!name || !text || buffers.byteLength(text,"utf8") > 65536) throw Error("请填写名称及 64 KB 以内的技能说明。");
            if ([...builtinSkills,...skillLibrary.custom].some(s => s.id !== id && s.name === name)) throw Error("名称重复，请换一个名称。");
            const item = {id:id || "local-" + Date.now(),name,text};
            storeSkills([...skillLibrary.custom.filter(s => s.id !== id),item],skillLibrary.removed,item.id);
        }
        $("skillDialog").close();
    } catch (error) { $("skillHint").textContent = error.message; }
});

function updateRoleService() {
    const service = $("optimizeProvider");
    $("roleService").textContent = service.selectedOptions[0]?.textContent || "请选择优化服务";
    $("roleService").title = $("roleService").textContent;
}
$("optimizeProvider").addEventListener("change", updateRoleService);
const roleActions = { identify: "识别角色", characterPrompt: "根据角色写提示词", characterComposite: "编写半合成提示词" };
async function previewTaskInputs(job, images, promptText, providerName, textLabel = "提示词") {
    if (!images.length && !promptText) return true;
    const dialog = $("inputPreview");
    const grid = $("inputPreviewGrid");
    const promptSection = $("inputPreviewPrompt");
    const promptContent = $("inputPreviewPromptText");
    const groups = new Map();
    const urls = [];
    try {
        promptSection.hidden = !promptText;
        $("inputPreviewTextLabel").textContent = textLabel;
        promptContent.textContent = promptText;
        grid.hidden = !images.length;
        $("inputPreviewSummary").textContent = "发送至 " + providerName +
            (images.length ? " · " + images.length + " 张参考图" : "");
        for (const { file, label, kind, overlay } of images) {
            if (!groups.has(kind)) {
                const group = document.createElement("section");
                const heading = document.createElement("h3");
                heading.textContent = kind;
                const thumbnails = document.createElement("div");
                thumbnails.className = "input-preview-images";
                group.append(heading, thumbnails);
                grid.appendChild(group);
                groups.set(kind, thumbnails);
            }
            const bytes = disk.readFileSync(path.join(job.nativePath, file));
            const ext = path.extname(file).toLowerCase();
            const mime = ext === ".bmp" ? "image/bmp" : ext === ".png" ? "image/png" : "image/jpeg";
            const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], {type:mime}));
            urls.push(url);
            const figure = document.createElement("figure");
            const picture = document.createElement("img");
            picture.src = overlay || url;
            picture.alt = label;
            const caption = document.createElement("figcaption");
            caption.textContent = label;
            figure.append(picture, caption);
            groups.get(kind).appendChild(figure);
        }
        dialog.returnValue = "cancel";
        $("inputPreviewConfirm").onclick = () => dialog.close("confirm");
        $("inputPreviewCancel").onclick = () => dialog.close("cancel");
        dialog.showModal();
        $("inputPreviewBody").scrollTop = 0;
        $("inputPreviewCancel").focus();
        await new Promise(resolve => dialog.addEventListener("close", resolve, {once:true}));
        return dialog.returnValue === "confirm";
    } finally {
        grid.replaceChildren();
        promptContent.textContent = "";
        promptSection.hidden = true;
        for (const url of urls) URL.revokeObjectURL(url);
    }
}
async function generateTask(optimizing, action, source, batch=null) {
    const studio=typeof window==="undefined"?null:window.PSStudio;
    const characterWriting = action === "characterPrompt" || action === "characterComposite";
    const linked = optimizing && action !== "identify" && !characterWriting && $("linkSkill").checked;
    const selectedSkill = linked || action === "skill" ? $("promptSkill").value : "";
    const composite = linked && $("halfComposite").checked;
    const roleEntry = linked || characterWriting ? $("roleName").value.trim() : "";
    const roleName = characterWriting ? roleEntry.replace(/^.+?\s+·\s+/,"").trim() : roleEntry;
    if (characterWriting && (!roleName || /^(未确定|未发现角色)(?:\s|$)/.test(roleEntry))) {
        $("roleName").focus();
        throw Error("请先识别当前图层的角色，或在角色栏输入角色名。");
    }
    const materials = sourceMaterials(source);
    const referenceFiles = !action && materials.local ? references.filter(f=>(studio?.weightOf?.(f)??50)>0) : [];
    const typed = batch?.prompt ?? $("prompt").value;
    // Snapshot the name with the text, before bridge checks or PS capture can yield.
    const presetName = !materials.prompt || optimizing ? "" : appliedPreset || matchingPresetName(typed);
    const requirements = typed.trim();
    let prompt = action === "identify" || characterWriting ? "" : materials.prompt || action ? requirements : "根据提供的参考素材处理，保留主体、构图、色彩和风格。";
    if (!action && materials.prompt && !requirements) throw Error("已勾选提示词，请填写提示词。");
    if (!action && !linked && !Object.values(materials).some(Boolean)) throw Error("请至少勾选一种素材。");
    if (!action && materials.local && !referenceFiles.length && references.length && !materials.prompt && !materials.layer && !materials.selection)throw Error("请将至少一张参考图的强度调到 0 以上。");
    if (!action && materials.local && !references.length) {
        throw Error("请在下方添加至少一张参考图。");
    }
    const model = $("imageProvider").value === "codex" ? $("model").value || "default" : "default";
    const serviceField = $(optimizing ? "optimizeProvider" : "imageProvider");
    const provider = serviceField.value;
    const jimengUrls = provider === "jimeng" ? $("jimengUrls").value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean) : undefined;
    if (provider === "jimeng" && (materials.layer || materials.selection || referenceFiles.length || !materials.prompt))
        throw Error("即梦官方 API 请选「仅提示词」并按需填写参考图网址。图层及本地文件请用即梦网页端或兼容 API。");
    if (!provider) throw Error("请选择可用的 AI 供应商。");
    const bridge = await checkBridge(provider === "codex");
    if (serviceField.value !== provider) throw Error("供应商设置已变化，请重新选择。");
    const providerName = serviceField.options[serviceField.selectedIndex]?.textContent || provider;
    if (roleActions[action] && !bridge.roleActions) throw Error("请启动支持角色识别的新版 PS Bridge。");
    if (characterWriting && !bridge.characterLayerWriting) throw Error("请重启支持角色图层写词的新版 PS Bridge。");
    if (action === "skill" && !bridge.halfComposite) throw Error("请启动支持选区技能的新版 PS Bridge。");
    if (linked && !bridge.linkedSkill) throw Error("请更新并重启支持技能联动的 PS Bridge。");
    if ((linked || action === "skill") && selectedSkill !== $("promptSkill").value) throw Error("技能列表已变化，请重新选择技能。");
    const custom = linked || action === "skill" ? currentCustomSkill() : null;
    if (custom && !bridge.customSkills) throw Error("请启动支持自定义技能的新版 PS Bridge。");
    const skill = linked || action === "skill" ? $("promptSkill").value : "";
    if ((linked || action === "skill") && !skill) throw Error("请选择一个选区技能。");
    if (provider !== "codex" && !bridge.apiProviders) throw Error("请启动支持 API 的新版 PS Bridge。");
    if (["grs", "aji", "momo", "runninghub"].includes(provider) && !bridge.configurableChannels) throw Error("请启动支持该 API 渠道的新版助手。");
    if (!optimizing && ["gemini","geminiApp"].includes(provider) && $("upscaleTarget").value === "8K" &&
        !bridge.imageCapabilities?.geminiUpscale8k) throw Error("8K 放大需要 Google 官方 Gemini API 地址和新版助手。");
    if (!optimizing && provider === "gemini" && !bridge.geminiImages) throw Error("请启动支持 Gemini 出图的新版助手。");
    if (provider === "geminiApp" && !bridge.geminiAppSilent) throw Error("请先启动支持 Gemini App 静默模式的新版助手。");
    if (optimizing && !bridge.promptOptimization) throw Error("请启动支持提示词优化的新版 PS Bridge。");
    if (!optimizing && !bridge.placementPreview) throw Error("请启动支持成图预览的新版 PS Bridge。");
    if (referenceFiles.length && bridge.protocol !== 2) throw Error("请启动支持多图的新版 PS Bridge。");
    if (!optimizing && model !== "default" && !modes.includes(model)) throw Error("当前桥接校准不包含该模式。");
    const includeBoth = !action && materials.layer && materials.selection;
    const capturePrimary = action === "identify" || characterWriting ? "layer"
        : !optimizing && materials.redraw ? "edit"
        : materials.selection ? "selection"
        : materials.layer ? "layer"
        : linked || action === "skill" ? "selection" : "";
    const analysisSource = optimizing ? capturePrimary : "";
    // Use the same PS context for history and capture. Text/local optimization
    // can still run without Photoshop and must not attach document metadata.
    const needsDocument = !optimizing || !!capturePrimary;
    const context = needsDocument ? await getContext() : studio ? await getContext().catch(() => ({})) : {};
    const { doc, sessionId } = needsDocument ? context : { doc: null };
    const snapshot = studio && optimizing ? studio.snapshot(context.doc, context.sessionId) : null;
    if (characterWriting && !doc) throw Error("请先在 Photoshop 打开图片并选择图层。");
    if(batch && batch.doc!==doc?.id)throw Error("文档已切换，未提交。");
    const kind = optimizing ? "optimize" : capturePrimary || "text";
    const root = await getFolder();
    const id = newTaskId();
    const job = await root.createFolder(id);
    running = { job, published: false, cancelled: false };
    $("run").disabled = $("exchangeChoose").disabled = $("folder").disabled = $("kind").disabled = true;
    setSourceControlsDisabled(true);
    renderReferences();
    $("cancel").disabled = false;
    let acknowledged = false;
    try {
        show("正在准备素材…");
        const bounds = capturePrimary ? await capture(job, doc, capturePrimary) : null;
        if(!optimizing && doc) {
            try { await host("capturePlacementOriginal",[job.nativePath,doc.id]); }
            catch(error) { console.warn("原画面快照不可用",error.message); }
        }
        const attachments = [];
        if (includeBoth) {
            await capture(job, doc, "layer", "attachment-1.png");
            attachments.push("attachment-1.png");
        }
        const {names:localAttachments,screenshots} = await stageReferences(job, referenceFiles, attachments.length);
        attachments.push(...localAttachments);
        const imageLabels = {layer:"当前图层", selection:"Photoshop 选区", edit:"待重绘的选区"};
        const images = capturePrimary ? [{file:"reference.png", label:imageLabels[capturePrimary],
            kind:capturePrimary === "layer" ? "图层" : "选区"}] : [];
        if (includeBoth) images.push({file:"attachment-1.png", label:"当前图层", kind:"图层"});
        localAttachments.forEach((file, index) => images.push({file,
            label:path.basename(referenceFiles[index]) + (screenshots.includes(file) ? " · " + referenceScreenshotNotice : ""),
            kind:"本地参考图"}));
        const extra=studio ? await studio.prepare({job,images,referenceFiles,attachments,provider,bridge,optimizing,action,characterWriting,prompt,batch,kind,jimengUrls}) : {};
        prompt=extra.prompt ?? prompt;
        const visiblePrompt = characterWriting ? [roleName,extra.composition].filter(Boolean).join("\n") : prompt === requirements || extra.showPrompt ? prompt : "";
        if (running.cancelled || !(await previewTaskInputs(job, images, visiblePrompt,
            providerName,characterWriting ? "角色名" : "提示词"))) {
            running.cancelled = true;
        }
        if (running.cancelled) { setProgress("cancelled"); show("已取消。"); return; }
        const task = {
            ...extra.metadata,composition:extra.composition,userPrompt:!optimizing&&materials.prompt?typed:undefined,
            presetName, jimengUrls,
            providerName,
            id, kind, model, provider, prompt, bounds, attachments, documentId: doc && doc.id, confirmPlacement: !optimizing,
            autoPlace: !optimizing,
            autoPlaceOwner: !optimizing ? placementOwner() : undefined,
            photoshopSession: !optimizing ? sessionId : undefined,
            placementOptions: !optimizing ? placementOptions() : undefined,
            analysisSource, skill, skillText: custom?.text, linkedSkill: linked,
            roleAction: linked ? (composite ? "composite" : "") : roleActions[action] ? action : "", roleName,
            openaiModel: !optimizing && provider === "openai" ? $("additionalModel").value : "",
            openaiQuality: !optimizing && provider === "openai" ? $("additionalQuality").value : "",
            codexModel: !optimizing && provider === "codex" ? $("additionalModel").value : "",
            codexThinking: !optimizing && provider === "codex" ? $("additionalQuality").value : "",
            runningHubModel: !optimizing && provider === "runninghub" ? $("additionalModel").value : "",
            resolution: optimizing ? "" : $("resolution").value,
            geminiModel: !optimizing && provider === "gemini" ? $("geminiModel").value : "",
            geminiThinking: !optimizing && provider === "gemini" ? $("geminiThinking").value : "",
            upscaleTarget: !optimizing && ["gemini","geminiApp"].includes(provider) &&
                !$("upscaleField").hidden && !$("upscaleTarget").selectedOptions?.[0]?.disabled ? $("upscaleTarget").value || "" : "",
            documentWidth: doc && doc.width, documentHeight: doc && doc.height,
            size: $("size").value, quality: $("quality").value, background: $("background").value
        };
        if(studio && await studio.enqueue(job,task,batch)){
            acknowledged=false;
            running.published=true;
            return;
        }
        await write(job, "task.json", JSON.stringify(task));
        await write(job, "ready", "1");
        running.published = true;
        if (screenshots.length) show(referenceScreenshotNotice);
        if (running.cancelled) await write(job, "cancel", "1");
        const start = Date.now();
        const waitMinutes = task.upscaleTarget === "8K" ? 32 : task.upscaleTarget === "4K" ? 22 : 15;
        while (Date.now() - start < 1000 * 60 * waitMinutes) {
            const state = await readJson(job, "status.json");
            if (state && ["done", "error", "cancelled"].includes(state.stage)) {
                acknowledged = true;
                if (state.stage === "cancelled" || running.cancelled) { setProgress("cancelled"); show("已取消。"); return; }
                if (state.stage === "error") throw Error(state.message);
                if (optimizing) {
                    if (typeof state.optimizedPrompt !== "string" || !state.optimizedPrompt.trim()) {
                        throw Error("未收到可回填的优化提示词。");
                    }
                    setProgress("optimizeApply", action === "identify" ? "回填角色" : "");
                    $("cancel").disabled = true;
                    try { await removeTask(job); } catch (error) { console.warn(error.message); }
                    running.cleaned = true;
                    if (action === "identify") {
                        $("roleName").value = state.optimizedPrompt.trim().replace(/\s+/g, " ").slice(0, 120);
                        selectTab("generate");
                        saveDraft();
                        revealField("roleName");
                        setProgress("optimized", "角色已回填");
                        show("角色栏已更新，可手动修正后再写提示词。");
                        return;
                    }
                    const needsClarification = (linked || action) && state.optimizedPrompt.trim().startsWith("需要补充：");
                    if (needsClarification) {
                        setProgress("optimized", "需要补充信息");
                        show(state.optimizedPrompt);
                        return;
                    }
                    if(snapshot?.documentId){
                        const active=await getContext();
                        if(active.doc?.id!==snapshot.documentId||active.sessionId!==snapshot.sessionId){
                            studio.applyOptimization(typed,state.optimizedPrompt,snapshot);
                            show("写词期间文档已切换，结果已保存到优化历史，未覆盖当前提示词。");return;
                        }
                    }
                    if(studio && !studio.applyOptimization(typed,state.optimizedPrompt,snapshot)){show("保留原词，可查看对比。");return;}
                    if(studio&&(typingChinese($("prompt"))||$("prompt").value!==typed)){
                        show("已保留输入中的内容，新结果可在对比记录中回填。");return;
                    }
                    $("prompt").value = state.optimizedPrompt;
                    studio?.syncPromptVersion?.();
                    saveDraft();
                    selectTab("generate");
                    revealField("prompt");
                    setProgress("optimized");
                    show(linked ? (composite ? "技能与半合成提示词已融合回填。" : "技能与提示词已融合回填。") : action === "characterComposite" ? "半合成提示词已回填。" : "提示词已回填。");
                    return;
                }
                acknowledged = false;
                $("cancel").disabled = true;
                await autoPlaceResult(job,task,state);
                return;
            }
            if (!running.cancelled) {
                if (state && progressStages[state.stage] && progressStage !== state.stage) {
                    const actionLabel = state.stage === "optimizing" ? providerName + " 正在" + (roleActions[action] || "优化提示词")
                        : state.stage === "generating" ? providerName + " 正在生成" : "";
                    setProgress(state.stage, actionLabel);
                }
                const message = state ? state.message : "等待 PS Bridge 接收任务";
                show(message + " · " + Math.floor((Date.now() - start) / 1000) + " 秒");
            }
            await sleep(850);
        }
        await write(job, "cancel", "1");
        throw Error("等待超时，已请求助手取消。");
    } finally {
        const shouldClean = !running.cleaned && (!running.published || (acknowledged && optimizing));
        running = null;
        $("exchangeChoose").disabled = $("folder").disabled = $("kind").disabled = false;
        setSourceControlsDisabled(false);
        renderReferences();
        $("cancel").disabled = true;
        if (shouldClean) await removeTask(job);
    }
}
const taskButtons = ["run", "optimizePrompt", "halfComposite", "linkSkill", "identifyRole", "rolePrompt", "applySkill", "promptSkill", "uploadSkill", "newSkill", "editSkill", "deleteSkill", "restoreSkills"];
async function runTask(optimizing, action = "", batch=null) {
    if (running || recoveringPlacement || $("run").disabled) return;
    if(typingChinese(document.activeElement))return;
    const source = $("kind").value || "text";
    if (!optimizing) {
        try { unlockSound().catch(() => {}); } catch (_) {}
    }
    for (const id of taskButtons) $(id).disabled = true;
    $("roleName").readOnly = action==="identify";
    if (optimizing) {
        syncPromptActions();
        $("loadPrompt").disabled = $("preset").disabled = true;
    }
    setProgress(optimizing ? "optimizePrepare" : "prepare", roleActions[action] ? "准备" + roleActions[action] : "");
    try { await generateTask(optimizing, action, source,batch); }
    catch (error) {
        setProgress("error");
        if (!optimizing) playSound(failureSound).catch(audioError => console.warn(audioError.message));
        throw error;
    }
    finally {
        for (const id of taskButtons) $(id).disabled = false;
        $("roleName").readOnly = false;
        refreshSkillControls();
        if (optimizing) {
            $("prompt").readOnly = false;
            syncPromptActions();
            $("loadPrompt").disabled = $("preset").disabled = false;
        }
    }
}
bind("run", () => runTask(false));
bind("optimizePrompt", () => runTask(true));
bind("identifyRole", () => runTask(true, "identify"));
bind("rolePrompt", () => runTask(true, $("halfComposite").checked ? "characterComposite" : "characterPrompt"));
bind("applySkill", () => runTask(true, "skill"));
bind("openLayerExport", async () => {
    const root = await getFolder();
    const directory = path.join(root.nativePath, "layer-exports");
    disk.mkdirSync(directory, { recursive: true });
    await host("openFolder", [directory]);
});
bind("exportLayers", async () => {
    const button = $("exportLayers");
    if (running || button.disabled) return;
    button.disabled = true;
    try {
        const { doc } = await getContext();
        if (!doc) throw Error("请先打开要导出的 Photoshop 文档。");
        const root = await getFolder();
        const directory = path.join(root.nativePath, "layer-exports", new Date().toISOString().replace(/[:.]/g, "-"));
        disk.mkdirSync(directory, { recursive: true });
        show("正在分别导出 Photoshop 图层…");
        const result = await host("exportLayers", [directory, doc.id]);
        const divider = result.indexOf("|");
        const count = result.slice(0, divider);
        const skipped = result.slice(divider + 1);
        show("已导出 " + count + " 个图层 PNG。\n" + directory + (skipped ? "\n未导出：\n" + skipped : ""));
    } finally { button.disabled = false; }
});
for (const id of ["imageProvider", "optimizeProvider"]) {
    const field = $(id);
    const key = "ps-gpt-" + id;
    const saved = preferences.getItem(key);
    if (saved && Array.from(field.options).some(option => option.value === saved)) field.value = saved;
    else if (saved) { option(field, saved, "等待同步供应商…"); field.value = saved; }
    field.addEventListener("change", () => preferences.setItem(key, field.value));
}
renderResolution();
renderAdditionalModels();
updateRoleService();
fillCategories(categoryOrigins["我的"]);
updatePresets();
restoreDraft();
$("psAnalysis").checked = !$("aiAnalysis").checked;
bindPlacementAnalysis();
if (typeof draft.presetPrompt !== "string") {
    const current = selectedPreset();
    $("presetPrompt").value = current ? current.prompt : $("prompt").value;
    $("presetSettings").checked = !!current && !current.promptOnly;
}
updatePresetEditor();
renderPresetCards();
// Keep fixed slots so cards can cross the two columns without moving other controls.
const groups = new Map();
for (const option of $("orderGroup").options) {
    const key = option.value;
    const nodes = key === "tabs" ? tabs.slice() : Array.from($(key).querySelectorAll(".card"));
    const slots = nodes.map(node => {
        const slot = document.createComment("panel slot");
        node.before(slot);
        return slot;
    });
    const labels = nodes.map(node => key === "tabs" ? node.textContent.trim()
        : node.querySelector("h2,summary,.field-title").textContent.trim());
    const ids = nodes.map((node,i)=>node.id || labels[i]);
    const storage = "ps-gpt-order-v1-" + key;
    const saved = readPreference(storage,[]);
    if(key==="connection" && Array.isArray(saved)) {
        const old=saved.indexOf("额度与累计用量");
        if(old>=0) saved[old]="额度与用量";
    }
    const order = Array.from(new Set([...(Array.isArray(saved)?saved:[]),...ids])).filter(id=>ids.includes(id));
    function apply(save) {
        const sorted = order.map(id=>nodes[ids.indexOf(id)]);
        const shouldFlip = save && !prefersReducedMotion() && sorted.some(n => n.animate);
        const before = shouldFlip ? new Map(sorted.map(n => [n, n.getBoundingClientRect()])) : null;
        slots.forEach((slot,i)=>slot.after(sorted[i]));
        if (key === "tabs") {
            tabs.splice(0,tabs.length,...sorted);
            requestAnimationFrame(() => syncTabIndicator(true));
        }
        if (before) {
            for (const node of sorted) {
                const prev = before.get(node);
                const next = node.getBoundingClientRect();
                const dx = prev.left - next.left;
                const dy = prev.top - next.top;
                if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                    node.animate(
                        [{ transform: "translate3d(" + dx + "px, " + dy + "px, 0)" }, { transform: "none" }],
                        { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
                    );
                }
            }
        }
        if (save) preferences.setItem(storage,JSON.stringify(order));
    }
    groups.set(key,{ids,labels,order,apply,nodes});
    apply(false);
}
// Register each row independently so a move never detaches a caption from its field.
function orderOption(key, title) {
    option($("orderGroup"),key,title);
    return $("orderGroup").lastElementChild;
}
function registerControls(key,title,nodes,labels) {
    const ids = nodes.map((node,i)=>node.id || node.querySelector("[id]")?.id || labels[i]);
    const storage = "ps-gpt-order-v1-"+key;
    const saved = readPreference(storage,[]);
    const order = [...new Set([...(Array.isArray(saved)?saved:[]),...ids])].filter(id=>ids.includes(id));
    const slots = nodes.map(node=>{
        const slot=document.createComment("control");
        node.before(slot);
        return slot;
    });
    function apply(save) {
        slots.forEach((slot,i)=>slot.after(nodes[ids.indexOf(order[i])]));
        const parent=slots[0].parentElement;
        if (parent.matches(".role-actions,.skill-row"))
            parent.style.gridTemplateColumns = order[0]===ids[0] ? "" : "auto minmax(0,1fr)";
        if(save) preferences.setItem(storage,JSON.stringify(order));
    }
    orderOption(key,title);
    groups.set(key,{ids,labels,order,apply});
    apply(false);
}
function registerFields(key,title,selector,names) {
    const nodes=Array.from(document.querySelectorAll(selector));
    registerControls(key,title,nodes,names.split("|"));
}
registerControls("services","模型与渠道 · 字段",[$("imageProvider").parentElement,$("optimizeProvider").parentElement],["出图服务","优化服务"]);
registerFields("outputs","输出设置 · 字段",".output-fields > *","出图模式|尺寸与质量|分辨率|Gemini API 出图模型|思考深度|其他模型与质量档|放大至 4K|背景");
registerFields("sizeQuality","尺寸与质量",".output-fields > .grid > label","尺寸或比例|质量");
registerFields("extraFields","其他模型与质量档","#additionalModelFields > label","出图模型|质量档");
registerFields("roleRows","角色与半合成 · 行",".role-tools > .skill-row,.role-tools > .role-actions","角色识别|角色提示词与半合成");
registerFields("money","Gemini API · 用量","#connection .grid > div","本月预估费用|本月预算剩余");
registerControls("presetFields","保存预设 · 字段",[$("name").parentElement,$("presetCategory").parentElement,$("presetPrompt").parentElement],["预设名","分类","提示词"]);
const rowNames = {
    loadPrompt:"提示词工具", optimizePrompt:"提示词", roleName:"角色识别", rolePrompt:"角色提示词", promptSkill:"选区技能", newSkill:"技能管理",
    openPlacementMask:"图层调整", addReferences:"本地参考图", exportLayers:"图层导出",
    save:"预设管理", import:"预设文件", folder:"桥接状态", exchangeOpen:"交接目录", exchangeChoose:"目录选项", exchangeUp:"目录导航",
    geminiApiLimits:"Gemini API", chooseSound:"完成提示音", chooseSoundFailure:"失败提示音",run:"底部操作",
    exchangeFileCopy:"成图预览",saveSkill:"技能编辑",confirmPlacement:"待置入预览"
};
for (const [first,title] of Object.entries(rowNames)) {
    const nodes=Array.from($(first).parentElement.children);
    const labels=nodes.map(node=>({roleName:"角色名",promptSkill:"技能列表",jumpReferences:"参考图"})[node.id] || node.textContent.trim());
    registerControls("row-"+first,title+" · 按钮",nodes,labels);
}
// Reapply user order after model discovery, skill edits or preset changes.
// Observe only replacement of children, and preserve the selected value.
function watchChoices(container,title) {
    const select=container.tagName==="SELECT";
    const key="choices-"+container.id;
    const menu=orderOption(key,title);
    const observer=new MutationObserver(rebuild);
    function rebuild(){
        const nodes=Array.from(container.children).filter(n=>select || n.tagName==="BUTTON");
        const ids=nodes.map(n=>select?n.value:n.textContent);
        const labels=nodes.map(n=>n.textContent);
        const storage="ps-gpt-order-v1-"+key+(container.id==="presetCards"?"-"+activePresetCategory:"");
        const saved=readPreference(storage,[]);
        const prior=Array.isArray(saved)?saved:[];
        const order=[...new Set([...prior,...ids])].filter(id=>ids.includes(id));
        menu.disabled=order.length<2 || order.length!==ids.length;
        function apply(save) {
            if (menu.disabled) return;
            if (save) preferences.setItem(storage,JSON.stringify([...order,...prior.filter(id=>!ids.includes(id))]));
            const sorted=order.map(id=>nodes[ids.indexOf(id)]);
            if (sorted.every((n,i)=>container.children[i]===n)) return;
            observer.disconnect();
            const value=container.value;
            container.append(...sorted);
            if (select) container.value=value;
            observer.observe(container,{childList:true});
        }
        groups.set(key,{ids,labels,order,apply});
        apply(false);
        if ($("orderDialog").open && ($("orderGroup").value===key || $("orderSearch").value)) filterOrderGroups();
    }
    observer.observe(container,{childList:true});
    rebuild();
}
for(const [id,title] of Object.entries({
    imageProvider:"出图服务", optimizeProvider:"优化服务", promptSkill:"选区技能",
    model:"出图模式",resolution:"分辨率",geminiModel:"Gemini 模型",
    geminiThinking:"思考深度",additionalModel:"出图模型",additionalQuality:"质量档",
    preset:"全部预设",presetCards:"当前分类预设"
})) watchChoices($(id),"选项 · "+title);
orderOption(categoryGroup,"选项 · 预设分类");
registerCategoryOrder();
function filterOrderGroups(){
    if(!$("orderSearch").value && document.activeElement!==$("orderSearch"))$("orderSearch").parentElement.classList.remove("expanded");
    const menu=$("orderGroup"), query=$("orderSearch").value.trim().toLowerCase();
    let found=null;
    for(const item of menu.options){
        const group=groups.get(item.value);
        item.hidden=!!query && ![item.textContent,...group.labels].some(label=>label.toLowerCase().includes(query));
        if(!item.hidden && !item.disabled && !found) found=item;
    }
    if(!found) menu.selectedIndex=-1;
    else if(!menu.value || menu.selectedOptions[0].hidden || menu.selectedOptions[0].disabled) menu.value=found.value;
    renderOrder();
}
function bindRubberSearch(input){
    const shell=document.createElement("div");
    shell.className="rubber-search";
    shell.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>';
    input.before(shell);shell.appendChild(input);
    input.type="search";
    let anim;
    function stretch(open){
        shell.classList.toggle("expanded",open);
        if(prefersReducedMotion()||!shell.animate)return;
        const frames=open?[[0,.76,1],[.35,1.055,.9],[.59,.96,1.06],[.79,1.015,1],[1,1,1]]:
            [[0,1,1],[.42,.69,1.06],[.71,.79,.96],[1,.76,1]];
        if(anim)anim.cancel();
        anim=shell.animate(frames.map(([offset,x,y])=>({offset,transform:"scale("+x+","+y+")",easing:"ease-in-out"})),{duration:open?680:480});
    }
    input.addEventListener("focus",()=>stretch(true));
    input.addEventListener("blur",()=>{if(!input.value)stretch(false)});
    shell.addEventListener("click",()=>input.focus());
}
bindRubberSearch($("orderSearch"));
$("orderSearch").oninput=e=>{if(!e.isComposing)filterOrderGroups()};
$("orderSearch").oncompositionend=filterOrderGroups;
function renderOrder() {
    const unavailable=!$("orderGroup").value || $("orderGroup").selectedOptions[0].disabled;
    $("orderReset").disabled=unavailable;
    if(unavailable) { $("orderList").textContent="没有可排序的匹配项，请尝试其他关键词。"; return; }
    const {ids,labels,order,apply,nodes} = groups.get($("orderGroup").value);
    // Skip invisible cards when moving one visible step. Keep their slots for later.
    const positions=order.map((id,i)=>i).filter(i=>!nodes || !nodes[ids.indexOf(order[i])].hidden);
    const visible=positions.map(i=>order[i]);
    const list = $("orderList");
    list.replaceChildren();
    function move(from,to) {
        if (from < 0 || from === to || to < 0 || to >= visible.length) return;
        visible.splice(to,0,visible.splice(from,1)[0]);
        positions.forEach((pos,i)=>order[pos]=visible[i]);
        apply(true);
        renderOrder();
        list.children[to]?.scrollIntoView({block:"nearest"});
    }
    renderMoves(list, visible.map(id => labels[ids.indexOf(id)]), move, (row,title) => {
        const label = document.createElement("span");
        label.textContent = "⠿  " + title;
        row.appendChild(label);
    });
}
// Work in untransformed scroll coordinates so yielding neighbours cannot change the drop target.
function forceReorder(handle,item,container,getItems,commit){
    let drag=null,suppress=false;
    function tick(now){
        const d=drag;
        if(!d||!d.started)return;
        if(!item.isConnected||!container.offsetWidth){end(false);return}
        const area=container.getBoundingClientRect(),x=d.x,y=d.y;
        const inside=x>=area.left&&x<=area.right&&y>=area.top&&y<=area.bottom;
        const scroll=Math.max(0,y-area.bottom+34)-Math.max(0,area.top+34-y);
        if(inside&&scroll)container.scrollTop+=Math.sign(scroll)*Math.ceil(Math.abs(scroll)/5);
        const shift=container.scrollTop-d.scroll;
        const candidates=d.boxes.filter(r=>r.node!==item && x>=r.left-6 && x<=r.right+6);
        const before=candidates.find(r=>y+shift<r.top+r.height/2);
        const last=candidates[candidates.length-1];
        const pos=before?before.index:last?last.index+1:d.from;
        d.to=inside && candidates.length ? pos-(pos>d.from?1:0) : -1;
        const dt=Math.min(.05,(now-d.last)/1000),steps=Math.max(1,Math.ceil(dt*240)),h=dt/steps;
        d.last=now;
        const own=d.boxes[d.from],delta=y-d.y0+shift;
        for(const r of d.boxes){
            if(r===own){
                const dx=Math.max(area.left-r.left,Math.min(area.right-r.right,x-d.x0));
                r.node.style.transform="translate("+dx+"px,"+delta+"px)";
                continue;
            }
            const target=d.to<0?0:r.index>d.from&&r.index<=d.to?-1:r.index<d.from&&r.index>=d.to?1:0;
            const goal=target*(own.height+own.gap);
            const distance=Math.abs(own.top+delta+own.height/2-r.top-r.dy-r.height/2);
            const overlap=Math.min(1,Math.max(0,((own.height+r.height)/2-distance)/r.height));
            const omega=2*Math.PI/.3;
            for(let j=0;j<steps;j++){
                r.v+=((goal-r.dy)*omega*omega-2*.72*omega*r.v)*h;
                r.dy+=r.v*h;r.press+=(overlap-r.press)*Math.min(1,h*30);
            }
            if(prefersReducedMotion()){r.dy=goal;r.press=0;}
            const sameColumn=Math.abs(own.left-r.left)<8;
            r.node.style.transform="translateY("+(sameColumn?r.dy:0)+"px) scale("+(1+r.press*.025)+","+(1-r.press*.22)+")";
            r.node.style.filter=target?"brightness(1.06)":"";
        }
        if(!prefersReducedMotion())d.frame=requestAnimationFrame(tick);
    }
    function cancel(){end(false)}
    function escape(e){if(e.key==="Escape"){e.preventDefault();end(false)}}
    function end(save){
        if(!drag)return;
        const d=drag;
        cancelAnimationFrame(d.frame);
        if(d.started && save)tick(performance.now());
        if(drag!==d)return;
        drag=null;cancelAnimationFrame(d.frame);
        window.removeEventListener("blur",cancel);
        document.removeEventListener("keydown",escape,true);
        if(!d.started)return;
        suppress=true;
        const start=item.getBoundingClientRect();
        for(const r of d.boxes){
            r.node.style.transform="";r.node.style.filter="";r.node.classList.remove("force-up");
        }
        const moved=save && d.to>=0 && d.to!==d.from;
        const result=moved?commit(d.from,d.to,d.boxes):item;
        if(result?.isConnected&&!prefersReducedMotion()){
            const final=result.getBoundingClientRect();
            result.animate([{transform:"translate("+(start.left-final.left)+"px,"+(start.top-final.top)+"px) scale(1.015)"},{transform:"none"}],{duration:300,easing:"cubic-bezier(.34,1.3,.64,1)"});
        }
    }
    handle.addEventListener("click",e=>{
        if(suppress&&e.detail){e.stopImmediatePropagation();e.preventDefault()}
        suppress=false;
    },true);
    handle.onpointerdown=e=>{
        if(drag||!e.isPrimary||e.button!==0||e.target.closest("button") && !handle.contains(e.target.closest("button")))return;
        suppress=false;
        const boxes=getItems().filter(n=>!n.hidden&&n.offsetHeight).map((node,index)=>{
            const {top,left,right,height}=node.getBoundingClientRect();
            return {node,index,top,left,right,height,dy:0,v:0,press:0,gap:parseFloat(getComputedStyle(node.parentElement).rowGap)||0};
        });
        const from=boxes.findIndex(r=>r.node===item);
        if(from<0)return;
        handle.setPointerCapture(e.pointerId);
        drag={id:e.pointerId,x0:e.clientX,y0:e.clientY,boxes,from,to:from,scroll:container.scrollTop};
        window.addEventListener("blur",cancel);
        document.addEventListener("keydown",escape,true);
    };
    handle.onpointermove=e=>{
        const d=drag;if(!d||e.pointerId!==d.id)return;
        d.x=e.clientX;d.y=e.clientY;
        if(!d.started){
            if(Math.hypot(d.x-d.x0,d.y-d.y0)<5)return;
            d.started=true;item.classList.add("force-up");d.last=performance.now();
            tick(d.last);
        }else if(prefersReducedMotion())tick(performance.now());
    };
    handle.onpointerup=e=>{
        if(drag&&e.pointerId===drag.id){drag.x=e.clientX;drag.y=e.clientY;end(true)}
    };
    handle.onlostpointercapture=handle.onpointercancel=cancel;
}
function renderMoves(list, visible, move, addLabel) {
    visible.forEach((title,i)=>{
        const row = document.createElement("div");
        row.className = "bar";
        addLabel(row,title);
        forceReorder(row.firstElementChild,row,list,()=>Array.from(list.children),(from,to)=>{
            move(from,to);return list.children[to];
        });
        for (const delta of [-1,1]) {
            const button = document.createElement("button");
            button.textContent = delta<0?"↑":"↓";
            button.setAttribute("aria-label",(delta<0?"上移":"下移")+title);
            button.disabled = i+delta<0 || i+delta>=visible.length;
            button.onclick = ()=>move(i,i+delta);
            row.appendChild(button);
        }
        list.appendChild(row);
    });
}
$("orderGroup").onchange = renderOrder;
bind("orderDone",()=>$("orderDialog").close());
bind("orderReset",()=>{
    const {ids,order,apply} = groups.get($("orderGroup").value);
    order.splice(0,order.length,...ids);
    apply(true);
    renderOrder();
});
function openPageOrder(page) {
    $("orderSearch").value="";
    $("orderGroup").value=page;
    filterOrderGroups();
    $("orderDialog").showModal();
    $("orderList").scrollTop=0;
}
function installCardGrips(page) {
    const {nodes,ids,labels,order,apply}=groups.get(page);
    const main=$("panelContent");
    nodes.forEach((card,index)=>{
        const head=card.querySelector(".fold-head,summary");
        const grip=document.createElement("button");
        grip.type="button";
        grip.className="card-grip";
        grip.innerHTML='<svg viewBox="0 0 16 20" aria-hidden="true">'+[4,10,16].map(y=>'<circle cx="5" cy="'+y+'" r="1.9"/><circle cx="11" cy="'+y+'" r="1.9"/>').join("")+'</svg>';
        grip.title="拖动调整「"+labels[index]+"」的位置，单击打开排序";
        grip.setAttribute("aria-label",grip.title);
        head.appendChild(grip);
        grip.onclick=e=>{e.preventDefault();e.stopPropagation();openPageOrder(page)};
        forceReorder(grip,card,main,()=>order.map(id=>nodes[ids.indexOf(id)]),(from,to,boxes)=>{
            const positions=boxes.map(r=>order.indexOf(ids[nodes.indexOf(r.node)]));
            const visible=positions.map(i=>order[i]);
            visible.splice(to,0,visible.splice(from,1)[0]);
            positions.forEach((pos,i)=>order[pos]=visible[i]);
            apply(true);head.scrollIntoView({block:"nearest"});return card;
        });
    });
}
installFolds();
for(const tab of tabs) installCardGrips(tab.getAttribute("aria-controls"));
renderSkills();
const savedPage = preferences.getItem("ps-gpt-tab");
if (tabs.some(tab => tab.getAttribute("aria-controls") === savedPage)) selectTab(savedPage);
renderReferences();
bindSound(completionSound);
bindSound(failureSound, "Failure");
updateExchangePath();
refreshExchange();
setInterval(() => refreshExchange(), 3000);
reportPanelStatus();
installDialogBackdropDismiss();
try { hideHostResizeGripper(); } catch(error) { console.warn(error.message); }
setInterval(reportPanelStatus, 3000);

function installAppleUX() {
    // 1. Sync sliding tab indicator on init and resize.
    requestAnimationFrame(() => syncTabIndicator(true));
    window.addEventListener("resize", () => syncTabIndicator(true));
    // 2. Sync Photoshop source chip states for older CEP builds without :has().
    const syncSourceChips = () => {
        for (const label of document.querySelectorAll("#sourceChecks label, #sourceRedrawLabel")) {
            const box = label.querySelector('input[type="checkbox"]');
            if (box) label.dataset.checked = box.checked ? "true" : "false";
        }
    };
    syncSourceChips();
    document.querySelectorAll("#sourceChecks input, #sourceRedraw").forEach(input => {
        input.addEventListener("change", syncSourceChips);
    });
    // 3. Live prompt character counter & Ctrl/Cmd+Enter quick run shortcut.
    const promptLabel = document.querySelector('label[for="prompt"]');
    const promptEl = $("prompt");
    if (promptLabel && promptEl) {
        const counter = document.createElement("span");
        counter.className = "prompt-meta";
        promptLabel.appendChild(counter);
        const updateCounter = () => {
            const len = promptEl.value.trim().length;
            counter.textContent = len ? len + " 字" : "";
            refreshFoldBadges();
        };
        promptEl.addEventListener("input", updateCounter);
        $("clearPrompt")?.addEventListener("click", () => requestAnimationFrame(updateCounter));
        promptEl.addEventListener("keydown", e => {
            if(compositionShortcut(e))return;
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !$("run").disabled && !document.querySelector("dialog[open]")) {
                e.preventDefault();
                $("run").click();
            }
        });
        updateCounter();
    }
    // 4. Visual drop feedback on local references card.
    const refCard = $("referenceList")?.closest(".card");
    if (refCard) {
        let depth = 0;
        refCard.addEventListener("dragenter", e => {
            if (e.dataTransfer?.types?.includes("Files")) { depth++; refCard.classList.add("drag-over"); }
        });
        refCard.addEventListener("dragleave", () => {
            depth = Math.max(0, depth - 1);
            if (!depth) refCard.classList.remove("drag-over");
        });
        refCard.addEventListener("drop", () => { depth = 0; refCard.classList.remove("drag-over"); });
    }
    // 5. Keep folded card summary badges fresh.
    document.addEventListener("change", () => requestAnimationFrame(() => { syncSourceChips(); refreshFoldBadges(); }));
    refreshFoldBadges();
}
installAppleUX();
installPanelDesign();

// CEP is not guaranteed to display the browser's native title tooltip.
(function installSectionHelp(){
    const tip=document.createElement("div");
    tip.className="section-help-tip"; tip.setAttribute("role","tooltip"); tip.hidden=true;
    let active=null;
    function hide(){tip.hidden=true;active=null;}
    function show(button){
        const description=button.getAttribute("aria-label");
        if(!description)return;
        active=button;
        (button.closest("dialog[open]")||document.body).appendChild(tip);
        tip.textContent=description;
        tip.style.left="0px";tip.style.top="0px";tip.hidden=false;
        const r=button.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
        const x=Math.max(8,Math.min(r.left,innerWidth-w-8));
        const y=r.bottom+h+10<=innerHeight?r.bottom+7:Math.max(8,r.top-h-7);
        tip.style.left=x+"px";tip.style.top=y+"px";
    }
    for(const button of document.querySelectorAll(".section-help")){
        button.removeAttribute("title");
        button.addEventListener("mouseenter",()=>show(button));
        button.addEventListener("mouseleave",hide);
        button.addEventListener("focus",()=>{if(button.matches(":focus-visible"))show(button);});
        button.addEventListener("blur",hide);
        button.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();});
    }
    window.addEventListener("resize",hide);
    document.addEventListener("scroll",()=>{if(active)hide();},true);
})();







// CEP has a small native grip. Extend its hit area for dynamic fields too.
(function(){
    let drag=null;
    function grip(e){
        const field=e.target;
        if(field.tagName!=="TEXTAREA"||field.disabled)return false;
        const rect=field.getBoundingClientRect();
        return rect.bottom-e.clientY<=30 && rect.right-e.clientX<=30;
    }
    document.addEventListener("pointerdown",e=>{
        if(drag||e.button!==0||!grip(e))return;
        e.preventDefault();
        const field=e.target;
        drag={field,id:e.pointerId,y:e.clientY,height:field.offsetHeight};
        field.setPointerCapture(e.pointerId);
    },true);
    document.addEventListener("pointermove",e=>{
        if(drag&&drag.id===e.pointerId){
            drag.field.style.height=Math.max(48,drag.height+e.clientY-drag.y)+"px";
        }else if(e.target.tagName==="TEXTAREA"){
            e.target.toggleAttribute("data-grip",grip(e));
        }
    },true);
    for(const name of ["pointerup","pointercancel","lostpointercapture"])
        document.addEventListener(name,e=>{
            if(drag&&drag.id===e.pointerId){
                drag.field.removeAttribute("data-grip");
                drag=null;
            }
        },true);
})();

// Tactile click-pulse feedback across all interactive panel buttons.
(function(){
    const timers=new WeakMap();
    function pulse(btn,xPct,yPct){
        if(!btn||btn.disabled||btn.classList.contains("card-grip")||btn.closest(".light-stage"))return;
        btn.style.setProperty("--tap-x",xPct+"%");
        btn.style.setProperty("--tap-y",yPct+"%");
        btn.classList.remove("btn-tap");
        void btn.offsetWidth;
        btn.classList.add("btn-tap");
        const prev=timers.get(btn);
        if(prev)clearTimeout(prev);
        timers.set(btn,setTimeout(()=>{btn.classList.remove("btn-tap");timers.delete(btn);},380));
    }
    document.addEventListener("pointerdown",e=>{
        if(e.button!==0)return;
        const btn=e.target&&e.target.closest&&e.target.closest("button");
        if(!btn)return;
        const r=btn.getBoundingClientRect();
        const x=r.width>0?Math.max(0,Math.min(100,((e.clientX-r.left)/r.width)*100)):50;
        const y=r.height>0?Math.max(0,Math.min(100,((e.clientY-r.top)/r.height)*100)):50;
        pulse(btn,x.toFixed(1),y.toFixed(1));
    },true);
    document.addEventListener("keydown",e=>{
        if(e.key!=="Enter"&&e.key!==" ")return;
        const btn=document.activeElement;
        if(btn&&btn.tagName==="BUTTON")pulse(btn,50,50);
    },true);
})();