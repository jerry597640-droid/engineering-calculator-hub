'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');let JSDOM;try{({JSDOM}=require('jsdom'));}catch{({JSDOM}=require(path.resolve(__dirname,'../../qa-deps/node_modules/jsdom')));}
const root=path.resolve(__dirname,'../..'),file=process.argv[2]||path.join(root,'hub-updated.html'),html=fs.readFileSync(file,'utf8'),original=fs.existsSync(path.join(root,'hub-latest.html'))?fs.readFileSync(path.join(root,'hub-latest.html'),'utf8'):null;
function seed(h){return JSON.parse(h.match(/<script[^>]*id="seed-data"[^>]*>([\s\S]*?)<\/script>/)[1]);}
const current=seed(html),addon=current.find(x=>x.id==='aluminum-formwork');assert.ok(addon);assert.equal(current.filter(x=>x.id===addon.id).length,1);assert.equal(addon.url,'https://jerry597640-droid.github.io/engineering-calculator-hub/aluminum-formwork/');if(original)assert.deepEqual(current.filter(x=>x.id!==addon.id),seed(original));
const personal={id:'formwork',name:'我的模板收藏',category:'自訂分類',url:'https://example.com/my-tool',description:'個人描述',code:'ME',favorite:true};
function run(saved){const dom=new JSDOM(html,{url:'https://example.test/',runScripts:'dangerously',beforeParse(w){w.structuredClone=structuredClone;w.matchMedia=()=>({matches:false,addEventListener(){}});if(saved)w.localStorage.setItem('engineering-calculator-hub.v1',JSON.stringify({version:1,tools:saved}));}});return dom;}
let a=run(),saved=JSON.parse(a.window.localStorage.getItem('engineering-calculator-hub.v1'));assert.equal(saved.tools.filter(t=>t.id===addon.id).length,1);assert.ok(a.window.document.body.textContent.includes('鋁模板結構檢核計算系統'));a.window.close();
let b=run([personal]),data=JSON.parse(b.window.localStorage.getItem('engineering-calculator-hub.v1'));assert.deepEqual(data.tools.find(t=>t.id==='formwork'),personal);assert.equal(data.tools.filter(t=>t.id===addon.id).length,1);const once=data.tools;b.window.close();let c=run(once),next=JSON.parse(c.window.localStorage.getItem('engineering-calculator-hub.v1'));assert.equal(next.tools.filter(t=>t.id===addon.id).length,1);assert.deepEqual(next.tools.find(t=>t.id==='formwork'),personal);c.window.close();console.log('Hub: catalog preserved, new link added once, custom name/URL/order/favorite retained.');

const old={...addon,name:"鋁模板設計檢核",description:"鋁模板柱牆梁板：固定端、不等跨及集中反力連動，148項參數說明、原書詳解、Word與單檔離線版。",favorite:true};
let d=run([personal,old]);const migrated=JSON.parse(d.window.localStorage.getItem('engineering-calculator-hub.v1')).tools;
assert.deepEqual(migrated.slice(0,2),[personal,{...addon,favorite:true}]);
assert.equal(migrated.filter(t=>t.id===addon.id).length,1);
d.window.close();
console.log('Hub: existing aluminum card updated in place; favorite retained.');

const previousDescription="柱、牆、小梁、大梁及樓版模板與支撐檢核，支援雙單位、受力圖、JSON 匯入／匯出及 A4 計算書。";
const savedAl={...addon,description:previousDescription,favorite:true};
const customAl={...addon,name:'我的鋁模板',description:'個人備註',favorite:true};
for(const [savedCard,expectedCard] of [[savedAl,{...addon,favorite:true}],[customAl,customAl]]){
 const session=run([personal,savedCard]);
 try {
  const list=JSON.parse(session.window.localStorage.getItem('engineering-calculator-hub.v1')).tools;
  assert.deepEqual(list.slice(0,2),[personal,expectedCard]);
  assert.equal(list.filter(t=>t.id===addon.id).length,1);
 } finally { session.window.close(); }
}
