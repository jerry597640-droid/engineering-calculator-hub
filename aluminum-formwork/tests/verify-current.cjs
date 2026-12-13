'use strict';
const {readFileSync}=require('node:fs'), {runInNewContext}=require('node:vm'), assert=require('node:assert/strict');
const html=readFileSync(require('node:path').resolve(__dirname,'../index.html'),'utf8');
const code=html.split('<script>')[1].split('</script>')[0].split('function clearWordProject()')[0];
const exportsVm=runInNewContext(code+'\n({PRESETS,evaluateRelease,legalLines,normalizeProject})',{document:{addEventListener(){}},window:{addEventListener(){}}});
let count=0;
function ck(f){f();count++;}
const {PRESETS,evaluateRelease,legalLines,normalizeProject}=exportsVm;
for(const [k,data] of Object.entries(PRESETS))for(const method of ['fem','simple']){
 ck(()=>{
   const y=evaluateRelease(data,'mks',method);
   assert.equal(y.summary.invalid,0,k);
   assert.equal(y.summary.oor,0,k);
   assert.equal(Object.keys(y.results).length,5);
   assert.equal(Object.values(y.results).reduce((n,r)=>n+r.checks.length,0),89);
 });
}
const preset=structuredClone(PRESETS.danjin_fixed);
ck(()=>{const {summary,results}=evaluateRelease(preset,'mks','fem');assert.equal(results.column.tabStatus,'OK');assert.equal(summary.status,'NG');assert.equal(summary.worst.key,'slab');assert.equal(summary.worst.check.ratio.toFixed(3),'2.066');});
ck(()=>{const data=structuredClone(preset);data.slab.keelAw=0;const {summary}=evaluateRelease(data,'mks','fem');assert.equal(summary.ng,1);assert.equal(summary.oor,1);});
ck(()=>{const data=structuredClone(preset);data.slab.keelAw=NaN;const {summary}=evaluateRelease(data,'mks','fem');assert.equal(summary.status,'INVALID');assert.equal(summary.firstIssue.key,'slab');});
ck(()=>{const data=structuredClone(preset);data.wall.rateR=4.51;assert(evaluateRelease(data,'mks','fem').summary.oor>0);});
ck(()=>{const data=structuredClone(preset);delete data.slab;assert.throws(()=>normalizeProject(data),/缺少/); assert.equal(normalizeProject(preset).slab.keelAw,3.5);});
ck(()=>{for(const date of ['2026-12-31','2027-01-01']){const a=legalLines({height:'7',support:'150',pour:'100',date});assert.match(a[0],/未達第1款雙門檻/);assert.match(a[1],date==='2026-12-31'?/早於本條施行日/:/留存紀錄三年/);}});
ck(()=>{const a=legalLines({height:'7',support:'330',pour:'99.99',date:'2027-01-01'});assert.match(a[0],/辦理設計/);assert.match(a[1],/未達本款/);});
ck(()=>{const a=legalLines({height:'6.99',support:'330',pour:'100',date:'2027-01-01'});assert.match(a[0],/未達/);assert.match(a[1],/未達/);});
console.log(count+' current standalone checks passed.');
