'use strict';
(()=>{
const M=FlexModel,R=FlexReport,D=FlexDiagram,E=FlexExport,F=R.F,esc=E.xml;
const $=id=>document.getElementById(id),clone=o=>JSON.parse(JSON.stringify(o));
const storageKey='rc-rebar-flexure.project.v1', builtins=M.labels.map((_,i)=>M.preset(i));
let p=M.preset(0),saved=[],past=[],future=[],tab='edit',mode='V',selection=null,checked=new Set(),pendingGen=null,drag=null;
let naming=null;let r,a,base,pre,sortKey='default',sortDir=1,chosen=new Set(['p0','p3']),restoreData=null,saveTimer,toastTimer,frame=0;
const textFields=['name','project','member','note','coverRef','etaRef','refE','refP','muRef','anchorRef','baselineRef'];
const optionSets={kind:[['beam','矩形梁'],['slab','單向板帶']],code:Object.entries(M.codeNames),unit:[['grav','kgf/cm²、tf·m'],['si','MPa、kN·m']],
 phiMode:[['auto','依最外拉筋應變'],['fixed','原表固定 0.90（試算）']],betaMode:[['auto','依 f′c'],['manual','自訂（試算）']],
 etaKind:[['','待指定'],['現場拉拔試驗','現場拉拔試驗'],['產品技術資料','產品技術資料'],['錨定設計計算','錨定設計計算'],['工程判斷','工程判斷']],
 modeE:[['nominal','標稱'],['measured','實測評估']],modeP:[['nominal','標稱'],['measured','實測評估']],
 pullBasis:[['design','設計抗力／全應力拉力上限'],['service','容許抗力／服務拉力']],
 psiT:[[1,'1.0'],[1.3,'1.3']],psiE:[[1,'1.0'],[1.2,'1.2'],[1.5,'1.5']],lambda:[[1,'1.0 常重'],[.75,'0.75 輕質']]};
const sKeys=['fc','fyE','fyP','es'],mKeys=['mu','baseline'];
const numKeys=['bw','h','top','bottom','side','tie','agg','eta','nE','nP','beta','hef','productLd','pull','serviceT','ktr',...sKeys,...mKeys];
const emptyKeys=['mu','baseline','hef','productLd','pull','serviceT','nE','nP'];
function multiplier(k){return sKeys.includes(k)?R.sx(p):mKeys.includes(k)?R.mx(p):1;}
function cleanNum(v){return Number.isFinite(v)?String(Number(v.toFixed(8))):'';}
function notice(msg){$('toast').textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').textContent='',3300);}
function field(k,label,full=false,placeholder=''){
  const id='p-'+k;let ctl;
  if(optionSets[k])ctl=`<select id="${id}" data-field="${k}">${optionSets[k].map(([v,n])=>`<option value="${esc(v)}" ${String(p[k])===String(v)?'selected':''}>${esc(n)}</option>`).join('')}</select>`;
  else if(k==='etaBoth')ctl=`<select id="${id}" data-field="etaBoth"><option value="0">僅受拉植筋</option><option value="1" ${p.etaBoth?'selected':''}>受拉、受壓植筋</option></select>`;
  else if(textFields.includes(k))ctl=`<input type="text" id="${id}" maxlength="500" data-field="${k}" value="${esc(p[k])}" placeholder="${esc(placeholder)}">`;
  else ctl=`<input type="number" step="any" id="${id}" data-field="${k}" value="${p[k]==null?'':cleanNum(p[k]*multiplier(k))}" placeholder="${placeholder||'待填'}">`;
  return `<label class="field ${full?'full':''}" for="${id}"><span>${esc(label)}</span>${ctl}</label>`;
}
function group(id,title,body,opens){return `<details id="group-${id}" ${opens.includes(id)?'open':''}><summary>${title}</summary><div class="groupbody"><div class="fields">${body}</div></div></details>`;}
function optionsSize(selected){return Object.keys(M.sizes).map(k=>`<option value="${k}" ${Number(k)===selected?'selected':''}>#${k} · D${Math.round(M.sizes[k][0]*10)}</option>`).join('');}
function renderFields(){
  const previous=[...$('fields').querySelectorAll('details')],opens=previous.length?previous.filter(t=>t.open).map(t=>t.id.slice(6)):['geometry','demand'];
  const su=R.stressUnit(p),mu=R.unit(p),g=(...args)=>group(...args,opens),hint=t=>`<p class="wide smallnote">${t}</p>`;
  const source=t=>field('mode'+t,'fy 性質')+field('n'+t,'試驗組數')+field('ref'+t,'試驗報告與強度採值理由',true,'含組數、統計或特徵值依據');
  $('fields').innerHTML=g('geometry','斷面與材料',field('kind','構件類型')+field('unit','顯示單位')+field('bw',p.kind==='slab'?'板帶寬 bw（cm）':'梁寬 bw（cm）')+field('h','全深 h（cm）')+field('fc','f′c（'+su+'）')+field('es','Es（'+su+'）')+field('fyE','既有筋 fy（'+su+'）')+field('fyP','植筋 fy（'+su+'）')+(p.kind==='slab'?hint('輸入整條板帶的鋼筋與 Mu。1 m 板帶可直接採每公尺彎矩。'):''))
    +g('demand','需求彎矩與依據',field('mu','需求彎矩 |Mu|（'+mu+'）',true,'待填設計需求')+field('muRef','來源／載重組合',true,'計算書頁次或分析組合')+field('baseline','自訂原設計 φMn,0（'+mu+'）',true,'預設依同斷面原設計')+field('baselineRef','原設計基準說明',true))
    +g('cover','保護層與箍筋',field('top','上層淨保護層（cm）')+field('bottom','下層淨保護層（cm）')+field('side','側向淨保護層（cm）')+field('tie','箍筋直徑（cm）')+field('agg','最大骨材粒徑（cm）')+field('coverRef','圖說／量測依據',true)+`<label class="field full">保護層建議面<select id="coverFace"><option value="bottom">下方</option><option value="top">上方</option><option value="side">側面</option></select></label><label class="field full">暴露條件<select id="coverEnv"><option value="earth">直接澆置並永久接觸土壤</option><option value="weather">曝露風雨或接觸土壤</option><option value="inside">室內一般環境</option></select></label><button class="wide" id="suggestCover">套用該面建議值</button>`+hint('變更淨保護層、箍筋或斷面尺寸會按原相對位置調整鋼筋座標。'))
    +g('reduction','植筋折減與強度來源',field('eta','植筋折減 η')+field('etaBoth','折減適用範圍')+field('etaKind','折減依據類型',true)+field('etaRef','折減依據與採值說明',true,'試驗編號與最小值、產品頁次或理由')+hint('既有筋強度來源')+source('E')+hint('植筋強度來源')+source('P'))
    +g('anchor','植筋錨定與拉拔',field('hef','實際植深 hef（cm）')+field('productLd','認可產品所需植深（cm）')+field('pullBasis','拉拔比較基準',true)+field('pull','單支抗力（tf）')+field('serviceT','單支服務拉力（tf）')+field('anchorRef','產品認可與抗力文件',true)+field('psiT','位置因數 ψt')+field('psiE','塗層因數 ψe')+field('lambda','混凝土 λ')+field('ktr','圍束 Ktr（cm）')+hint('直筋伸展依 112 年版第 25.4.2.4 節。輸入與該鋼筋同基準之認可產品資料。'))
    +g('code','規範與求解設定',field('code','規範版本',true)+field('phiMode','φ 模式',true)+field('betaMode','β₁ 模式')+field('beta','自訂 β₁'))
    +g('generate','批次配筋產生器',generatorFields())
    +g('project','工程與方案資料',field('project','工程名稱',true)+field('member','構件編號',true)+field('name','目前方案名稱',true)+field('note','方案備註',true));
}
function generatorFields(){
  const v=face=>p.bars.filter(b=>face==='top'?b.y<p.h/2:b.y>=p.h/2);
  const layer=face=>{const list=v(face);return `<p class="wide"><b>${face==='top'?'上層':'下層'}</b></p><label class="field">既有筋支數<input id="g-${face}-E" type="number" min="0" value="${list.filter(b=>b.type==='E').length}"></label><label class="field">植筋支數<input id="g-${face}-P" type="number" min="0" value="${list.filter(b=>b.type==='P').length}"></label><label class="field">鋼筋號數<select id="g-${face}-size">${optionsSize(list[0]?.size||10)}</select></label><label class="field">排數<input id="g-${face}-rows" type="number" min="1" max="8" value="1"></label>`;};
  return layer('top')+layer('bottom')+'<button class="wide" id="genPreview">預覽均佈配置</button>';
}
function makePresetList(){
  const elem=$('preset');elem.innerHTML=M.labels.map((n,i)=>`<option value="p${i}">${n} · ${['10 支原筋','5＋5 標稱','5＋5 實測','5＋8 標稱','5＋6 實測'][i]}</option>`).join('')+'<option value="slab">單向板帶示例</option>'+saved.map((q,i)=>`<option value="s${i}">${esc(q.name)}</option>`).join('')+'<option value="current">目前編輯方案</option>';
  const sig=JSON.stringify(p),k=builtins.findIndex(t=>JSON.stringify(t)===sig),s=saved.findIndex(t=>JSON.stringify(t)===sig);
  elem.value=k>=0?'p'+k:s>=0?'s'+s:JSON.stringify(M.slab())===sig?'slab':'current';$('direction').value=p.sign;
}
function state(){return {active:clone(p),cases:clone(saved)};}
function scheduleSave(){
  clearTimeout(saveTimer);if(restoreData)return;
  saveTimer=setTimeout(()=>{try{localStorage.setItem(storageKey,JSON.stringify({version:M.VERSION,...state()}));}catch{}},1000);
}
function remember(previous){past.push(previous);if(past.length>50)past.shift();future=[];}
function change(fn,options={}){const old=state();fn();if(JSON.stringify(old)===JSON.stringify(state()))return;remember(old);if(options.clear){selection=null;checked.clear();}if(options.fields!==false)renderFields();render();scheduleSave();}
function travel(redo){const from=redo?future:past,to=redo?past:future;if(!from.length)return;to.push(state());const s=from.pop();p=s.active;saved=s.cases;selection=null;checked.clear();renderFields();render();scheduleSave();}
function moment(v){return Number.isFinite(v)?F(v*R.mx(p)):'—';}
function kpiValues(){
  const valid=!r.error,u=R.unit(p),ratio=valid&&p.mu?r.design/p.mu:null;
  function tile(title,val,detail=''){return `<div class="kpi"><label>${title}</label><strong>${val}</strong><small>${detail}</small></div>`;}
  $('kpis').innerHTML=tile('植筋後設計強度 φMn',valid?moment(r.design):'—',u)+tile('需求彎矩 |Mu|',moment(p.mu),p.mu?u:'待填載重組合')+tile('餘裕比 φMn / Mu',F(ratio,3),ratio==null?'待補需求彎矩':`<div class="ratioTrack"><i style="width:${Math.min(100,ratio/1.5*100)}%;background:${ratio<1?'#a8443d':ratio<1.05?'#cf963c':'#298675'}"></i></div>`)
    +tile('中立軸 X',valid?F(r.X,3):'—','cm')+tile('最外層淨拉應變 εt',valid?F(r.et,4):'—',valid?r.duct.zone+' · φ '+F(r.phi,2):'—')+`<div class="kpi"><label>本向檢核</label><span class="status ${a.level}">${esc(a.label)}</span></div>`;
}
function drawPanel(){
  const validGeom=[p.bw,p.h].every(v=>Number.isFinite(v)&&v>0);
  $('canvas').innerHTML=validGeom?D.draw(p,r,a.geo,{selected:selection}):'<p class="pad">請先補齊斷面尺寸。</p>';
  $('canvas').style.cursor=mode==='V'?'default':'crosshair';
  const cur=p.bars.find(b=>b.id===selection),force=r.forces?.find(b=>b.id===selection);
  $('drawInfo').textContent=`${p.kind==='slab'?'單向板帶':'矩形梁'}　${F(p.bw,1)} × ${F(p.h,1)} cm　·　${p.bars.length} 支鋼筋`;
  $('modeHint').textContent=!p.bars.length?'按 E 或 P 新增鋼筋，再點選斷面位置。':mode==='V'?'選取／拖曳 · Shift 鎖軸 · Alt 點擊刪除':(mode==='E'?'新增既有筋':'新增植筋')+' · 點斷面放置 · Esc 回到選取';
  $('selection').innerHTML=cur?`<b>${cur.type==='P'?'植筋':'既有筋'} #${cur.size} · ID ${cur.id}</b><span>x ${F(cur.x,1)} / y ${F(cur.y,1)} cm　ε ${F(force?.strain,5)}　fs ${F(force?.fs,0)} kgf/cm²　${force?(force.yielded?'已降伏':'彈性'):''}</span><button id="removeBar">刪除選取</button>`:'';
}
function charts(){
  const items=[['原設計基準',base.value,'#81969a'],['僅既有筋',pre.design,'#385e70'],['植筋後',r.design,'#b8693b']];
  $('compareUnit').textContent=R.unit(p);const max=Math.max(...items.map(v=>v[1]||0),1);
  $('barsChart').innerHTML=items.map(([name,v,col])=>`<div class="chartrow"><span>${name}</span><div class="track"><i style="width:${(v||0)/max*100}%;background:${col}"></i></div><b>${moment(v)}</b></div>`).join('')
    +`<p class="smallnote">植筋後／原設計　<b>${base.value&&r.design?F(100*r.design/base.value,1)+'%':'—'}</b>　 ·　植筋增量　<b>${moment(r.design!=null&&pre.design!=null?r.design-pre.design:null)} ${R.unit(p)}</b></p><p class="smallnote">${esc(base.name)}。僅既有筋採目前斷面，移除全部植筋後重算。</p>`;
  $('checkList').innerHTML=`<span class="status ${a.level}">${esc(a.label)}</span><ul class="checknotes">${(a.notes.length?a.notes:['本向彎矩及已輸入之檢核項目均滿足。']).map(x=>'<li>'+esc(x)+'</li>').join('')}</ul>`;
  if(r.error){$('summary').textContent=r.error;$('solver').textContent='—';$('sensitivity').textContent='待有效斷面。';return;}
  const kv=(k,v)=>`<div class="metric"><span class="muted">${k}</span><b>${v}</b></div>`;
  const an=a.anchor;
  const values=[['標稱彎矩 Mn',moment(r.mn)+' '+R.unit(p)],['餘裕量 φMn − Mu',moment(p.mu?r.design-p.mu:null)+' '+R.unit(p)],['有效拉筋 As,eff',F(r.ast,3)+' cm²'],['有效深度 d / d′',F(r.d)+' / '+F(r.dp)+' cm'],['應力塊 a = β₁X',F(r.a,3)+' cm'],['Cc / Cs / T',F(r.cc)+' / '+F(r.Cs)+' / '+F(r.T)+' tf'],['軸力平衡殘差',Math.abs(r.net).toExponential(2)+' tf'],['應變下限 / 實際值',F(r.duct.minimum,5)+' / '+F(r.et,5)],['單層閉合解 X / φMn',r.closed?F(r.closed.x,5)+' cm / '+moment(r.closed.design):'多層或降伏條件不適用']];
  if(p.kind==='slab')values.push(['每米板帶設計強度',moment(r.design*100/p.bw)+' '+R.unit(p)+'/m']);
  if(an.needed)values.push(['直筋 ld / 產品所需',F(an.ld)+' / '+F(p.productLd)+' cm'],['hef / 所需深度',F(an.required&&p.hef?p.hef/an.required:null,3)],['單支需求／抗力',F(an.comparedDemand)+' / '+F(p.pull)+' tf']);
  $('solver').textContent=r.closed?'閉合解 × 應變相容':'逐支應變相容';
  $('summary').innerHTML='<div class="summarygrid">'+values.map(t=>kv(...t)).join('')+'</div>'+`<p class="smallnote noteLine">${esc(M.codeNames[p.code])}。${r.closed?'兩法彎矩差 '+r.closed.diff.toExponential(2)+' tf·m。':''}${r.approximate?'採最小殘差近似解。':''}${r.multiple?'存在多個平衡解，取較小彎矩，請複核。':''}${r.legacy?' 舊式 ρ ≤ ρmax 參考：'+F(r.rho,5)+' / '+F(r.legacy.rhomax,5)+'。':''}</p>`;
  sensitivity();
}
function sensitivity(){
  if(!p.bars.some(b=>b.type==='P')){$('sensitivity').textContent='目前斷面沒有植筋。';return;}
  const lo=Math.min(.5,p.eta),etaValues=Array.from({length:11},(_,i)=>lo+(1-lo)*i/10);
  const data=etaValues.map(x=>M.solve({...p,eta:x}).design);
  if(data.some(v=>!Number.isFinite(v))){$('sensitivity').textContent='此範圍含無效斷面。';return;}
  const low=Math.min(...data,...(p.mu?[p.mu]:[]))*.96,high=Math.max(...data,...(p.mu?[p.mu]:[]))*1.04;
  const x=v=>39+179*(v-lo)/(1-lo),y=v=>107-76*(v-low)/(high-low||1);
  const num=v=>F(v*R.mx(p),0);
  $('sensitivity').innerHTML=`<svg viewBox="0 0 246 135" role="img" aria-label="植筋折減係數與設計彎矩強度"><path d="M39 18V107H220" fill="none" stroke="#a8babc"/><text x="0" y="28" font-size="11">${num(high)}</text><text x="0" y="107" font-size="11">${num(low)}</text>${p.mu?`<path d="M39 ${y(p.mu)}H220" stroke="#aa5438" stroke-dasharray="4 3"/><text x="40" y="${y(p.mu)-3}" font-size="10">Mu</text>`:''}<polyline fill="none" stroke="#147a73" stroke-width="2.5" points="${data.map((v,i)=>x(etaValues[i])+','+y(v)).join(' ')}"/><circle cx="${x(p.eta)}" cy="${y(r.design)}" r="4.5" fill="#bd6b3c"/><text x="37" y="126" font-size="11">${F(lo,2)}</text><text x="128" y="126" font-size="12">η</text><text x="203" y="126" font-size="11">1.00</text></svg><p class="smallnote">η = ${F(p.eta,3)}　φMn = ${moment(r.design)} ${R.unit(p)}</p>`;
}
function barTable(){
  const forces=new Map(r.forces?.map(b=>[b.id,b])||[]);
  $('barTable').innerHTML='<table><thead><tr>'+['選取','ID','類型','號數','x (cm)','y (cm)','個別 fy ('+R.stressUnit(p)+')','εi','fs ('+R.stressUnit(p)+')','狀態'].map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+p.bars.map(b=>{
    const f=forces.get(b.id),issues=a.geo.get(b.id)||[];
    const num=(k,v,label,ph='')=>`<input data-prop="${k}" aria-label="${b.id} ${label}" type="number" step="any" value="${cleanNum(v)}" placeholder="${ph}">`;
    return `<tr data-id="${b.id}" class="${issues.length?'warnrow ':''}${b.id===selection?'selectedrow':''}"><td><input type="checkbox" aria-label="勾選鋼筋 ${b.id}" data-check ${checked.has(b.id)?'checked':''}></td><td><button data-select>${b.id}</button></td><td><select data-prop="type" aria-label="${b.id} 類型"><option value="E">既有</option><option value="P" ${b.type==='P'?'selected':''}>植筋</option></select></td><td><select data-prop="size" aria-label="${b.id} 號數">${optionsSize(b.size)}</select></td><td>${num('x',b.x,'x')}</td><td>${num('y',b.y,'y')}</td><td>${num('fy',b.fy==null?null:b.fy*R.sx(p),'個別 fy',cleanNum(p['fy'+b.type]*R.sx(p)))}</td><td>${F(f?.strain,5)}</td><td>${F(f?f.fs*R.sx(p):null,1)}</td><td>${issues.length?esc(issues.join('、')):f?(f.fs<0?'受拉':'受壓')+(f.yielded?'降伏':'彈性'):'—'}</td></tr>`;
  }).join('')+'</tbody></table>';
}
function caseList(){return [...builtins.map((q,i)=>({id:'p'+i,q,fixed:true})),...saved.map((q,i)=>({id:'s'+i,q,fixed:false}))];}
function compare(){
 const records=caseList().map(x=>({...x,v:M.solve(x.q),b:R.baseline(x.q)}));
 const ratio=z=>z.b.value>0?z.v.design/z.b.value:null;
 if(sortKey!=='default')records.sort((a,b)=>sortDir*(sortKey==='name'?a.q.name.localeCompare(b.q.name,'zh-Hant'):(sortKey==='rate'?ratio(a)-ratio(b):a.v[sortKey]-b.v[sortKey])));
 const cols=[['name','方案'],['ast','As,eff (cm²)'],['T','T (tf)'],['X','X (cm)'],['cc','Cc (tf)'],['Cs','Cs (tf)'],['mn','Mn'],['design','φMn'],['rate','相對原設計']];
 $('caseTable').innerHTML='<table class="compTable"><thead><tr>'+cols.map(([k,label])=>`<th><button data-sort="${k}">${label} ${sortKey===k?(sortDir>0?'↑':'↓'):'↕'}</button></th>`).join('')+'<th>ΔφMn ('+R.unit(p)+')</th><th>管理</th></tr></thead><tbody>'+records.map(({id,q,v,b,fixed})=>`<tr><td><label><input type="checkbox" data-thumb="${id}" ${chosen.has(id)?'checked':''}> ${esc(q.name)}</label><small class="muted"> ${fixed?'內建':'自訂'}</small></td><td>${F(v.ast)}</td><td>${F(v.T)}</td><td>${F(v.X,3)}</td><td>${F(v.cc)}</td><td>${F(v.Cs)}</td><td>${moment(v.mn)}</td><td><b>${moment(v.design)}</b></td><td>${b.value&&v.design?F(100*v.design/b.value,1)+'%':'—'}</td><td class="${v.design>=b.value?'deltaUp':'deltaDown'}">${moment(b.value&&v.design?v.design-b.value:null)}</td><td><button data-open="${id}">載入</button> <button data-copy="${id}">複製</button> ${fixed?'':'<button data-name="'+id+'">名稱／備註</button>'}</td></tr>`).join('')+'</tbody></table>';
 const quantities=[['ast','As,eff'],['T','T'],['X','X'],['cc','Cc'],['Cs','Cs'],['mn','Mn'],['design','φMn']];
 $('deltaTable').innerHTML='<table><thead><tr><th>方案</th>'+quantities.map(v=>'<th>'+v[1]+' Δ / Δ%</th>').join('')+'</tr></thead><tbody>'+records.map(({q,v,b})=>'<tr><th>'+esc(q.name)+'</th>'+quantities.map(([k])=>{const ref=k==='design'?b.value:b.result?.[k],factor=['mn','design'].includes(k)?R.mx(p):1;if(!Number.isFinite(ref)||!Number.isFinite(v[k]))return '<td>—</td>';const d=v[k]-ref;return '<td class="'+(d<0?'deltaDown':'deltaUp')+'">'+F(d*factor,2)+' / '+(ref?F(100*d/ref,1)+'%':'—')+'</td>';}).join('')+'</tr>').join('')+'</tbody></table>';
 $('thumbs').innerHTML=records.filter(z=>chosen.has(z.id)).map(z=>`<div class="thumb"><h3>${esc(z.q.name)} · ${moment(z.v.design)} ${R.unit(p)}</h3>${D.draw(z.q,z.v)}</div>`).join('');
}
function reportBlocks(){return R.blocks(p,r,a,[p,...caseList().filter(v=>JSON.stringify(v.q)!==JSON.stringify(p)).map(v=>v.q)],$('detailed').checked);}
function report(){const dis=!!r.error;for(const id of ['pdfBtn','wordBtn','docBtn','htmlBtn','svgBtn','pngBtn'])$(id).disabled=dis;
 $('report').innerHTML=dis?'<h2>請先修正輸入</h2><p>'+esc(r.error)+'</p>':R.html(reportBlocks(),D.draw(p,r,a.geo));}
function render(light=false){
  r=M.solve(p);a=M.assessment(p,r);kpiValues();drawPanel();
  if(light)return;
  base=R.baseline(p);pre=R.before(p);charts();barTable();makePresetList();
  if(tab==='compare')compare();if(tab==='report')report();
  $('undo').disabled=!past.length;$('redo').disabled=!future.length;
  $('undo').title='復原 '+past.length+' 步（Ctrl+Z）';$('redo').title='重做 '+future.length+' 步（Ctrl+Y）';
  $('undo').setAttribute('aria-label',$('undo').title);$('redo').setAttribute('aria-label',$('redo').title);
  for(const btn of document.querySelectorAll('[data-mode]'))btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode));
}
function setTab(t){
  tab=t;for(const k of ['edit','compare','report'])$('tab-'+k).hidden=k!==t;
  for(const btn of document.querySelectorAll('[data-tab]')){if(btn.dataset.tab===t)btn.setAttribute('aria-current','page');else btn.removeAttribute('aria-current');}
  if(t==='compare')compare();if(t==='report')report();
}
function setMode(next){mode=next;drawPanel();for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===next));}
function nextId(){return Math.max(0,...p.bars.map(b=>b.id))+1;}
function remap(old,key){
 if(![p.bw,p.h,old.bw,old.h].every(v=>Number.isFinite(v)&&v>0))return;
 const norm=(v,oldLo,oldHi,lo,hi)=>oldHi>oldLo?lo+(v-oldLo)*(hi-lo)/(oldHi-oldLo):v;
 for(const b of p.bars){
   const rad=M.sizes[b.size][0]/2;
   if(['bw','side','tie'].includes(key)){const oldEdge=old.side+old.tie+rad,edge=p.side+p.tie+rad;b.x=norm(b.x,oldEdge,old.bw-oldEdge,edge,p.bw-edge);}
   if(['h','top','bottom','tie'].includes(key))b.y=norm(b.y,old.top+old.tie+rad,old.h-old.bottom-old.tie-rad,p.top+p.tie+rad,p.h-p.bottom-p.tie-rad);
 }
}
function applyField(k,value){
 change(()=>{const old={...p};p[k]=value;if(['bw','h','top','bottom','side','tie'].includes(k)&&Number.isFinite(value))remap(old,k);},{fields:['unit','kind'].includes(k)});
}
$('fields').addEventListener('change',e=>{
 const el=e.target,k=el.dataset.field;if(!k)return;
 let value=el.value;
 if(k==='etaBoth')value=value==='1';
 else if(numKeys.includes(k)){value=value===''?null:Number(value)/multiplier(k);}
 else if(['psiT','psiE','lambda'].includes(k))value=Number(value);
 applyField(k,value);
});
function selectCase(obj){
 change(()=>{p=clone(obj);},{clear:true});setTab('edit');
}
$('preset').onchange=e=>{const key=e.target.value;if(key==='current')return;selectCase(key==='slab'?M.slab():caseList().find(z=>z.id===key).q);};
$('direction').onchange=e=>{const next=e.target.value;change(()=>{
 p.demands={...(p.demands||{}),[p.sign]:{mu:p.mu,muRef:p.muRef,baseline:p.baseline,baselineRef:p.baselineRef,serviceT:p.serviceT}};
 p.sign=next;Object.assign(p,{mu:null,muRef:'',baseline:null,baselineRef:'',serviceT:null},p.demands[next]);
 });};
