const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),{setTimeout:pause}=require('node:timers/promises');
const root='https://jerry597640-droid.github.io/engineering-calculator-hub/', sha=b=>crypto.createHash('sha256').update(b).digest('hex');
async function verify(){
 const stamp=Date.now();
 async function get(file){const res=await fetch(root+file+'?deploy='+stamp,{signal:AbortSignal.timeout(15000)});assert.equal(res.status,200,file);return Buffer.from(await res.arrayBuffer());}
 const index=(await get('')).toString('utf8'),seed=index.match(/<script[^>]*id="seed-data"[^>]*>([\s\S]*?)<\/script>/);
 assert(seed,'hub catalog');const entry=JSON.parse(seed[1]).find(x=>x.id==='rc-rebar-flexure');assert.equal(entry?.url,root+'rc-rebar-flexure/');
 const repo=path.resolve(__dirname,'../..');
 for(const f of ['rc-rebar-flexure/index.html','rc-rebar-flexure/model.js','rc-rebar-flexure/app.js','rc-rebar-flexure/diagram.js','rc-rebar-flexure/report.js','rc-rebar-flexure/export.js','rc-rebar-flexure/style.css','rc-rebar-flexure/tests.js','rc-rebar-flexure/tests.html','rc-rebar-flexure-offline.zip','rc-rebar-flexure-standalone.html']){
   assert.equal(sha(await get(f)),sha(fs.readFileSync(path.join(repo,f))),f+' release bytes');}
 console.log('PASS production HTTP 200, hub entry and 11 deployed file checksums');
}
(async()=>{let last;for(let i=0;i<42;i++){try{await verify();return;}catch(e){last=e;console.log('Awaiting Pages:',e.message.split('\n')[0]);await pause(10000);}}throw last;})().catch(e=>{console.error(e);process.exitCode=1;});
