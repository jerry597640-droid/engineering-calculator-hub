/* Offline OOXML writer. Input is the same block list used by the print view. */
const FlexExport = (() => {
  const xml = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
  const encoder = new TextEncoder();
  const ns = 'http://schemas.openxmlformats.org/';
  const relBase = ns + 'officeDocument/2006/relationships/';
  function zip(entries) {
    const data=[], directory=[];
    let offset=0, centralSize=0;
    for(const [key,value] of entries) {
      const name=encoder.encode(key), bytes=typeof value==='string'?encoder.encode(value):value;
      let crc=0xffffffff;
      for (const byte of bytes) {crc ^= byte; for(let j=0;j<8;j++) crc=(crc>>>1) ^ ((crc&1)?0xedb88320:0);}
      crc=(~crc)>>>0;
      const local=new Uint8Array(30+name.length), central=new Uint8Array(46+name.length);
      const l=new DataView(local.buffer), c=new DataView(central.buffer);
      l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(12,33,true);
      l.setUint32(14,crc,true);l.setUint32(18,bytes.length,true);l.setUint32(22,bytes.length,true);l.setUint16(26,name.length,true);local.set(name,30);
      c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(14,33,true);
      c.setUint32(16,crc,true);c.setUint32(20,bytes.length,true);c.setUint32(24,bytes.length,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true);central.set(name,46);
      data.push(local,bytes);directory.push(central);offset+=local.length+bytes.length;centralSize+=central.length;
    }
    const end=new Uint8Array(22), e=new DataView(end.buffer);
    e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);
    e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
    return new Blob([...data,...directory,end],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
  }
  async function raster(svg) {
    const img=new Image();
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('圖面轉檔失敗'));img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);});
    const c=document.createElement('canvas');c.width=2200;c.height=Math.round(c.width*img.naturalHeight/img.naturalWidth);
    const ctx=c.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
    return await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PNG 轉檔失敗')),'image/png'));
  }
  function download(value,filename,type) {
    const blob=value instanceof Blob?value:new Blob([value],{type}), url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  const fonts='<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="標楷體"/>';
  function p(content,style='') {
    return `<w:p><w:pPr>${style?'<w:pStyle w:val="'+style+'"/>':''}<w:spacing w:after="65"/></w:pPr><w:r><w:rPr>${fonts}</w:rPr><w:t xml:space="preserve">${xml(content)}</w:t></w:r></w:p>`;
  }
  function table(rows) {
    const n=rows[0].length, width=Math.floor(9740/n);
    const borders=['top','left','bottom','right','insideH','insideV'].map(v=>`<w:${v} w:val="single" w:sz="4" w:color="CFD9DB"/>`).join('');
    const body=rows.map((row,i)=>'<w:tr><w:trPr><w:cantSplit/>'+(i===0?'<w:tblHeader/>':'')+'</w:trPr>'+row.map(v=>`<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="${width}"/>${i===0?'<w:shd w:fill="E7F1F1"/>':''}</w:tcPr>${p(v,'Cell')}</w:tc>`).join('')+'</w:tr>').join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${borders}</w:tblBorders></w:tblPr><w:tblGrid>${rows[0].map(()=>'<w:gridCol w:w="'+width+'"/>').join('')}</w:tblGrid>${body}</w:tbl>`;
  }
  function picture() {
    const extent='cx="6100000" cy="3126250"';
    return `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent ${extent}/><wp:docPr id="1" name="斷面、應變與內力圖"/><a:graphic><a:graphicData uri="${ns}drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="section.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${extent}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }
  function relationships(items) {
    return `<Relationships xmlns="${ns}package/2006/relationships">${items.map(([i,t,d])=>`<Relationship Id="rId${i}" Type="${relBase+t}" Target="${d}"/>`).join('')}</Relationships>`;
  }
  async function docx(blocks,svg,project) {
    const png=new Uint8Array(await (await raster(svg)).arrayBuffer());
    const wp=ns+'wordprocessingml/2006/main';
    const entries=[];
    const overrides=['document','styles','header1','footer1'].map((name,i)=>`<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${['document.main','styles','header','footer'][i]}+xml"/>`).join('');
    entries.push(['[Content_Types].xml',`<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${overrides}</Types>`]);
    entries.push(['_rels/.rels',relationships([[1,'officeDocument','word/document.xml']])]);
    const body=blocks.map(b=>b.kind==='table'?table(b.rows):b.kind==='figure'?picture():p(b.text,({title:'Title',h:'Heading1'})[b.kind]||'')).join('');
    entries.push(['word/document.xml',`<w:document xmlns:w="${wp}" xmlns:r="${relBase.slice(0,-1)}" xmlns:wp="${ns}drawingml/2006/wordprocessingDrawing" xmlns:a="${ns}drawingml/2006/main" xmlns:pic="${ns}drawingml/2006/picture"><w:body>${body}<w:sectPr><w:headerReference w:type="default" r:id="rId3"/><w:footerReference w:type="default" r:id="rId4"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1080" w:bottom="1080" w:left="1050" w:right="1050" w:header="500" w:footer="500"/></w:sectPr></w:body></w:document>`]);
    const styles=[['Normal',22],['Title',38],['Heading1',27],['Cell',19]].map(([id,size])=>`<w:style w:type="paragraph" w:styleId="${id}" ${id==='Normal'?'w:default="1"':''}><w:name w:val="${id}"/>${['Title','Heading1'].includes(id)?'<w:pPr><w:keepNext/></w:pPr>':''}<w:rPr>${fonts}<w:sz w:val="${size}"/>${id==='Heading1'||id==='Title'?'<w:b/><w:color w:val="154A51"/>':''}</w:rPr></w:style>`).join('');
    entries.push(['word/styles.xml',`<w:styles xmlns:w="${wp}">${styles}</w:styles>`]);
    entries.push(['word/header1.xml',`<w:hdr xmlns:w="${wp}">${p(project,'Cell')}</w:hdr>`],['word/footer1.xml',`<w:ftr xmlns:w="${wp}"><w:p><w:r><w:t>RC 彎矩檢核 1.0　｜　</w:t></w:r><w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>`]);
    entries.push(['word/_rels/document.xml.rels',relationships([[1,'styles','styles.xml'],[2,'image','media/section.png'],[3,'header','header1.xml'],[4,'footer','footer1.xml']])],['word/media/section.png',png]);
    return zip(entries);
  }
  return {xml,raster,download,docx};
})();