function coverSuggestion(){
 const face=$('coverFace').value,env=$('coverEnv').value,maxSize=Math.max(3,...p.bars.map(b=>b.size));
 const v=env==='earth'?7.5:env==='weather'?(maxSize>=6?5:4):p.kind==='slab'?(maxSize>=14?4:2):4;
 change(()=>{const old={...p};p[face]=v;remap(old,face);p.coverRef='第 20.5.1.3.1 表一般場鑄構材建議值，'+({top:'上方',bottom:'下方',side:'側面'}[face])+v+' cm（其餘面仍須核實）';});notice('已套用 '+v+' cm；請以圖說核實所有面。');
}
$('fields').addEventListener('click',e=>{
 if(e.target.id==='suggestCover')coverSuggestion();
 if(e.target.id!=='genPreview')return;
 let bars=[];
 for(const face of ['top','bottom']){
  const get=k=>Number($('g-'+face+'-'+k).value),n=get('E'),added=get('P'),rows=get('rows'),size=get('size');
  if(![n,added,rows].every(Number.isInteger)||n<0||added<0||n+added>160||rows<1||rows>8){notice('支數須為非負整數，排數限 1–8。');return;}
  bars.push(...M.generate(p,face,n,added,size,rows));
 }
 if(bars.length>160){notice('截面支數上限為 160。');return;}
 pendingGen=bars.map((b,i)=>({...b,id:i+1}));const candidate={...p,bars:pendingGen},result=M.solve(candidate);
 $('previewGen').innerHTML=D.draw(candidate,result);$('genDialog').showModal();
});
$('cancelGen').onclick=()=>$('genDialog').close();$('applyGen').onclick=()=>{if(!pendingGen)return;change(()=>{p.bars=pendingGen;},{clear:true});pendingGen=null;$('genDialog').close();};
function addBar(x,y){
 if(p.bars.length>=160){notice('每斷面上限為 160 支。');return;}
 change(()=>{const bar={id:nextId(),type:mode==='P'?'P':'E',size:Number($('barSize').value),x,y,fy:null};p.bars.push(bar);selection=bar.id;});
}
function removeSelected(){if(selection==null)return;change(()=>{p.bars=p.bars.filter(b=>b.id!==selection);checked.delete(selection);selection=null;});}
function point(event){
 const svg=$('canvas').querySelector('svg'),ctm=svg?.getScreenCTM();if(!ctm)return null;
 const pos=new DOMPoint(event.clientX,event.clientY).matrixTransform(ctm.inverse()),g=D.layout(p);
 return {x:(pos.x-g.x)/g.scale,y:(pos.y-g.y)/g.scale,sx:pos.x,sy:pos.y};
}
function inside(b){return b&&b.x>=0&&b.x<=p.bw&&b.y>0&&b.y<p.h;}
function snapped(x,y,b,ev){
 const grid=Number($('grid').value),db=M.sizes[b.size][0],min=p.side+p.tie+db/2,top=p.top+p.tie+db/2,bottom=p.h-p.bottom-p.tie-db/2;
 if(!grid||ev.altKey)return {x,y};
 const nearest=(v,list)=>{const best=list.reduce((a,k)=>Math.abs(k-v)<Math.abs(a-v)?k:a,Infinity);return Math.abs(best-v)<=Math.max(grid,.75)?best:Math.round(v/grid)*grid;};
 const others=p.bars.filter(z=>z.id!==b.id),xs=[min,p.bw-min,p.bw/2],ys=[top,bottom];
 for(const z of others){ys.push(z.y);if(Math.abs(z.y-y)<1){const db2=M.sizes[z.size][0],gap=(db+db2)/2+Math.max(2.5,db,db2,4*p.agg/3);xs.push(z.x-gap,z.x+gap);}}
 return {x:nearest(x,xs),y:nearest(y,ys)};
}
function hoverPoint(pos){
 const svg=$('canvas').firstElementChild;if(!svg||!pos)return;
 svg.querySelector('.hoverline')?.remove();if(!inside(pos))return;
 const g=D.layout(p),xx=g.x+pos.x*g.scale,yy=g.y+pos.y*g.scale;
 const h=document.createElementNS('http://www.w3.org/2000/svg','g');h.setAttribute('class','hoverline');h.setAttribute('pointer-events','none');
 h.innerHTML=`<path d="M${g.x} ${yy}H${g.x+g.w} M${xx} ${g.y}V${g.y+g.h}" fill="none" stroke="#499a90" stroke-width=".7" stroke-dasharray="4 3"/>${mode!=='V'?`<circle cx="${xx}" cy="${yy}" r="${Math.max(3,M.sizes[$('barSize').value][0]*g.scale/2)}" fill="${mode==='P'?'#c16e3e':'#224d63'}" opacity=".45"/>`:''}<text x="20" y="365" fill="#234b49" font-size="12">x ${F(pos.x,1)} · y ${F(pos.y,1)} cm</text>`;
 svg.append(h);
}
$('canvas').addEventListener('pointerdown',ev=>{
 if(ev.button!==0)return;const hit=ev.target.closest('[data-bar]'),pos=point(ev);if(!inside(pos))return;
 $('canvas').focus({preventScroll:true});
 if(hit&&(ev.altKey||mode==='V')){
  ev.preventDefault();selection=Number(hit.dataset.bar);if(ev.altKey){removeSelected();return;}
  const b=p.bars.find(z=>z.id===selection);drag={pointer:ev.pointerId,id:b.id,pos,origin:{x:b.x,y:b.y},old:state(),moved:false};
  $('canvas').setPointerCapture(ev.pointerId);drawPanel();barTable();return;
 }
 if(mode!=='V'){const snap=snapped(pos.x,pos.y,{id:0,size:Number($('barSize').value)},ev);if(inside(snap))addBar(snap.x,snap.y);}
 else {selection=null;drawPanel();barTable();}
});
$('canvas').addEventListener('pointermove',ev=>{
 const pos=point(ev);if(!pos)return;
 if(!drag){if(mode!=='V')hoverPoint(pos);return;}
 if(ev.pointerId!==drag.pointer)return;
 const b=p.bars.find(z=>z.id===drag.id);if(!b)return;
 let dx=pos.x-drag.pos.x,dy=pos.y-drag.pos.y;
 if(!drag.moved&&Math.hypot(dx,dy)*D.layout(p).scale<2)return;
 drag.moved=true;
 if(ev.shiftKey){if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0;}
 const loc=snapped(drag.origin.x+dx,drag.origin.y+dy,b,ev);if(ev.shiftKey){if(!dx)loc.x=drag.origin.x;if(!dy)loc.y=drag.origin.y;}
 Object.assign(b,loc);
 if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(!drag)return;render(true);hoverPoint(b);});
});
function finishDrag(ev,cancel=false){
 if(!drag||drag.pointer!==ev.pointerId)return;
 const d=drag;drag=null;if(frame){cancelAnimationFrame(frame);frame=0;}
 const b=p.bars.find(z=>z.id===d.id);
 if(cancel||!inside(b)){Object.assign(b,d.origin);if(!cancel&&d.moved)notice('鋼筋已回到拖曳前位置。');}
 else if(d.moved&&(b.x!==d.origin.x||b.y!==d.origin.y)){remember(d.old);scheduleSave();}
 if($('canvas').hasPointerCapture(ev.pointerId))$('canvas').releasePointerCapture(ev.pointerId);
 render();
}
$('canvas').onpointerup=e=>finishDrag(e);$('canvas').onpointercancel=e=>finishDrag(e,true);
$('canvas').onpointerleave=()=>{if(!drag)$('canvas').querySelector('.hoverline')?.remove();};
$('selection').onclick=e=>{if(e.target.id==='removeBar')removeSelected();};
$('barTable').onclick=e=>{const row=e.target.closest('[data-id]');if(!row)return;if(e.target.hasAttribute('data-select')){selection=Number(row.dataset.id);drawPanel();barTable();$('canvas').focus({preventScroll:true});}};
$('barTable').onchange=e=>{const el=e.target,id=Number(el.closest('[data-id]').dataset.id);
 if(el.hasAttribute('data-check')){if(el.checked)checked.add(id);else checked.delete(id);return;}
 const k=el.dataset.prop;if(!k)return;let value=el.value;if(k!=='type')value=value===''?null:Number(value)/(k==='fy'?R.sx(p):1);
 change(()=>{const b=p.bars.find(z=>z.id===id);b[k]=value;selection=id;});
};
$('multiApply').onclick=()=>{if(!checked.size){notice('請先勾選鋼筋。');return;}change(()=>{for(const b of p.bars.filter(z=>checked.has(z.id))){if($('multiSize').value)b.size=Number($('multiSize').value);if($('multiType').value)b.type=$('multiType').value;}});};
function snapshot(copy=p){if(saved.length>=60){notice('比較清單已達 60 案，請先匯出專案。');return;}
 change(()=>{const q=clone(copy);q.name=(q.name||'方案')+' · 複本 '+(saved.length+1);saved.push(q);p=clone(q);},{clear:true});notice('已加入比較表，可在工程與方案資料編輯名稱及備註。');
}
$('applyName').onclick=()=>{const name=$('caseName').value.trim(),note=$('caseNote').value.trim();if(!name){notice('請輸入方案名稱。');return;}change(()=>{const wasCurrent=JSON.stringify(p)===JSON.stringify(saved[naming]);Object.assign(saved[naming],{name,note});if(wasCurrent)p=clone(saved[naming]);});$('nameDialog').close();};$('cancelName').onclick=()=>$('nameDialog').close();
$('capture').onclick=()=>snapshot();$('caseTable').onclick=e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.sort){sortDir=sortKey===b.dataset.sort?-sortDir:1;sortKey=b.dataset.sort;compare();return;}
 if(b.dataset.name){naming=Number(b.dataset.name.slice(1));$('caseName').value=saved[naming].name;$('caseNote').value=saved[naming].note;$('nameDialog').showModal();return;}
 const id=b.dataset.open||b.dataset.copy,q=caseList().find(z=>z.id===id)?.q;if(q){if(b.dataset.copy)snapshot(q);else selectCase(q);}
};
$('caseTable').onchange=e=>{const id=e.target.dataset.thumb;if(!id)return;if(e.target.checked&&chosen.size>=3){e.target.checked=false;notice('可並排比較三個斷面。');return;}if(e.target.checked)chosen.add(id);else chosen.delete(id);compare();};
$('expand').onclick=()=>{const expanded=document.querySelector('.workgrid').classList.toggle('expanded');$('expand').textContent=expanded?'還原圖面':'放大圖面';$('expand').setAttribute('aria-pressed',expanded);};
$('undo').onclick=()=>travel(false);$('redo').onclick=()=>travel(true);
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>setMode(b.dataset.mode);
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>setTab(b.dataset.tab);
$('toReport').onclick=()=>setTab('report');$('detailed').onchange=report;
function cleaned(obj){
 if(!obj||typeof obj!=='object'||!Array.isArray(obj.bars)||obj.bars.length>160)throw Error('鋼筋清單格式不符。');
 const out={...M.defaults};for(const k of Object.keys(M.defaults))if(Object.hasOwn(obj,k))out[k]=obj[k];
 for(const k of textFields){if(typeof out[k]!=='string'||out[k].length>500)throw Error('專案文字欄位格式不符。');}
 for(const [k,opts] of Object.entries(optionSets))if(!opts.some(([v])=>v===out[k]))throw Error('不支援的選項 '+k);
 if(!['pos','neg'].includes(out.sign)||typeof out.etaBoth!=='boolean')throw Error('方向或折減模式格式不符。');
 for(const k of numKeys){if(!(emptyKeys.includes(k)&&out[k]===null)&&!Number.isFinite(out[k]))throw Error('輸入數值缺漏或格式不正確。');}
 const seen=new Set();out.bars=obj.bars.map(b=>{if(!b||!Number.isSafeInteger(b.id)||b.id<1||seen.has(b.id)||!Object.hasOwn(M.sizes,b.size))throw Error('鋼筋代號或號數無效。');seen.add(b.id);return {id:b.id,type:b.type,size:Number(b.size),x:b.x,y:b.y,fy:b.fy??null};});
 if(obj.demands){out.demands={};for(const k of ['pos','neg']){const d=obj.demands[k];if(!d)continue;if(![d.mu,d.baseline].every(v=>v===null||(Number.isFinite(v)&&v>0))||![d.muRef,d.baselineRef].every(v=>typeof v==='string'&&v.length<=500))throw Error('雙向需求欄位格式不符。');out.demands[k]={mu:d.mu,muRef:d.muRef,baseline:d.baseline,baselineRef:d.baselineRef,serviceT:Number.isFinite(d.serviceT)&&d.serviceT>0?d.serviceT:null};}}
 const problem=M.validate(out);if(problem)throw Error(problem);return out;
}
function readProject(data){if(data.version!==M.VERSION||!Array.isArray(data.cases)||data.cases.length>60)throw Error('不支援的專案版本或清單格式。');return {active:cleaned(data.active),cases:data.cases.map(cleaned)};}
const filename=()=>('植筋彎矩_'+(p.member||'斷面')+'_'+(p.name||'方案')).replace(/[\\/:*?"<>|]/g,'_').slice(0,95);
function exportProject(){E.download(JSON.stringify({version:M.VERSION,exportedAt:new Date().toISOString(),...state()},null,2),filename()+'.json','application/json');}
$('keyHelp').onclick=()=>$('keyDialog').showModal();$('closeKeys').onclick=()=>$('keyDialog').close();
try{$('firstHint').hidden=!!localStorage.getItem('rc-flexure.hint.v1');}catch{$('firstHint').hidden=false;}
$('hideHint').onclick=()=>{$('firstHint').hidden=true;try{localStorage.setItem('rc-flexure.hint.v1','1');}catch{}};
$('save').onclick=exportProject;$('load').onclick=()=>$('jsonFile').click();
$('jsonFile').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>5e6)throw Error('請選用 5 MB 以內的專案檔。');const obj=readProject(JSON.parse(await file.text()));
 const all=[...saved,p,...obj.cases,obj.active],unique=[...new Map(all.map(q=>[JSON.stringify(q),q])).values()];
 if(unique.length>60)throw Error('合併後超過 60 案，請先精簡比較清單。');
 change(()=>{saved=unique.map(clone);p=obj.active;},{clear:true});notice('已載入專案，原工作已保留於比較表。');
 }catch(err){notice('載入失敗 · '+err.message);}finally{e.target.value='';}};
