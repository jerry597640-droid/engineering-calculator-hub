/* Physical dimensions in cm, stresses in kgf/cm², forces in tf, moments in tf·m. */
const FlexModel = (() => {
  const VERSION='1.0.0';
  const sizes={3:[0.953,0.7133],4:[1.27,1.267],5:[1.59,1.986],6:[1.91,2.865],7:[2.22,3.871],8:[2.54,5.067],9:[2.87,6.469],10:[3.22,8.143],11:[3.58,10.07],12:[3.94,12.19],14:[4.30,14.52],16:[5.02,19.79],18:[5.73,25.79]};
  const labels=['原設計','現況 1','現況 2','方案 A','方案 B'];
  const codeNames={tw112:'建築物混凝土結構設計規範 112 年版（含 113 年勘誤）',old:'ACI 318-14 應變基準對照'};
  const pos=v=>Number.isFinite(v)&&v>0, finite=Number.isFinite;
  const sum=(list,fn)=>list.reduce((v,e)=>v+fn(e),0);
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const defaults={name:'',project:'',member:'基礎梁',note:'',kind:'beam',bw:100,h:200,fc:280,es:2040000,
    top:4,bottom:4,side:4,tie:0,agg:2,coverRef:'',eta:.7,etaBoth:false,etaRef:'',etaKind:'',
    fyE:4200,fyP:4200,modeE:'nominal',modeP:'nominal',refE:'',refP:'',nE:null,nP:null,
    sign:'pos',code:'tw112',phiMode:'auto',betaMode:'auto',beta:.85,mu:null,muRef:'',
    hef:null,productLd:null,pull:null,pullBasis:'design',serviceT:null,anchorRef:'',psiT:1,psiE:1,lambda:1,ktr:0,
    baseline:null,baselineRef:'',unit:'grav',bars:[]};
  function generate(p,face,existing,planted,size,rows=1) {
    const db=sizes[size][0], total=existing+planted, out=[];
    const layerSpacing=db+Math.max(2.5,db,4*p.agg/3);
    let index=0;
    for(let row=0;row<rows;row++){
      const count=Math.floor(total/rows)+(row<total%rows?1:0);
      const margin=p.side+p.tie+db/2;
      const depth=p[face]+p.tie+db/2+row*layerSpacing;
      for(let j=0;j<count;j++,index++){
        const plantedHere=Math.round((index+1)*planted/total)>Math.round(index*planted/total);
        out.push({id:0,type:plantedHere?'P':'E',size,x:count===1?p.bw/2:margin+(p.bw-2*margin)*j/(count-1),y:face==='top'?depth:p.h-depth,fy:null});
      }
    }
    return out;
  }
  function preset(i=3) {
    const [base,added,fy]=[[10,0,4200],[5,5,4200],[5,5,4842],[5,8,4200],[5,6,4842]][i];
    const p={...defaults,name:labels[i],fyE:fy,fyP:fy,modeE:fy===4842?'measured':'nominal',modeP:fy===4842?'measured':'nominal'};
    p.bars=[...generate(p,'top',10,0,10),...generate(p,'bottom',base,added,10)].map((b,j)=>({...b,id:j+1}));
    return p;
  }
  function slab() {
    const p={...defaults,name:'單向板帶示例',member:'1 m 板帶',kind:'slab',h:20,top:2,bottom:2,side:2,tie:0};
    p.bars=[...generate(p,'top',5,0,4),...generate(p,'bottom',4,2,4)].map((b,i)=>({...b,id:i+1}));return p;
  }
  function validate(p) {
    if(!p||!Array.isArray(p.bars))return '缺少鋼筋資料。';
    if(![p.bw,p.h,p.fc,p.es,p.fyE,p.fyP].every(pos))return '寬度、深度及材料強度須為正值。';
    if(![p.top,p.bottom,p.side,p.tie,p.agg,p.ktr].every(v=>finite(v)&&v>=0))return '保護層、箍筋、粒徑及 Ktr 須為非負數。';
    if(!finite(p.eta)||p.eta<0||p.eta>1)return '植筋折減係數須介於 0 與 1。';
    if(p.betaMode==='manual'&&(!finite(p.beta)||p.beta<=0||p.beta>1))return '自訂 β₁ 須大於 0 且不超過 1。';
    if(![p.mu,p.baseline,p.hef,p.productLd,p.pull,p.serviceT].every(v=>v===null||pos(v)))return '需求彎矩、基準、錨定尺寸與力請填正值，待補資料請留白。';
    if(![p.psiT,p.psiE,p.lambda].every(pos))return '伸展長度修正因數須大於 0。';
    if(p.bars.length>160)return '每個斷面上限為 160 支鋼筋。';
    if(p.bars.some(b=>!sizes[b.size]||!['E','P'].includes(b.type)||!finite(b.x)||!finite(b.y)||(b.fy!=null&&!pos(b.fy))))return '請補齊鋼筋號數、座標與個別強度。';
    return '';
  }
  function prepared(p) {
    return p.bars.map(b=>({...b,z:p.sign==='pos'?b.y:p.h-b.y,db:sizes[b.size][0],Ab:sizes[b.size][1],yield:b.fy??p['fy'+b.type]}));
  }
  function factor(p,et,yieldStrain) {
    const limit=p.code==='tw112'?yieldStrain+.003:.005,minimum=p.code==='tw112'?limit:.004;
    const frac=limit>yieldStrain?clamp((et-yieldStrain)/(limit-yieldStrain),0,1):0;
    return {limit,minimum,automatic:.65+.25*frac,zone:et>=limit?'拉力控制':et<=yieldStrain?'壓力控制':'過渡區'};
  }
  function solve(p) {
    const error=validate(p);if(error)return {error};
    if(!p.bars.length)return {error:'斷面尚無鋼筋。'};
    if(p.bars.some(b=>b.x<0||b.x>p.bw||b.y<=0||b.y>=p.h))return {error:'鋼筋中心須置於斷面內。'};
    const bars=prepared(p),beta=p.betaMode==='manual'?p.beta:clamp(.85-.05*(p.fc-280)/70,.65,.85),q=.85*p.fc;
    const tiny=Math.min(1e-8,p.h*1e-8);
    function state(X,cut,detail=false) {
      const a=Math.min(beta*X,p.h),cc=q*p.bw*a/1000;
      let net=cc,moment=cc*a/2;
      const forces=[];
      for(const b of bars){
        const strain=.003*(1-b.z/X),fs=clamp(p.es*strain,-b.yield,b.yield);
        const efficiency=b.type==='P'&&(p.etaBoth||strain<0)?p.eta:1;
        const ae=b.Ab*efficiency;
        // Steel replaces its physical concrete area, independent of the bond assumption.
        const force=(fs*ae-(b.z<cut?q*b.Ab:0))/1000;
        net+=force;moment+=force*b.z;
        if(detail)forces.push({...b,strain,fs,ae,force,displaced:b.z<cut,yielded:Math.abs(fs)>=b.yield-1e-7});
      }
      return {net,mn:Math.abs(moment)/100,cc,a,forces};
    }
    const breaks=[...new Set([tiny,...bars.map(b=>b.z/beta),p.h/beta,Math.max(p.h/beta*2,p.h*2)].filter(x=>x>=tiny))].sort((a,b)=>a-b);
    const roots=[];let best=null;
    for(let i=1;i<breaks.length;i++){
      let lo=breaks[i-1],hi=breaks[i];const cut=Math.min(p.h,(lo+hi)*beta/2);
      const lhs=state(lo,cut).net,rhs=state(hi,cut).net;
      for(const [x,f] of [[lo,lhs],[hi,rhs]])if(!best||Math.abs(f)<best.abs)best={x,cut,abs:Math.abs(f)};
      if(lhs>0||rhs<0)continue;
      for(let j=0;j<90&&hi-lo>1e-11;j++){const mid=(lo+hi)/2;if(state(mid,cut).net<0)lo=mid;else hi=mid;}
      const x=(lo+hi)/2;const v=state(x,cut);
      if(!roots.some(k=>Math.abs(k.x-x)<1e-8)){
        const tensile=bars.filter(b=>b.z>x&&(b.type!=='P'||p.eta>0));
        const z=Math.max(0,...tensile.map(b=>b.z));
        const fy=Math.max(0,...tensile.filter(b=>Math.abs(b.z-z)<1e-7).map(b=>b.yield));
        const phi=p.phiMode==='fixed'?.9:factor(p,.003*(z/x-1),fy/p.es).automatic;
        roots.push({x,cut,design:phi*v.mn});
      }
    }
    if(!best)return {error:'無法建立有效的中立軸求解區間。'};
    // At a stress-block boundary more than one admissible equilibrium can exist.
    const root=roots.sort((a,b)=>a.design-b.design)[0]||best, X=root.x;
    const v=state(X,root.cut,true), tensile=v.forces.filter(b=>b.strain<0&&b.ae>0),compressive=v.forces.filter(b=>b.strain>=0&&b.ae>0);
    if(!tensile.length)return {error:'受拉側無有效鋼筋可形成彎矩平衡。'};
    const ext=Math.max(...tensile.map(b=>b.z));
    const fyExtreme=Math.max(...tensile.filter(b=>ext-b.z<1e-7).map(b=>b.yield));
    const et=.003*(ext/X-1), duct=factor(p,et,fyExtreme/p.es);
    const phi=p.phiMode==='fixed'?.9:duct.automatic;
    const ast=sum(tensile,b=>b.ae),asc=sum(compressive,b=>b.ae),d=sum(tensile,b=>b.ae*b.z)/ast,dp=asc?sum(compressive,b=>b.ae*b.z)/asc:null;
    const T=-sum(v.forces,b=>Math.min(b.force,0)),Cs=sum(v.forces,b=>Math.max(b.force,0));
    const rho=ast/(p.bw*d),rhop=asc/(p.bw*d),k=.003*p.es;
    const fyT=tensile[0].yield,fyC=compressive[0]?.yield??fyT;
    const simpleT=tensile.every(b=>Math.abs(b.z-d)<1e-7),simpleC=asc&&compressive.every(b=>Math.abs(b.z-dp)<1e-7);
    const uniform=tensile.every(b=>b.yield===fyT)&&compressive.every(b=>b.yield===fyC);
    let legacy=null,closed=null;
    if(uniform&&simpleT&&(simpleC||!asc)){
      const rhob=q*beta/fyT*k/(k+fyT),fsb=asc?k-(k+fyT)*dp/d:0;
      legacy={rhob,fsb,rhomax:.75*rhob+rhop*Math.min(fsb,fyC)/fyT,
        rholim:asc&&k>fyC?q*beta/fyT*(dp/d)*k/(k-fyC)+rhop*fyC/fyT:null};
    }
    if(simpleT&&simpleC&&tensile.every(b=>b.yielded)&&compressive.every(b=>!b.yielded&&b.displaced)&&v.a<p.h){
      const A=q*beta*p.bw/1000,B=(asc*k-q*sum(compressive,b=>b.Ab))/1000-T,C=-asc*k*dp/1000;
      const xc=(-B+Math.sqrt(B*B-4*A*C))/(2*A),cc=A*xc,cs=(asc*k*(1-dp/xc)-q*sum(compressive,b=>b.Ab))/1000;
      const mc=(cc*(d-beta*xc/2)+cs*(d-dp))/100;
      closed={A,B,C,x:xc,mn:mc,design:phi*mc,diff:Math.abs(phi*(mc-v.mn))};
    }
    return {...v,X,ast,asc,d,dp,T,Cs,et,fyExtreme,duct,phi,design:phi*v.mn,beta,rho,rhop,legacy,closed,
      approximate:!roots.length,multiple:roots.length>1,overflow:beta*X>p.h+1e-8};
  }
  function geometry(p,bars) {
    const issues=new Map();
    const add=(id,message)=>{const list=issues.get(id)||[];if(!list.includes(message))list.push(message);issues.set(id,list);};
    for(const b of bars){
      const r=b.db/2,eps=.000001;
      if(b.y-r<p.top+p.tie-eps||p.h-b.y-r<p.bottom+p.tie-eps||Math.min(b.x,p.bw-b.x)-r<p.side+p.tie-eps)add(b.id,'淨保護層不足');
    }
    bars.forEach((b,i)=>{for(const a of bars.slice(0,i)){
      const dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y),sumR=(b.db+a.db)/2;
      const clear=Math.hypot(dx,dy)-sumR;
      let issue='';
      if(clear<-.000001)issue='鋼筋重疊';
      else if(dy<.05&&dx-sumR<Math.max(2.5,a.db,b.db,4*p.agg/3)-.000001)issue='同層水平淨距不足';
      else if(dy>=.05&&dx<sumR&&dy-sumR<2.5-.000001)issue='層間淨距不足';
      if(issue){add(a.id,issue);add(b.id,issue);}
    }});
    return issues;
  }
  function anchorage(p,r) {
    const planted=r.forces.filter(b=>b.type==='P'), tension=planted.filter(b=>b.strain<0);
    if(!planted.length)return {needed:false,rows:[],notes:[],fail:false};
    const notes=[],byBar=[];
    if(!tension.length)notes.push('本向植筋受壓，須另核受壓發展與傳力。');
    if(planted.some(b=>b.strain>=0)&&tension.length)notes.push('受壓植筋須另核受壓發展與傳力。');
    let ld=0,demand=0;
    for(const b of tension){
      const others=r.forces.filter(a=>a.id!==b.id);
      const halfSpacing=others.length?Math.min(...others.map(a=>Math.hypot(a.x-b.x,a.y-b.y)))/2:Infinity;
      const cb=Math.min(b.x,p.bw-b.x,b.y,p.h-b.y,halfSpacing);
      const conf=Math.min(2.5,(cb+p.ktr)/b.db),psiS=b.size<=6?.8:1;
      const length=conf>0?Math.max(30,b.yield*Math.min(1.7,p.psiT*p.psiE)*psiS*b.db/(3.5*p.lambda*Math.min(26.5,Math.sqrt(p.fc))*conf)):Infinity;
      const force=Math.abs(b.fs)*b.Ab/1000;
      ld=Math.max(ld,length);demand=Math.max(demand,force);
      byBar.push({id:b.id,cb,conf,ld:length,force});
      if(b.yield>=5600&&2*halfSpacing<15&&p.ktr<.5*b.db)notes.push('高強度密排鋼筋需複核第 25.4.2.2 節圍束條件。');
    }
    if(!p.anchorRef.trim())notes.push('待填植筋系統適用性及抗力文件。');
    if(!pos(p.productLd)||!pos(p.hef))notes.push('待填認可系統所需植深及現場有效植深。');
    if(tension.some(b=>b.size>11))notes.push('大號徑植筋之產品適用範圍須專案複核。');
    if(tension.length&&!pos(p.pull))notes.push('待填單支拉拔抗力。');
    if(tension.length&&p.pullBasis==='service'&&!pos(p.serviceT))notes.push('採容許拉力時須填同基準單支服務拉力。');
    const comparedDemand=p.pullBasis==='service'?p.serviceT:demand;
    const required=Math.max(ld,p.productLd||0);
    const depthFail=pos(p.hef)&&p.hef+1e-8<required,pullFail=tension.length&&pos(p.pull)&&pos(comparedDemand)&&comparedDemand>p.pull+1e-8;
    return {needed:true,rows:byBar,ld,demand,comparedDemand,required,depthFail,pullFail,notes:[...new Set(notes)],fail:Boolean(depthFail||pullFail)};
  }
  function assessment(p,r) {
    if(r.error)return {level:'bad',label:'無有效結果',notes:[r.error],geo:new Map(),anchor:{needed:false,rows:[]}};
    const geo=geometry(p,r.forces),anchor=anchorage(p,r),pending=[],errors=[];
    if(!p.mu)pending.push('待補同一方向之設計需求彎矩 Mu。');
    if(!p.muRef.trim())pending.push('待填 Mu 來源／控制載重組合。');
    if(!p.coverRef.trim()||/待核實|仍須核實/.test(p.coverRef))pending.push('待核實保護層與箍筋（圖說或量測）。');
    if(r.forces.some(b=>b.type==='P')&&(!p.etaRef.trim()||!p.etaKind))pending.push('待填植筋折減依據與說明。');
    for(const t of ['E','P'])if(r.forces.some(b=>b.type===t)&&p['mode'+t]==='measured'&&(!p['ref'+t].trim()||!Number.isInteger(p['n'+t])||p['n'+t]<1))pending.push((t==='E'?'既有筋':'植筋')+'實測 fy 待補報告、組數及採值依據。');
    if(p.fc<175)pending.push('混凝土強度低於本應力塊表列範圍。');
    if(p.phiMode==='fixed')pending.push('固定 φ 為原表對照模式。');
    if(p.betaMode==='manual')pending.push('自訂 β₁ 為參數試算。');
    if(p.code!=='tw112')pending.push('目前為歷史規範比較模式。');
    if(r.approximate||r.multiple||Math.abs(r.net)>.01||r.overflow||r.closed?.diff>1e-6)pending.push('內力平衡解或其適用範圍須複核。');
    if(geo.size)errors.push(geo.size+' 支鋼筋有間距或保護層警示。');
    if(r.et+1e-10<r.duct.minimum)errors.push('最外拉筋應變未達所選規範之受撓下限。');
    if(anchor.fail)errors.push('植筋伸展或拉拔比對未滿足。');
    pending.push(...anchor.notes);
    const inadequate=p.mu&&r.design+1e-9<p.mu;
    if(inadequate)errors.unshift('設計彎矩強度低於需求彎矩。');
    const label=!p.mu?'待補需求彎矩':inadequate?'彎矩不足':errors.length?'檢核警示':pending.length?'待核實':'彎矩檢核通過';
    return {level:!p.mu?'wait':inadequate?'bad':errors.length||pending.length?'wait':'ok',label,notes:[...errors,...pending],geo,anchor};
  }
  return {VERSION,sizes,labels,codeNames,defaults,preset,slab,generate,validate,solve,assessment,geometry,anchorage,clamp};
})();
