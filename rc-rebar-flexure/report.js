const FlexReport=(()=>{
  const F=(v,d=2)=>Number.isFinite(v)?v.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
  const mx=p=>p.unit==='si'?9.80665:1, sx=p=>p.unit==='si'?.0980665:1;
  const unit=p=>p.unit==='si'?'kN·m':'tf·m',stressUnit=p=>p.unit==='si'?'MPa':'kgf/cm²';
  function baseline(p){
    if(p.baseline>0)return {value:p.baseline,name:p.baselineRef||'自訂原設計基準'};
    if(p.kind!=='beam'||p.bw!==100||p.h!==200)return {value:null,name:'自訂斷面須指定原設計基準'};
    const ref={...p,fyE:4200,fyP:4200,bars:[]};
    ref.bars=[...FlexModel.generate(ref,'top',10,0,10),...FlexModel.generate(ref,'bottom',10,0,10)].map((b,i)=>({...b,id:i+1}));
    const result=FlexModel.solve(ref);
    return {value:result.design??null,result,name:'同斷面原設計，上下各 10-#10，fy 4200'};
  }
  function before(p){
    const bars=p.bars.filter(b=>b.type==='E');return bars.length?FlexModel.solve({...p,bars}):{design:0,mn:0};
  }
  const scope='適用非預力矩形梁或單向板帶的單軸純彎（軸力為零）。剪力、扭矩、新舊界面剪力、裂縫與撓度、腐蝕、施工可行性、基礎承載及沉陷均需另核。植筋產品資格、混凝土錐破、劈裂、邊距與群組破壞另依專案資料檢核。';
  function blocks(p,r,a,items,detail=true){
    const out=[],h=text=>out.push({kind:'h',text}),para=text=>out.push({kind:'p',text}),table=rows=>out.push({kind:'table',rows});
    const m=v=>Number.isFinite(v)?F(v*mx(p)):'—',f=v=>F(v*sx(p)),u=unit(p),su=stressUnit(p),rawUnit='tf·m';
    const b=baseline(p),pre=before(p),today=new Date().toLocaleDateString('sv-SE');
    const sig=[['製表','校核','審核'],['________________','________________','________________']];
    out.push({kind:'title',text:'雙筋梁版植筋前後彎矩計算書'});
    para([p.project||'工程名稱待填',p.member||'構件待填',p.name,p.sign==='pos'?'正彎矩（下緣受拉）':'負彎矩（上緣受拉）'].join('　／　'));
    para(FlexModel.codeNames[p.code]+'　｜　'+today+'　｜　程式版本 '+FlexModel.VERSION);
    para(scope);table(sig);
    h('斷面強度與需求');
    table([['比較項目',u,'說明'],['原設計基準',m(b.value),b.name],['植筋前',m(pre.design),'相同斷面，僅計目前配置的既有筋'],['植筋後',m(r.design),'包含既有筋及植筋'],['前後差額',m(pre.design==null?null:r.design-pre.design),'植筋後減植筋前'],['相對原設計',b.value?F(r.design/b.value*100,1)+'%':'待指定','植筋後／原設計'],['需求 Mu',m(p.mu),p.muRef||'待補載重組合與來源'],['餘裕比 / 餘裕量',p.mu?F(r.design/p.mu,3)+' / '+m(r.design-p.mu):'—','φMn / Mu、φMn − Mu']]);
    h('採用材料、幾何與假設');
    table([['項目','採用值／來源'],['構件、寬 × 深',`${p.kind==='slab'?'單向板帶':'矩形梁'}　${F(p.bw,1)} × ${F(p.h,1)} cm；Mu 對應同一寬度`],
      ['混凝土與鋼筋彈性模數',`f′c = ${f(p.fc)} ${su}；Es = ${f(p.es)} ${su}；εcu = 0.003`],['β₁ / φ 模式',`${F(r.beta,3)}（${p.betaMode==='auto'?'依 fc′':'自訂'}） / ${p.phiMode==='auto'?'依應變':'固定 0.90 對照'}`],
      ['上／下／側淨保護層、箍筋',`${p.top} / ${p.bottom} / ${p.side} cm；箍筋徑 ${p.tie} cm；${p.coverRef||'來源待核實'}`],
      ['鋼筋強度',`既有 ${f(p.fyE)}、植筋 ${f(p.fyP)} ${su}；逐支覆寫列於明細`],
      ...['E','P'].map(t=>[(t==='E'?'既有筋':'植筋')+' fy 來源',p['mode'+t]==='measured'?'現況評估用實測值；報告／取值 '+(p['ref'+t]||'待核實')+'；組數 '+(p['n'+t]??'待核實'):'標稱值']),
      ['植筋折減 η',`${F(p.eta,3)}，${p.etaBoth?'拉壓皆折減':'僅受拉折減'}；${p.etaKind||'依據類型待核實'}，${p.etaRef||'說明待核實'}`],['備註',p.note||'—']]);
    h('斷面、應變與內力圖');out.push({kind:'figure'});para('圖中縱座標由斷面頂部向下量。計算深度 z 自本向受壓緣起算。藍色實心為既有筋，橘色雙環為植筋。');
    h('應變、平衡及彎矩');
    para(`a = β₁X = ${F(r.beta,3)} × ${F(r.X,5)} = ${F(r.a,5)} cm。鋼筋最外層淨拉應變 εt = ${F(r.et,6)}，門檻 ${F(r.duct.limit,6)}，${r.duct.zone}。`);
    para(`Cc = 0.85 f′c bw a / 1000 = 0.85 × ${p.fc} × ${p.bw} × ${F(r.a,5)} / 1000 = ${F(r.cc,4)} tf。ΣF = Cc + Cs − T = ${F(r.cc,4)} + ${F(r.Cs,4)} − ${F(r.T,4)} = ${r.net.toExponential(3)} tf。`);
    para(`Mn = |Cc a/2 + Σ(Fi zi)| / 100 = |${F(r.cc*r.a/2,4)} + (${F(r.forces.reduce((v,b)=>v+b.force*b.z,0),4)})| / 100 = ${F(r.mn,4)} ${rawUnit}。φMn = ${F(r.phi,4)} × ${F(r.mn,4)} = ${F(r.design,4)} ${rawUnit}（${m(r.design)} ${u}）。`);
    if(detail){
      para(`Ai,eff = ηi Ab；εi = 0.003(1 − zi/X)；fsi = 限制於 ±fyi 之 Es εi；Fi = (Ai,eff fsi − Iblock 0.85 f′c Ab)/1000。壓為正、拉為負，位於應力塊內的鋼筋扣除其實體占用混凝土。`);
      para(`受拉有效面積 ${F(r.ast,4)} cm²，d = ΣAi,eff zi / ΣAi,eff = ${F(r.d,4)} cm；受壓有效面積 ${F(r.asc,4)} cm²，d′ = ${F(r.dp,4)} cm。`);
      if(r.closed){const c=r.closed;para(`單層閉合解 A X² + B X + C = 0；A = 0.85 f′c β₁ bw/1000 = ${F(c.A,5)}，B = (As′,eff Es εcu − As′ 0.85 f′c)/1000 − T = ${F(c.B,5)}，C = −As′,eff Es εcu d′/1000 = ${F(c.C,5)}。X = (−B + √(B² − 4AC))/(2A) = ${F(c.x,6)} cm。φ[Cc(d−a/2)+Cs(d−d′)]/100 = ${F(c.design,6)} tf·m。兩法差 ${c.diff.toExponential(2)} tf·m。`);}
      else para('依各支位置逐段搜尋應力塊分界，在連續區間內二分求根。');
      para(`ρ = As,eff / (bw d) = ${F(r.rho,6)}；ρ′ = As′,eff / (bw d) = ${F(r.rhop,6)}。`);
      if(r.legacy){const l=r.legacy;para(`原表舊式對照（單層同群 fy）。k = Es εcu；ρb = 0.85 f′c β₁ k/[fy,t(k+fy,t)] = ${F(l.rhob,6)}；f′sb = k−(k+fy,t)d′/d = ${F(l.fsb,2)} kgf/cm²；ρmax = 0.75ρb + ρ′ min(f′sb,fy,c)/fy,t = ${F(l.rhomax,6)}。ρlim = (0.85f′c β₁/fy,t)(d′/d)k/(k−fy,c)+ρ′fy,c/fy,t = ${F(l.rholim,6)}。控制判定採所選版本的應變限制。`);}
      h('逐支鋼筋與力矩貢獻');
      table([['ID / 類型','#','x / y (cm)','z (cm)','Ae (cm²)','fy / fs (kgf/cm²)','εi','Fi (tf)','Fi z (tf·cm)'],...r.forces.map(z=>[z.id+(z.type==='P'?' 植':' 既'),z.size,F(z.x,1)+' / '+F(z.y,1),F(z.z,2),F(z.ae,3),F(z.yield,0)+' / '+F(z.fs,0),F(z.strain,5),F(z.force,3),F(z.force*z.z,2)])]);
    }
    h('植筋錨定與拉拔');
    const an=a.anchor;
    if(!an.needed)para('本配置無植筋。');else{
      para('直筋比較值依臺灣 112 年版第 25.4.2.4 節。ld = max[30, fy ψt ψe ψs db /(3.5 λ √f′c R)] cm，R = min[2.5, (cb+Ktr)/db]。根號項上限 26.5，ψtψe 上限 1.7。核對產品適用文件後，取直筋比較值與產品所需植深的大值。');
      para(`ψt = ${p.psiT}，ψe = ${p.psiE}，λ = ${p.lambda}，Ktr = ${p.ktr} cm。直筋控制 ld = ${F(an.ld)} cm；產品要求 ${F(p.productLd)} cm；實際 hef = ${F(p.hef)} cm；hef / 所需深度 = ${F(p.hef&&an.required?p.hef/an.required:null,3)}。`);
      para(`拉拔採${p.pullBasis==='service'?'服務拉力與容許抗力':'設計抗力與單支未折減全應力拉力上限'}，需求 ${F(an.comparedDemand)} tf，抗力 ${F(p.pull)} tf。文件 ${p.anchorRef||'待核實'}。`);
      if(detail&&an.rows.length)table([['植筋 ID','cb (cm)','R','ld (cm)','|fs| Ab (tf)'],...an.rows.map(z=>[z.id,F(z.cb),F(z.conf,3),F(z.ld),F(z.force)])]);
    }
    h('方案比較');table([['方案','類型','φMn ('+u+')','相對自身原設計'],...items.map(q=>{const base=baseline(q),v=FlexModel.solve(q);return [q.name,q===p?'目前':'比較',m(v.design),base.value&&v.design?F(v.design/base.value*100,1)+'%':'—'];})]);
    h('檢核結論');para(a.label+'。'+a.notes.join(' '));para(scope);para('本計算書限於上列範圍，應由執業技師複核簽證。');table(sig);
    return out;
  }
  function html(list,svg) {
    const e=FlexExport.xml;
    return list.map(b=>b.kind==='figure'?'<figure>'+svg+'</figure>':b.kind==='table'?'<div class="tablewrap"><table><thead><tr>'+b.rows[0].map(v=>'<th>'+e(v)+'</th>').join('')+'</tr></thead><tbody>'+b.rows.slice(1).map(row=>'<tr>'+row.map(v=>'<td>'+e(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':b.kind==='h'?'<h2>'+e(b.text)+'</h2>':b.kind==='title'?'<h1>'+e(b.text)+'</h1>':'<p>'+e(b.text)+'</p>').join('');
  }
  return {F,mx,sx,unit,stressUnit,baseline,before,scope,blocks,html};
})();