$('restore').onclick=()=>{if(!restoreData)return;let obj;try{obj=readProject(restoreData);}catch(err){notice(err.message);return;}restoreData=null;change(()=>{p=obj.active;saved=obj.cases;},{clear:true});$('restoreNote').hidden=true;};
$('skipRestore').onclick=()=>{restoreData=null;$('restoreNote').hidden=true;scheduleSave();};
function standHTML(body){return '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>植筋彎矩計算書</title><style>@page{size:A4;margin:15mm}body{max-width:880px;margin:auto;padding:14px;color:#1c3537;font:12pt/1.5 "Times New Roman","標楷體",serif}h2{font-size:15pt;color:#174d4e;break-after:avoid}table{width:100%;border-collapse:collapse;font-size:10pt;margin:8px 0}td,th{border:1px solid #b7cecc;padding:4px}th{background:#e8f2f0}figure,svg{max-width:100%;height:auto}tr,figure,p{break-inside:avoid}thead{display:table-header-group}</style>'+body+'</html>';}
async function compatibility(){
 const svg=D.draw(p,r,a.geo),blocks=reportBlocks(),name=filename();let body=R.html(blocks,svg);
 try{const png=await E.raster(svg);const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(png);});
 body=body.replace('<figure>'+svg+'</figure>','<p><img alt="配筋、應變與內力圖" width="620" src="'+data+'"></p>');}catch{body+='<p>點陣圖轉換受限，保留向量圖及數值表。</p>';}
 E.download(standHTML(body),name+'.doc','application/msword');
}
$('docBtn').onclick=compatibility;$('htmlBtn').onclick=()=>E.download(standHTML(R.html(reportBlocks(),D.draw(p,r,a.geo))),filename()+'.html','text/html;charset=utf-8');
$('pdfBtn').onclick=()=>{setTab('report');window.print();};window.addEventListener('beforeprint',()=>{if(!r.error)report();});
$('svgBtn').onclick=()=>E.download(D.draw(p,r,a.geo),filename()+'.svg','image/svg+xml;charset=utf-8');
$('pngBtn').onclick=async()=>{try{const b=await E.raster(D.draw(p,r,a.geo));E.download(b,filename()+'.png');}catch{E.download(D.draw(p,r,a.geo),filename()+'.svg','image/svg+xml');notice('PNG 轉換失敗，已改存向量 SVG。');}};
$('wordBtn').onclick=async()=>{const btn=$('wordBtn');btn.disabled=true;try{const blob=await E.docx(reportBlocks(),D.draw(p,r,a.geo),[p.project,p.member,M.codeNames[p.code]].filter(Boolean).join(' ／ '));E.download(blob,filename()+'.docx');notice('已產生 Word 計算書。');}catch{await compatibility();notice('已改用 Word 相容格式 .doc。');}finally{btn.disabled=false;}};
document.addEventListener('keydown',e=>{
 const hot=e.ctrlKey||e.metaKey,key=e.key.toLowerCase(),editing=e.target.closest('input,select,textarea,[contenteditable=true]');
 if(document.querySelector('dialog[open]'))return;
 if(hot&&key==='s'){e.preventDefault();exportProject();return;}
 if(hot&&key==='o'){e.preventDefault();$('jsonFile').click();return;}
 if(editing)return;
 if(hot&&['z','y'].includes(key)){e.preventDefault();travel(key==='y'||e.shiftKey);return;}
 if(hot&&tab==='edit'&&key==='a'){e.preventDefault();checked=new Set(p.bars.map(b=>b.id));barTable();notice('已勾選全部鋼筋。');return;}
 if(hot&&tab==='edit'&&key==='d'&&selection!=null){e.preventDefault();if(p.bars.length>=160)return;change(()=>{const b=p.bars.find(z=>z.id===selection);const gap=M.sizes[b.size][0]+Math.max(2.5,M.sizes[b.size][0],4*p.agg/3);const x=b.x+gap<p.bw?b.x+gap:Math.max(.01,b.x-gap);const copy={...b,id:nextId(),x};p.bars.push(copy);selection=copy.id;});return;}
 if(key==='?'&&!hot){e.preventDefault();$('keyDialog').showModal();return;}
 if(hot||e.altKey)return;
 if(/^[1-5]$/.test(key)){selectCase(builtins[Number(key)-1]);return;}
 if(tab!=='edit')return;
 if(['v','e','p','escape'].includes(key)){setMode(key==='escape'?'V':key.toUpperCase());return;}
 if(e.target.closest('button,a')&&!e.target.closest('#canvas'))return;
 if(['delete','backspace'].includes(key)&&selection!=null){e.preventDefault();removeSelected();return;}
 if(key==='enter'&&e.target===$('canvas')&&mode!=='V'){e.preventDefault();addBar(p.bw/2,p.h/2);return;}
 if(key.startsWith('arrow')&&selection!=null){e.preventDefault();const b=p.bars.find(z=>z.id===selection),delta=e.shiftKey?1:.1;
 const moved={x:b.x+({arrowleft:-delta,arrowright:delta}[key]||0),y:b.y+({arrowup:-delta,arrowdown:delta}[key]||0)};if(inside(moved))change(()=>Object.assign(b,moved));}
});
$('barSize').innerHTML=optionsSize(10);$('multiSize').innerHTML='<option value="">保留號數</option>'+optionsSize(-1);
const toggle=document.createElement('button');toggle.className='input-toggle';toggle.style.display='none';toggle.textContent='顯示／收合設計輸入';toggle.onclick=()=>document.querySelector('.workgrid').classList.toggle('show-inputs');$('tab-edit').prepend(toggle);
if(location.protocol==='file:'){$('hub').href='https://jerry597640-droid.github.io/engineering-calculator-hub/';$('offlineLink').hidden=true;}
try{const raw=localStorage.getItem(storageKey);if(raw){const candidate=JSON.parse(raw);readProject(candidate);restoreData=candidate;$('restoreNote').hidden=false;}}catch{}
renderFields();render();
})();


