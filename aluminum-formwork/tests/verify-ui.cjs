'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');let JSDOM,VirtualConsole;try{({JSDOM,VirtualConsole}=require('jsdom'));}catch{({JSDOM,VirtualConsole}=require(path.resolve(__dirname,'../../qa-deps/node_modules/jsdom')));}
const html=fs.readFileSync(path.join(__dirname,'../dist/legacy.html'),'utf8');let count=0,records=[],downloads=[],errors=[];
function create(source,stored){const vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!e.message.includes('Could not parse CSS'))errors.push(e.message);});return new JSDOM(source,{url:'https://example.test/aluminum-formwork/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){w.TextEncoder=TextEncoder;w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};w.URL.createObjectURL=blob=>{downloads.push(blob);return'blob:test';};w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};w.print=()=>{};if(stored)w.localStorage.setItem('aluminum-formwork.v1',JSON.stringify(stored));}});}
let dom=create(html),w=dom.window,d=w.document,app=w.AlFormApp;const click=selector=>{const el=d.querySelector(selector);assert.ok(el,'missing '+selector);el.click();return el;},change=(key,value)=>{const el=d.querySelector('[name="'+key+'"]');assert.ok(el,'missing '+key);if(el.type==='checkbox')el.checked=value;else el.value=String(value);el.dispatchEvent(new w.Event('input',{bubbles:true}));};
const test=(name,fn)=>{fn();count++;records.push({name,status:'passed'});};
async function blobBytes(blob){return await new Promise((resolve,reject)=>{const r=new w.FileReader();r.onload=()=>resolve(Buffer.from(r.result));r.onerror=reject;r.readAsArrayBuffer(blob);});}
(async()=>{
test('完整HTML離線啟動與有效檢核結果',()=>{assert.ok(app);assert.equal(app.getResult().valid,true);assert.ok(d.querySelectorAll('[data-check]').length>=15);});
test('每個輸入參數都有定義、單位與來源',()=>{assert.ok(app.fields.length>=100);const keys=new Set(app.fields.map(f=>f.key));assert.equal(keys.size,app.fields.length);for(const [key]of Object.entries(w.AlForm.defaults))if(key!=='mode')assert.ok(keys.has(key),'no docs '+key);assert.ok(app.fields.every(f=>f.description&&f.source));});
test('壓力與彈性模數欄位以重力單位顯示',()=>{for(const key of ['customPressure','wind','crossPointPressure','walerPointPressure'])assert.equal(app.fields.find(f=>f.key===key).unit,'kgf/m²');for(const key of ['panelE','ribE','crossE','walerE','propE','braceE'])assert.equal(app.fields.find(f=>f.key===key).unit,'kgf/cm²');assert.equal(Number(d.querySelector('[name=propE]').value),2100000);assert.ok(!/(kPa|MPa)/.test(d.querySelector('#inputs').textContent));});
test('舊版儲存資料維持物理值且換算輸入顯示',()=>{const old={...w.AlForm.preset('wall'),windSource:'示範風壓 1.5 kPa，需以工址風力計算書替換'},copy=create(html,old),c=copy.window.AlFormApp,doc=copy.window.document;assert.equal(c.getState().panelE,70000);assert.equal(c.getResult().p,w.AlForm.calculate(old).p);assert.equal(c.getResult().max,w.AlForm.calculate(old).max);assert.equal(Number(doc.querySelector('[name=customPressure]').value),3825);assert.equal(Number(doc.querySelector('[name=propE]').value),2100000);assert.ok(!/(kPa|MPa)/.test(c.reportBody()));copy.window.close();});
test('kgf輸入正確連動側壓拉力風力與彈性模數',()=>{app.applyPreset('wall');change('customPressure',4000);change('wind',150);change('panelE',710000);assert.ok(Math.abs(app.getResult().p/w.AlForm.KF-4000)<1e-9);assert.ok(Math.abs(app.getResult().tie.demand/w.AlForm.KF-800)<1e-9);assert.ok(Math.abs(app.getResult().brace.H/w.AlForm.KF-918)<1e-9);assert.ok(Math.abs(app.getResult().members[0].E-710000*w.AlForm.ST)<1e-9);assert.ok(app.reportBody().includes('710,000.000000 kgf/cm²'));});
test('kgf基準壓力輸入正確縮放集中力',()=>{app.applyPreset('column');const m=app.getResult().members.find(m=>m.id==='waler').Mmax;change('walerPointPressure',3825);assert.ok(Math.abs(app.getResult().members.find(m=>m.id==='waler').Mmax-m)<1e-8);change('walerPointPressure',7650);assert.ok(Math.abs(app.getResult().members.find(m=>m.id==='waler').Mmax-m/2)<1e-8);});
test('五類計算過程說明及圖形皆無壓力SI單位',()=>{for(const key of ['wall','column','smallBeam','largeBeam','beamSide','largeBeamSide','largeBeamSide55','slab','slab20','hydro']){app.applyPreset(key);const t=app.reportBody()+app.chapterBody()+d.querySelector('#summary').textContent+d.querySelector('#drawing').textContent;assert.ok(!/(kPa|MPa)/.test(t),key);}app.applyPreset('wall');change('loadMode','aci');change('rate',3);assert.ok(app.reportBody().includes('117,879.194220'));assert.ok(!/(kPa|MPa)/.test(app.reportBody()));click('#viewTabs [data-view="manual"]');click('#viewTabs [data-view="reference"]');for(const id of ['manualView','referenceView'])assert.ok(!/(kPa|MPa)/.test(d.querySelector('#'+id).textContent),id);app.applyPreset('default');});
test('手機五種構件切換不留舊結果',()=>{for(const mode of ['column','beamSide','beamBottom','slab','wall']){click('[data-mode="'+mode+'"]');assert.equal(app.getState().mode,mode);assert.equal(app.getResult().lateral,['wall','column','beamSide'].includes(mode));}});
test('修改密度與SCC立即更新側壓力與圖',()=>{const old=app.getResult().p;change('density',2400);change('scc',true);assert.ok(app.getResult().p>old);assert.ok(d.querySelector('#drawing svg'));change('scc',false);});
test('空白數值隱藏舊結果並顯示錯誤',()=>{change('panelThickness','');assert.equal(app.getResult().valid,false);assert.equal(d.querySelector('#errorBox').hidden,false);assert.equal(d.querySelector('#dashboardView').hidden,true);change('panelThickness',4);assert.equal(app.getResult().valid,true);assert.equal(d.querySelector('#errorBox').hidden,true);});
test('輸入分類可切換且條件欄位符合構件',()=>{click('[data-input-tab="support"]');assert.ok(d.querySelector('[data-input-group="support"]').classList.contains('active'));click('[data-mode="slab"]');assert.equal(d.querySelector('[name="propX"]').closest('.field').hidden,false);assert.equal(d.querySelector('[name="beamWidth"]').closest('.field').hidden,true);});
test('所有範例可載入且顯示重算結果',()=>{click('#examplesBtn');assert.equal(d.querySelector('#examplesDialog').open,true);for(const name of ['wall','column','smallBeam','largeBeam','beamSide','largeBeamSide','largeBeamSide55','slab','slab20','hydro']){click('[data-preset="'+name+'"]');assert.equal(app.getResult().valid,true);assert.equal(d.querySelector('#examplesDialog').open,false);}});
test('釘選可關閉再開啟；放大值更新',()=>{click('#pinBtn');assert.equal(d.querySelector('#diagramCard').classList.contains('pinned'),false);click('#pinBtn');assert.equal(d.querySelector('#diagramCard').classList.contains('pinned'),true);const z=d.querySelector('#zoom');z.value=150;z.dispatchEvent(new w.Event('input'));assert.equal(d.querySelector('#drawing svg').style.width,'150%');click('#zoomReset');});
test('釘選工具列可直接切換構件圖',()=>{const el=d.querySelector('#diagramMember');el.value='rib';el.dispatchEvent(new w.Event('change',{bubbles:true}));assert.ok(d.querySelector('#diagramTitle').textContent.includes('縱肋'));el.value='';el.dispatchEvent(new w.Event('change',{bubbles:true}));assert.ok(d.querySelector('#diagramTitle').textContent.includes('模板配置'));});
test('構件卡顯示對應集中力、反力與彎矩圖',()=>{click('[data-member="cross"]');assert.ok(d.querySelector('#diagramTitle').textContent.includes('橫肋'));assert.ok(d.querySelector('#drawing').textContent.includes('|M|max'));click('#backSystem');assert.ok(d.querySelector('#diagramTitle').textContent.includes('模板配置'));});
test('只看未通過篩選與完整計算頁',()=>{click('#onlyFail');assert.equal(d.querySelectorAll('[data-check]').length,app.getResult().failures.length);click('#onlyFail');click('#viewTabs [data-view="report"]');assert.equal(d.querySelector('#reportView').hidden,false);assert.ok(d.querySelector('#reportView').textContent.includes('力平衡殘差'));assert.ok(d.querySelector('#reportView').textContent.includes('有效斷面'));});
test('參數ⓘ連到對應定義及資料來源',()=>{click('[data-info="ribI"]');assert.equal(d.querySelector('#manualView').hidden,false);assert.ok(d.querySelector('#paramTable').textContent.includes('慣性矩'));});
test('規範與原書差異頁可閱讀',()=>{click('#viewTabs [data-view="reference"]');assert.ok(d.querySelector('#referenceView').textContent.includes('Aluminum Design Manual 2020'));assert.ok(d.querySelector('#referenceView').textContent.includes('493'));});
test('規範頁內建獨立驗算快照並區分即時結果',()=>{click('#viewTabs [data-view="reference"]');const box=d.querySelector('#externalVerification');assert.ok(box);for(const t of ['38 組模型','3.2.0','並非目前輸入','側壓','離線'])assert.ok(box.textContent.includes(t),t);assert.equal(box.querySelectorAll('tbody tr').length,3);assert.ok(box.querySelector('a[href*="aluminum-formwork-external.yml"]'));});
test('手機工作區按鈕切換輸入／結果／圖形／說明',()=>{for(const target of ['result','diagram','help','input']){click('[data-mobile="'+target+'"]');assert.equal(d.body.dataset.mobile,target);}});
test('輸入文字安全轉義',()=>{change('project','<img src=x onerror="alert(1)">');assert.equal(d.querySelectorAll('#summary img').length,0);assert.ok(d.querySelector('#summary').textContent.includes('<img'));change('project','鋁模板驗算');});
test('每次有效修改保留JSON狀態',()=>{const saved=JSON.parse(w.localStorage.getItem('aluminum-formwork.v1'));assert.equal(saved.project,'鋁模板驗算');});
test('離線版沒有外部腳本、樣式、字型依賴',()=>{assert.equal(d.querySelectorAll('script[src],link[rel="stylesheet"],iframe').length,0);assert.equal(/@import|fonts\.googleapis/.test(html),false);});
test('柱牆梁板詳解包含四章及控制算例',()=>{click('#viewTabs [data-view="chapters"]');assert.equal(d.querySelector('#chaptersView').hidden,false);const t=d.querySelector('#chaptersView').textContent;for(const text of ['柱模板','牆模板','梁模板','樓板','5.280351','649','55cm'])assert.ok(t.includes(text),text);});
test('不等跨與固定端輸入可操作並更新反力',()=>{app.applyPreset('column');change('ribSpanList','550,400,350,300,300,300');assert.equal(app.getResult().members.find(m=>m.id==='rib').spans,6);assert.equal(d.querySelector('[name=ribSpans]').disabled,true);change('ribEnd','simple');assert.equal(app.getResult().members.find(m=>m.id==='rib').reactions[0].rotationFixed,false);change('ribEnd','fixed');});
test('實心矩形自算會顯示實際I及撓度NG',()=>{change('ribSection','rect');const r=app.getResult(),m=r.members.find(m=>m.id==='rib');assert.ok(Math.abs(m.I/1e4-1.157625)<1e-10);assert.equal(m.checks[2].pass,false);assert.equal(d.querySelector('[name=ribI]').closest('.field').hidden,true);assert.equal(d.querySelector('[name=ribB]').closest('.field').hidden,false);click('[data-member="rib"]');assert.ok(d.querySelector('#drawing').textContent.includes(' > '),'NG diagram comparison');click('#viewTabs [data-view="report"]');const ngLines=[...d.querySelectorAll('#reportView .report-line')].filter(el=>el.querySelector('.badge.fail'));assert.ok(ngLines.length>0);assert.ok(ngLines.every(el=>el.textContent.includes(' > ')),'NG report comparisons');});
test('指定集中力欄位、反力連動與獨立龍骨開關',()=>{app.applyPreset('column');assert.equal(d.querySelector('[name=walerPointLoads]').closest('.field').hidden,false);app.applyPreset('slab');assert.equal(app.getResult().members.length,2);assert.equal(d.querySelectorAll('[data-member]').length,2);app.applyPreset('wall');});
const chapterBytes=await blobBytes(app.reportDocx('chapters'));fs.mkdirSync(path.join(__dirname,'../../qa'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../../qa/chapters-test.docx'),chapterBytes);test('柱牆梁板詳解DOCX可匯出',()=>{assert.equal(chapterBytes.readUInt32LE(0),0x04034b50);assert.ok(chapterBytes.includes(Buffer.from('5.280351')));assert.ok(!/(kPa|MPa)/.test(chapterBytes.toString('utf8')));});
change('project','鋁模板驗算');change('panelE',710000);const word=app.reportDocx(),bytes=await blobBytes(word);fs.mkdirSync(path.join(__dirname,'../../qa'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../../qa/export-test.docx'),bytes);test('Word匯出為ZIP容器DOCX',()=>{assert.equal(bytes.readUInt32LE(0),0x04034b50);assert.ok(bytes.includes(Buffer.from('word/document.xml')));assert.ok(bytes.includes(Buffer.from('面板彈性模數：710000 kgf/cm²')));assert.ok(!/(kPa|MPa)/.test(bytes.toString('utf8')));});
click('[data-action="offline"]');const offline=await blobBytes(downloads.at(-1));fs.writeFileSync(path.join(__dirname,'../../qa/offline-test.html'),offline);const offlineDom=create(offline.toString());test('下載離線版包含目前參數且重新開啟可運算',()=>{assert.equal(offlineDom.window.AlFormApp.getState().project,'鋁模板驗算');assert.equal(offlineDom.window.AlFormApp.getResult().valid,true);assert.equal(Number(offlineDom.window.document.querySelector('[name=panelE]').value),710000);assert.equal(offlineDom.window.AlFormApp.getState().panelE,app.getState().panelE);assert.equal(offlineDom.window.document.querySelector('#manualView').hidden,true);assert.equal(offlineDom.window.document.querySelector('.export-menu').open,false);});offlineDom.window.close();
click('[data-action="csv"]');const csv=(await blobBytes(downloads.at(-1))).toString('utf8');test('Excel CSV含數值檢核與完整輸入',()=>{assert.ok(csv.startsWith('\ufeff'));assert.ok(csv.includes('D/C'));assert.ok(csv.includes('面板淨厚'));assert.ok(csv.includes('"面板彈性模數","710000","kgf/cm²"'));assert.ok(!/(kPa|MPa)/.test(csv));});
click('[data-action="print"]');test('列印計算書含配置圖及完整計算',()=>{assert.ok(d.querySelector('#printReport svg'));assert.ok(d.querySelector('#printReport').textContent.includes('混凝土側壓力'));});
test('新版單檔啟動與 60 組預設計算路徑',()=>{
 const current=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.ok(!/<(?:script|link)\b[^>]*\b(?:src|href)\s*=/i.test(current));
 const next=create(current);
 try {
  const nd=next.window.document,api=next.window.__ALU_CALC__;
  assert.ok(api,'current calculator failed to initialize');
  assert.match(nd.title,/鋁模板與支撐結構應力檢核/);
  assert.ok(Number(nd.querySelector('#globalMaxDC').textContent)>0);
  let cases=0;
  for(const preset of Object.values(api.PRESETS)) for(const unit of ['mks','si'])
   for(const solver of ['fem','simple']) for(const key of ['column','wall','sbeam','mgirder','slab']){
    const result=api.MemberEvaluators[key](structuredClone(preset),unit,solver);
    assert.deepEqual(Array.from(result.errors||[]),[]);
    assert.ok(result.checks.length>0&&result.calcBlocks.length>0);
    cases++;
   }
  assert.equal(cases,60);
  nd.querySelector('[data-tab="slab"]').click();
  assert.equal(api.APP.activeTab,'slab');
  nd.querySelector('#unitSeg [data-unit="si"]').click();
  assert.equal(api.APP.unitSys,'si');
  nd.querySelector('#solverSeg [data-solver="simple"]').click();
  assert.equal(api.APP.solverMode,'simple');
 } finally { next.window.close(); }
});
{
 const current=create(fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'));
 try {
  const cw=current.window, cd=cw.document;
  cd.querySelector('#btnOpenWordModal').click();
  assert.equal(cd.querySelector('#wordExportModal').style.display,'flex');
  cd.querySelector('#wmCancel').click();
  assert.equal(cd.querySelector('#wordExportModal').style.display,'none');
  // jsdom has no browser canvas. Exercise the real report builder and ZIP writer with a valid minimal PNG.
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a20QAAAAASUVORK5CYII=';
  cw.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},drawImage(){}});
  cw.HTMLCanvasElement.prototype.toDataURL=()=>png;
  let svgCount=0;
  cw.Image=class{set src(value){assert.match(decodeURIComponent(value),/^data:image\/svg\+xml;charset=utf-8,<svg/);svgCount++;queueMicrotask(()=>this.onload());}};
  const runtime=cw.__ALU_CALC__;
  const {bytes,imgCount}=await runtime.DocxReportExporter.generateBytes(runtime.PRESETS.danjin_fixed,'fem',{project:'QA A & B',includeAudit:true});
  const archive=Buffer.from(bytes);
  test('新版可編輯 Word 計算書與圖表封裝',()=>{
   assert.equal(archive.subarray(0,4).toString('hex'),'504b0304');
   assert(archive.includes(Buffer.from('word/document.xml')));
   assert(archive.includes(Buffer.from('QA A &amp; B')));
   assert(archive.includes(Buffer.from('<m:oMath>')));
   assert(imgCount>0);
   assert.equal(imgCount,svgCount);
  });
 } finally { current.window.close(); }
}
test('沒有執行期JavaScript例外',()=>assert.deepEqual(errors,[]));
const report={version:w.AlForm.VERSION,count,results:records,verificationLimit:'DOM and user events verified in jsdom; no actual browser geometry or mobile screenshot because managed preview could not start.'};fs.writeFileSync(path.join(__dirname,'ui-validation.json'),JSON.stringify(report,null,2));console.log(`${count} DOM and user-event checks passed; ${app.fields.length} documented fields.`);dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exit(1);});

