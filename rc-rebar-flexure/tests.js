function flexRegression(){
  const M=FlexModel, rows=[],close=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<t;
  function check(name,fn){try{const value=fn();rows.push({name,pass:value===true,info:value===true?'通過':String(value)});}catch(e){rows.push({name,pass:false,info:e.message});}}
  const targets=[
    [81.43,342.01,8.8483,179.00,163.01,648.95,584.05,.0629],
    [69.22,290.71,7.9900,161.64,129.07,552.37,497.13,.0700],
    [69.22,335.14,8.7266,176.54,158.60,636.04,572.43,.0638],
    [86.32,362.53,9.2249,186.62,175.91,687.53,618.78,.0602],
    [74.92,362.74,9.2290,186.70,176.04,687.93,619.14,.0602]];
  targets.forEach((values,i)=>{const r=M.solve(M.preset(i));['ast','T','X','cc','Cs','mn','design','et'].forEach((k,j)=>check(M.labels[i]+' · '+k,()=>close(r[k],values[j],k==='X'?.001:k==='et'?.0001:.01)||r[k]));
    check(M.labels[i]+' · 閉合解與通用力矩',()=>r.closed.diff<1e-6&&Math.abs(r.X-r.closed.x)<1e-7&&Math.abs(r.net)<1e-8);});
  const a=M.preset(3);
  check('η = 0.60 · 方案 A',()=>close(M.solve({...a,eta:.6}).design,572.47410,.0001));
  check('η = 0.625 · 回到原設計',()=>close(M.solve({...a,eta:.625}).design,M.solve(M.preset(0)).design,1e-7));
  check('7.5 cm 保護層與 D13 箍筋',()=>{const p={...a,top:7.5,bottom:7.5,tie:1.27};p.bars=[...M.generate(p,'top',10,0,10),...M.generate(p,'bottom',5,8,10)];return close(M.solve(p).design,596.25,.01);});
  check('移入第二排 · 應變相容',()=>{const p=M.preset(3);p.bars.at(-1).y-=20;const r=M.solve(p);return !r.closed&&r.design<M.solve(a).design&&Math.abs(r.net)<1e-8;});
  check('負彎矩與鏡像正彎矩等價',()=>{const n=M.solve({...a,sign:'neg'}), mirrored=M.solve({...a,bars:a.bars.map(b=>({...b,y:a.h-b.y}))});return close(n.design,mirrored.design,1e-8);});
  check('兩種 η 模式 · 受壓植筋',()=>M.solve({...a,sign:'neg',etaBoth:true}).design<M.solve({...a,sign:'neg'}).design);
  check('壓筋降伏 · 個別應力限幅',()=>{const p=M.preset(3);p.bars=p.bars.map(b=>({...b,fy:b.y<50?900:null}));const r=M.solve(p);return r.forces.filter(b=>b.y<50).every(b=>b.yielded&&close(b.fs,900,1e-8))&&Math.abs(r.net)<1e-8;});
  check('無鋼筋與無效幾何',()=>Boolean(M.solve({...a,bars:[]}).error&&M.solve({...a,h:0}).error));
  check('單筋斷面解析解',()=>{const p={...a,bars:[a.bars.at(-1)],eta:1},z=M.solve(p),b=p.bars[0],T=8.143*4200/1000,aa=T*1000/(.85*p.fc*p.bw);return close(z.design,.9*T*(b.y-aa/2)/100,1e-8);});
  check('未填 Mu · 禁止放行',()=>M.assessment(a,M.solve(a)).label==='待補需求彎矩');
  check('Mu 高於容量',()=>{const p={...a,mu:650};return M.assessment(p,M.solve(p)).label==='彎矩不足';});
  check('錨定 NG 降級',()=>{const p={...a,mu:550,hef:5,productLd:100,pull:1};const c=M.assessment(p,M.solve(p));return c.anchor.fail&&c.level!=='ok';});
  check('容許拉力須搭配服務拉力',()=>{const p={...a,pull:100,pullBasis:'service',serviceT:null};return M.assessment(p,M.solve(p)).anchor.notes.some(t=>t.includes('服務拉力'));});
  check('重疊與保護層警示',()=>{const p=M.preset(1);p.bars[0].x=p.bars[1].x=1;return M.assessment(p,M.solve(p)).geo.size>=2;});
  check('單向板帶寬 100 cm',()=>{const p=M.slab(),r=M.solve(p);return r.design>0&&Math.abs(r.net)<1e-8;});
  check('應力塊跨筋的多重平衡根',()=>{const p=M.preset(0);p.bars=[...M.generate(p,'top',10,0,10),...M.generate(p,'bottom',6,0,10)].map((b,i)=>({...b,id:i+1}));const r=M.solve(p);return r.multiple&&Math.abs(r.net)<1e-8&&M.assessment(p,r).notes.some(v=>v.includes('平衡解'));});
  check('現行與歷史拉力門檻',()=>{const c=M.solve(a).duct,o=M.solve({...a,code:'old'}).duct;return close(c.limit,4200/2040000+.003,1e-9)&&o.limit===.005;});
  check('植筋失效時等同僅既有筋',()=>close(M.solve({...a,eta:0}).design,M.solve({...a,bars:a.bars.filter(b=>b.type==='E')}).design,1e-7));
  check('SI 換算不更動儲存數值',()=>M.solve({...a,unit:'si'}).design===M.solve(a).design);
  check('資料不足保留警示',()=>{const p={...a,mu:550,hef:300,productLd:150,pull:60};return M.assessment(p,M.solve(p)).level==='wait';});
  check('資料完整 · 僅放行本檢核範圍',()=>{const p={...a,mu:550,muRef:'測試組合',coverRef:'測試圖說',etaRef:'測試採值',etaKind:'工程判斷',hef:400,productLd:150,pull:60,anchorRef:'測試文件'};return M.assessment(p,M.solve(p)).level==='ok';});
  return rows;
}
