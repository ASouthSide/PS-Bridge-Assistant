function(B,folder){
    var report=["Photoshop "+app.version],old=app.documents.length?app.activeDocument:null,oldMode=app.displayDialogs,doc=null,opened=null;
    var px=function(n){return UnitValue(n,"px");};
    function ok(s){if(s.indexOf("OK|")!==0)throw Error(s);return s.substring(3);}
    function test(name,fn){
        try{var result=fn();report.push("PASS "+name+" "+(result||""));}
        catch(e){report.push("FAIL "+name+" "+e.message+" "+e.line);}
        if(doc)app.activeDocument=doc;
    }
    function rect(x,y,w,h){doc.selection.select([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);}
    function fill(r,g,b){
        var c=new SolidColor();c.rgb.red=r;c.rgb.green=g;c.rgb.blue=b;doc.selection.fill(c);doc.selection.deselect();
    }
    function match(mode,apply){
        var token=mode+"test";
        doc.activeLayer=target;
        var a=ok(B.previewMatch(doc.id,target.id,base.id,mode,token,{}));
        try{
            if(mode==="color")ok(B.updateMatch(token,{lightness:110,colorRange:95,fade:15}));
            ok(B.finishMatch(token,apply));
        }catch(e){B.finishMatch(token,false);throw e;}
        return a;
    }
    try{
        app.displayDialogs=DialogModes.NO;
        test("bounds",function(){return ok(B.studioVerify(folder));});
        doc=app.documents.add(px(300),px(200),72,"PS Bridge isolated test",NewDocumentMode.RGB,DocumentFill.WHITE);
        var base=doc.activeLayer;
        rect(0,0,300,200);fill(175,118,90);
        rect(20,25,90,40);fill(43,120,205);
        rect(145,35,80,125);fill(205,170,150);
        var target=base.duplicate();doc.activeLayer=target;target.name="Synthetic";
        target.translate(px(5),px(3));
        test("menu",function(){return ok(B.matchOptions());});
        test("color cancel",function(){var n=doc.layers.length;match("color",false);if(doc.layers.length!==n)throw Error("layer leak");});
        test("color copy",function(){var n=doc.layers.length;match("color",true);if(doc.layers.length!==n+1)throw Error("missing copy");});
        test("center",function(){return match("align",false);});
        test("content",function(){return match("content",false);});
        test("subject preview cancel and confirm",function(){
            doc.activeLayer=target;
            var n=doc.layers.length,originalLeft=target.bounds[0].as("px"),opacity=target.opacity;
            var plan={dx:-5/300,dy:-3/200,scale:1,angle:0};
            for(var i=0;i<2;i++){
                var token="subject-test"+i;
                ok(B.previewMatch(doc.id,target.id,base.id,"subject",token,plan));
                var p=app.activeDocument.activeLayer;
                var accurate=Math.abs(p.bounds[0].as("px"))<=1&&Math.abs(p.bounds[1].as("px"))<=1&&Math.abs(p.opacity-50)<1;
                ok(B.finishMatch(token,i===1));
                if(!accurate||doc.layers.length!==n+i||target.bounds[0].as("px")!==originalLeft)throw Error("subject preview geometry or original changed");
            }
            if(Math.abs(doc.activeLayer.opacity-opacity)>1)throw Error("preview opacity leaked");
            doc.activeLayer.remove();doc.activeLayer=target;
        });
        test("RGB correction",function(){
            var n=doc.layers.length;
            var curve=[[0,0],[80,86],[165,176],[255,255]];
            var msg=ok(B.studioCurves(doc.id,target.id,base.id,{kind:"channels",channels:[curve,curve,curve]},false));
            if(doc.layers.length!==n+1||msg.indexOf("RGB")<0)throw Error("missing RGB group");
            return msg;
        });
        test("zones",function(){
            doc.activeLayer=target;
            var names=["face","hair","background"],i;
            for(i=0;i<3;i++){rect(i*60+5,10,40,50);ok(B.studioZone(doc.id,"save",[names[i]],false));}
            var zones=ok(B.studioZone(doc.id,"list",[],false)).split("|");if(zones.length!==3)throw Error("missing zones");
            for(i=0;i<zones.length;i++)zones[i]=decodeURIComponent(zones[i]);
            ok(B.studioZone(doc.id,"combine",zones,false));ok(B.studioZone(doc.id,"从当前选区减去",[zones[0]],false));
            if(doc.selection.bounds[0].as("px")<60)throw Error("did not subtract "+zones.join(";")+" "+doc.selection.bounds[0].as("px")+"-"+doc.selection.bounds[2].as("px"));
            ok(B.studioZone(doc.id,"删除",zones,false));
        });
        test("capture",function(){
            doc.activeLayer=target;rect(3,5,90,70);
            ok(B.capturePlacementOriginal(folder,doc.id));ok(B.capture(folder,doc.id,"layer","",null));
            var bounds=ok(B.capture(folder,doc.id,"edit","",{pad:10,shrink:2,feather:3}));
            if(bounds!=="0,0,103,85")throw Error("wrong crop: "+bounds);
            ok(B.studioSample(doc.id,target.id,folder,"lock.png","lock"));
            ok(B.studioSample(doc.id,target.id,folder,"target.png",""));
            var resultFile=new File(folder+"/result.png"),backup=new File(folder+"/target.png");
            var probe=app.open(backup);var dim=probe.width.as("px");probe.close(SaveOptions.DONOTSAVECHANGES);
            if(dim!==300)throw Error("wrong target width "+dim);
            var original=resultFile.copy(folder+"/original.png");
            if(!original||!backup.copy(resultFile.fsName))throw Error("copy grid");
            try{ok(B.studioGrid(doc.id,target.id,folder));}finally{(new File(folder+"/original.png")).copy(resultFile.fsName);}
        });
        test("subject auto placement and cropped bounds",function(){
            var tmp=app.documents.add(px(120),px(80),72,"PS Bridge synthetic shape",NewDocumentMode.RGB,DocumentFill.WHITE);
            try{
                var synthetic=new File(folder+"/subject-test.png");
                tmp.saveAs(synthetic,new PNGSaveOptions(),true);
            }finally{tmp.close(SaveOptions.DONOTSAVECHANGES);app.activeDocument=doc;}
            var n=doc.layers.length;
            var opt={align:true,subject:{dx:0.05,dy:-0.05,scale:1.1,angle:0},mask:"white"};
            var res=ok(B.placeArchive(synthetic.fsName,120,80,folder,doc.id,300,200,"layer","40,30,220,150","subject-test","demo","local",opt));
            var out=doc.activeLayer,b=out.bounds,expected=[40,18,238,150];
            try{
                for(var i=0;i<4;i++)if(Math.abs(b[i].as("px")-expected[i])>1.5)throw Error("unexpected placement "+b+" "+res);
                if(!res.split("|")[8])throw Error("missing subject report");
                ok(B.studioSample(doc.id,out.id,folder,"mask.png","mask"));
            }finally{if(doc.layers.length>n)out.remove();doc.activeLayer=target;}
        });
        var ids=[];
        function insert(name,plan,skin){
            var args=[folder,doc.id,300,200,"text","",120,80,"ps bridge-1700000000000-"+name,"demo","local",
                {match:true,mask:"white",editable:true,skin:skin,tone:plan}];
            var res=ok(B.placeRetained.apply(null,args)),fields=res.split("|");
            if(!Number(fields[1])||fields[3]||!fields[4])throw Error(res);
            ids.push(Number(fields[1]));return fields[4];
        }
        test("single editable base",function(){
            var mark=doc.activeHistoryState;
            try{
                for(var smart=0;smart<2;smart++){
                    var before=doc.layers.length;
                    var r=ok(B.placeRetained(folder,doc.id,300,200,"text","",120,80,"check-type-"+smart,"test","mock",
                        {match:true,smartObject:!!smart,editable:true,mask:"white",tone:{kind:"curves",points:[[0,0],[128,137],[255,255]],balance:[2,1,0]}}));
                    var image=doc.activeLayer;
                    if(image.id!==Number(r.split("|")[1])||image.kind!==(smart?LayerKind.SMARTOBJECT:LayerKind.NORMAL))throw Error("incorrect active type "+r);
                    if(doc.layers.length!==before+3)throw Error("unexpected correction stack "+r);
                    var stack=doc.layers,idx=0;
                    while(idx<stack.length&&stack[idx].id!==image.id)idx++;
                    if(idx<2||image.grouped||!stack[idx-2].grouped||!stack[idx-1].grouped||stack[idx-2].kind===LayerKind.NORMAL||stack[idx-1].kind===LayerKind.NORMAL)throw Error("detached correction "+idx+" "+r);
                    if(smart&&stack[idx+1].id!==priorTop)throw Error("previous adjustment moved");
                    var priorTop=stack[idx-2].id;
                    if(!smart){
                        doc.selection.selectAll();doc.selection.clear();doc.selection.deselect();
                        if(image.bounds[2].as("px")!==0)throw Error("erase failed");
                    }
                }
            }finally{doc.activeHistoryState=mark;}
        });
        test("curves",function(){return insert("a",{kind:"curves",points:[[0,0],[128,142],[255,255]],balance:[3,2,1]},false);});
        test("levels",function(){return insert("b",{kind:"levels",gamma:1.1},false);});
        test("skin",function(){return insert("c",{kind:"balance",balance:[3,-2,1]},true);});
        test("mask",function(){
            var id=doc.activeLayer.id;
            ok(B.studioSample(doc.id,id,folder,"mask.png","mask"));
            ok(B.studioSample(doc.id,id,folder,"target.png","unmasked"));
            ok(B.studioMatte(doc.id,id,folder,1));
        });
        test("group",function(){if(ids.length<2)throw Error("missing layers");return ok(B.studioGroup(doc.id,ids,"test group"));});
        test("split",function(){
            var parts=[];
            for(var j=1;j<=2;j++){var name="element-"+j+".png";(new File(folder+"/result.png")).copy(folder+"/"+name);parts.push({file:name,name:"element "+j,x:j*45,y:10,w:40,h:25});}
            var output=ok(B.placeElements(folder,doc.id,300,200,parts,"sample","test","demo",{tone:{kind:"balanced"},mask:"white",remember:true}));
            var group=doc.activeLayer;if(group.layers.length!==2)throw Error("split failed");
            var l=group.layers[0],other=group.layers[1],start=other.bounds[0].as("px");
            doc.activeLayer=l;l.translate(px(5),px(0));if(other.bounds[0].as("px")!==start)throw Error("linked");
            return "independent";
        });
        test("R03 stale session",function(){
            var before=doc.layers.length;
            var result=B.placeArchive(folder+"/result.png",120,80,folder,doc.id,300,200,"text","","stale","demo","local",{session:"stale-test"});
            if(result.indexOf("ERR|")!==0||doc.layers.length!==before)throw Error("stale session not blocked");
        });
        test("R04 recover group",function(){
            var session=ok(B.context()).split("|")[4];
            if(ok(B.studioReceipt(doc.id,ids[0],session))!=="1")throw Error("receipt missing");
            var g=+ok(B.studioGroup(doc.id,ids,"test group",session));
            if(!g||+ok(B.studioGroup(doc.id,ids,"test group",session,g))!==g)throw Error("duplicated group");
        });
        test("R08 soft mask",function(){
            if(!(new File(folder+"/selection.png")).copy(folder+"/element-1-mask.png"))throw Error("mask copy");
            var res=ok(B.placeElements(folder,doc.id,300,200,[{file:"element-1.png",name:"soft",x:50,y:55,w:100,h:85,softMask:true}],"soft-test","test","local",{tone:{kind:"balanced"},mask:"auto"}));
            ok(B.studioSample(doc.id,doc.activeLayer.id,folder,"mask.png","mask"));
            return "editable";
        });
        test("R15 versions",function(){
            function round(id,series){
                return ok(B.placeRetained(folder,doc.id,300,200,"text","",120,80,id,"demo","local",{series:series,tone:{kind:"balanced"}})).split("|");
            }
            var a=round("rt-1",""),b=round("rt-2","rt-1"),c=round("rt-3","rt-1");
            if(!Number(b[6])||b[6]!==c[6]||b[7]===c[7])throw Error("incorrect series "+b+" "+c);
            if(ok(B.studioReceipt(doc.id,+a[1],$.global.PSGPTSession))!=="1")throw Error("first lost");
        });
        test("archive",function(){
            var result=ok(B.placeArchive(folder+"/result.png",120,80,folder,doc.id,300,200,"text","","file","preset","local",{mask:"black",match:true,tone:{kind:"balanced"}}));
            if(!Number(result.split("|")[1]))throw Error("no receipt");
            return "black mask";
        });
        test("R06 exact input",function(){
            var scratch=app.documents.add(px(6000),px(4000),72,"PS Bridge synthetic",NewDocumentMode.RGB,DocumentFill.WHITE),probe=null;
            try{
                ok(B.studioInput(folder,scratch.id));
                probe=app.open(new File(folder+"/reference.png"));
                if(probe.width.as("px")!==6000||probe.height.as("px")!==4000)throw Error("downsampled");
            }finally{if(probe)probe.close(SaveOptions.DONOTSAVECHANGES);scratch.close(SaveOptions.DONOTSAVECHANGES);}
            return "6000 x 4000";
        });
        test("batch",function(){
            var id=Number(ok(B.studioFile("open",folder+"/target.png",0)));opened=app.activeDocument;
            ok(B.studioTone(id));ok(B.studioFile("save",folder+"/test.psd",id));
            if(!(new File(folder+"/test.psd")).exists)throw Error("missing file");
            ok(B.studioFile("close","",id));opened=null;
        });
    }finally{
        if(opened)opened.close(SaveOptions.DONOTSAVECHANGES);
        if(doc)doc.close(SaveOptions.DONOTSAVECHANGES);
        if(old)app.activeDocument=old;
        app.displayDialogs=oldMode;
    }
    report.push("END TEST");
    return report.join("\n");
}
