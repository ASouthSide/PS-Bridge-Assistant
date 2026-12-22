function(B,folder){
    var report=["Photoshop "+app.version],old=app.documents.length?app.activeDocument:null,dialogs=app.displayDialogs;
    var doc=null,fx=null;
    function px(n){return UnitValue(n,"px");}
    function ok(s){if(s.indexOf("OK|")!==0)throw Error(s);return s.substring(3);}
    function rect(d,x,y,w,h){d.selection.select([[px(x),px(y)],[px(x+w),px(y)],[px(x+w),px(y+h)],[px(x),px(y+h)]]);}
    function assert(condition,reason){if(!condition)throw Error(reason);}
    try{
        app.displayDialogs=DialogModes.NO;
        fx=app.documents.add(px(120),px(80),72,"PSB test effect",NewDocumentMode.RGB,DocumentFill.TRANSPARENT);
        rect(fx,12,8,20,20);
        var c=new SolidColor();c.rgb.red=245;c.rgb.green=150;c.rgb.blue=20;
        fx.selection.fill(c);fx.selection.deselect();
        var file=new File(folder+"/result.png");
        fx.saveAs(file,new PNGSaveOptions(),true);fx.close(SaveOptions.DONOTSAVECHANGES);fx=null;
        doc=app.documents.add(px(300),px(200),72,"PSB test color",NewDocumentMode.RGB,DocumentFill.WHITE);
        var session=ok(B.context()).split("|")[4],target=+ok(B.traceTarget()).split("|")[0];
        rect(doc,10,10,60,60);
        ok(B.studioSample(doc.id,target,folder,"target.png","trace"));
        var curve=[[0,0],[32,29],[64,56],[128,134],[192,199],[224,226],[255,255]];
        ok(B.applyTrace(doc.id,target,300,200,session,{kind:"channels",trace:true,channels:[curve,curve,curve]}));
        assert(doc.layers.length===3&&doc.layers[0].grouped&&doc.layers[0].kind===LayerKind.CURVES,"unclipped trace");
        assert(doc.selection.bounds[0].as("px")===10,"selection");
        report.push("PASS trace, clipped curves, background copy and selection");
        for(var i=0;i<2;i++){
            var n=doc.layers.length;doc.activeLayer=doc.layers[0];
            ok(B.placeArchive(file.fsName,120,80,folder,doc.id,300,200,"text","","PSB-test"+i,"test","mock",
                {session:session,match:true,align:true,mask:"white",smartObject:i===0,transparentFx:true}));
            var l=doc.activeLayer,b=l.bounds;
            assert(l.kind===(i===0?LayerKind.SMARTOBJECT:LayerKind.NORMAL)&&doc.layers.length===n+1,"effect split");
            assert(Math.abs(b[0].as("px")-30)<=4&&Math.abs(b[1].as("px")-20)<=4&&Math.abs(b[2].as("px")-80)<=4,"position "+b.join(","));
            report.push("PASS offset transparent plate and mask "+(i===0?"smart":"raster"));
        }
    }catch(e){report.push("FAIL "+e.message+" line "+e.line);}
    finally{
        if(fx)fx.close(SaveOptions.DONOTSAVECHANGES);
        if(doc)doc.close(SaveOptions.DONOTSAVECHANGES);
        if(old)app.activeDocument=old;
        app.displayDialogs=dialogs;
    }
    report.push("END TEST");return report.join("\n");
}