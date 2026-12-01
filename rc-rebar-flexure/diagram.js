const FlexDiagram=(()=>{
  const C={blue:'#214b61',orange:'#c56835',teal:'#007a72',ink:'#243e4c',faint:'#a9b9be',grid:'#dfe8e9'};
  function layout(p){const scale=Math.min(300/p.bw,268/p.h);return {scale,x:196-p.bw*scale/2,y:194-p.h*scale/2,w:p.bw*scale,h:p.h*scale};}
  const fmt=(n,d=2)=>Number.isFinite(n)?n.toFixed(d):'—';
  function draw(p,r,issues=new Map(),ui={}) {
    const g=layout(p),{x,y,w,h,scale}=g, edge=z=>y+(p.sign==='pos'?z:p.h-z)*scale;
    const e=FlexExport.xml;
    const line=(x1,y1,x2,y2,color,width=1,dash='')=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}" ${dash?'stroke-dasharray="'+dash+'"':''}/>`;
    const label=(x,y,t,size=13,color=C.ink,anchor='start',bold=false)=>`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}" font-size="${size}" font-weight="${bold?700:400}">${e(t)}</text>`;
    const rect=(x,y,w,h,fill,stroke='none',dash='')=>`<rect x="${x}" y="${y}" width="${Math.max(0,w)}" height="${Math.max(0,h)}" fill="${fill}" stroke="${stroke}" ${dash?'stroke-dasharray="'+dash+'"':''}/>`;
    let s=`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="410" viewBox="0 0 800 410" role="img" aria-label="互動斷面配筋、應變與內力平衡圖" font-family="Times New Roman, DFKai-SB, 標楷體, serif">`;
    s+='<defs><pattern id="dotgrid" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".7" fill="#c9d6d9"/></pattern><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M-2 2L2 -2M0 6L6 0M4 8L8 4" stroke="#56978e" stroke-width=".9"/></pattern></defs>';
    s+=rect(0,0,800,410,'#fbfdfd')+rect(0,0,800,410,'url(#dotgrid)')+rect(0,0,800,36,'#eef4f4');
    s+=label(22,24,'斷面配筋',16,C.ink,'start',true)+label(401,24,'應變  ε',16,C.ink,'start',true)+label(605,24,'內力  F',16,C.ink,'start',true);
    s+=line(371,0,371,365,C.grid)+line(576,0,576,365,C.grid);
    s+=rect(x,y,w,h,'#e6ebeb',C.ink)+rect(x+p.side*scale,y+p.top*scale,w-2*p.side*scale,h-(p.top+p.bottom)*scale,'none','#91a5a6','4 3');
    s+=line(x-16,y,x-16,y+h,C.faint)+line(x-21,y,x-11,y,C.faint)+line(x-21,y+h,x-11,y+h,C.faint);
    s+=`<text x="${x-22}" y="${y+h/2}" text-anchor="middle" transform="rotate(-90 ${x-22} ${y+h/2})" font-size="13" fill="${C.ink}">h = ${fmt(p.h,1)} cm</text>`;
    s+=line(x,y+h+17,x+w,y+h+17,C.faint)+line(x,y+h+12,x,y+h+21,C.faint)+line(x+w,y+h+12,x+w,y+h+21,C.faint)+label(x+w/2,y+h+36,'bw = '+fmt(p.bw,1)+' cm',14,C.ink,'middle');
    if(r&&!r.error){
      const yn=edge(r.X),ya=edge(r.a),yc=edge(0),ze=p.h,yt=edge(ze);
      s+=rect(x,Math.min(yc,ya),w,Math.abs(ya-yc),'url(#hatch)');
      for(const yp of [y,y+h])s+=line(x+w+4,yp,773,yp,C.grid,1,'3 5');
      s+=line(x-4,yn,775,yn,C.teal,1.4,'6 4');
      const yLabel=Math.max(49,Math.min(345,yn-4));
      s+=label(365,yLabel,'X '+fmt(r.X,2),13,C.teal,'end',true);
      const z=-.003*(1-ze/r.X), maxStrain=Math.max(z,.003), sx=v=>485-68*v/maxStrain;
      s+=line(485,y-4,485,y+h+4,C.faint);
      s+=`<polygon points="${sx(.003)},${yc} 485,${yc} 485,${yn}" fill="#d3e9e3"/><polygon points="485,${yn} 485,${yt} ${sx(-z)},${yt}" fill="#f4e6d8"/>`;
      s+=line(sx(.003),yc,sx(-z),yt,C.teal,2.1);
      s+=label(389,Math.max(50,Math.min(352,yc+(p.sign==='pos'?-7:17))),'εcu 0.003',12,C.teal);
      s+=label(565,Math.max(48,Math.min(354,edge(Math.max(...r.forces.filter(b=>b.strain<0).map(b=>b.z)))+(p.sign==='pos'?17:-7))),'εt '+fmt(r.et,4),13,C.orange,'end',true);
      s+=line(663,y-3,663,y+h+4,C.faint)+rect(663,Math.min(yc,ya),59,Math.abs(yc-ya),'#9fcac1',C.teal);
      function arrow(py,dx,col){const ax=663+dx;return line(663,py,ax,py,col,2.8)+`<path d="M${ax} ${py}l${dx>0?-7:7} -4v8z" fill="${col}"/>`;}
      s+=arrow(edge(r.a/2),81,C.teal);
      if(r.dp!=null)s+=arrow(edge(r.dp),48,C.blue);
      s+=arrow(edge(r.d),-52,C.orange);
      s+=label(590,363,'Cc '+fmt(r.cc,1)+'  /  Cs '+fmt(r.Cs,1)+' tf',13,C.teal)+label(590,385,'T '+fmt(r.T,1)+' tf',13,C.orange);
    }
    for(const b of p.bars){
      if(!FlexModel.sizes[b.size]||!Number.isFinite(b.x)||!Number.isFinite(b.y))continue;
      const cx=x+b.x*scale,cy=y+b.y*scale,rad=Math.max(2.7,FlexModel.sizes[b.size][0]*scale/2), planted=b.type==='P';
      s+=`<g data-bar="${b.id}"><title>${planted?'植筋':'既有筋'} #${b.size} · ID ${b.id} · x ${fmt(b.x,1)} / y ${fmt(b.y,1)} cm</title><circle cx="${cx}" cy="${cy}" r="${Math.max(6,rad+2)}" fill="transparent"/><circle cx="${cx}" cy="${cy}" r="${rad}" fill="${planted?'#fffaf4':C.blue}" stroke="${planted?C.orange:'#fff'}" stroke-width="${planted?1.7:.6}"/>`;
      if(planted)s+=`<circle cx="${cx}" cy="${cy}" r="${rad*.46}" fill="none" stroke="${C.orange}" stroke-width="1"/>`;
      if(issues.has(b.id))s+=`<circle cx="${cx}" cy="${cy}" r="${rad+2.5}" fill="none" stroke="#b93e43" stroke-dasharray="2 2"/>`;
      if(ui.selected===b.id)s+=`<circle cx="${cx}" cy="${cy}" r="${rad+5}" fill="none" stroke="#168a84" stroke-width="2"/>`;
      s+='</g>';
    }
    s+=label(22,393,'● 既有筋',13,C.blue)+label(101,393,'◎ 植筋',13,C.orange)+label(195,393,'┄ 中立軸',13,C.teal);
    return s+'</svg>';
  }
  return {draw,layout};
})();
