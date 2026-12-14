import test from 'node:test';
import assert from 'node:assert/strict';
import {route} from './web-app.mjs';
const tools=[['rc-beam','RC 梁'],['src-beam','SRC 梁'],['rc-slab-shear','RC 樓版剪力'],['wind','建築風力'],['new-tool','新增工具']].map(([tool_id,name])=>({tool_id,name}));
async function index(query='',group='',rows=tools,view=''){
  const sub='00000000-0000-4000-8000-000000000001';
  const client={auth:{getClaims:async()=>({data:{claims:{sub}}})},from:name=>({select:()=>name==='ech_tools'?{order:async()=>({data:rows})}:{eq:()=>({maybeSingle:async()=>({data:{user_id:sub,status:'approved',role:'user'}})})}})};
  const res=await route(new Request('https://stage.example/?'+new URLSearchParams({q:query,group,view})),{client});
  assert.equal(res.status,200);
  return res.text();
}
const ids=html=>Array.from(html.matchAll(/href="\/tools\/([^/]+)\//g),m=>m[1]);
test('full-width RC, multiple terms and synonyms',async()=>assert.deepEqual(ids(await index('ＲＣ 樑')),['rc-beam']));
test('slab aliases',async()=>assert.deepEqual(ids(await index('樓板')),['rc-slab-shear']));
test('filter and keep search',async()=>assert.match(await index('風','rc'),/查看其他分類/));
test('hide missing grants and empty groups',async()=>assert.doesNotMatch(await index('wind','analysis',tools.slice(0,1)),/荷載與結構分析|\/tools\/wind/));
test('no grants',async()=>assert.match(await index('','',[]),/目前沒有可使用/));
test('escape query',async()=>assert.doesNotMatch(await index('<b>','other'),/<b>/));
test('new IDs and duplicates',async()=>assert.deepEqual(ids(await index('','other',tools.concat(tools))),['new-tool']));
test('list mode preserves keyword and group across display and clear actions',async()=>{
 const html=await index('RC','rc',tools,'list');
 assert.match(html,/data-view="list"/);
 assert.match(html,/name="view" value="list"/);
 assert.match(html,/href="\/\?q=RC&amp;group=rc">卡片/);
 assert.match(html,/href="\/\?group=rc&amp;view=list">清除搜尋/);
 assert.match(html,/href="\/\?q=RC&amp;view=list">移除分類/);
 assert.match(html,/href="\/\?view=list">清除全部條件/);
 assert.deepEqual(ids(html),['rc-beam','rc-slab-shear']);
});
test('unknown view falls back to cards without changing grants or CSP',async()=>{
 const html=await index('','',tools.slice(0,1),'unrecognized');
 assert.match(html,/data-view="cards"/);
 assert.deepEqual(ids(html),['rc-beam']);
 assert.doesNotMatch(html,/<script\b|onclick=/i);
});
test('new catalog IDs enter their groups only if returned by the access query',async()=>{
 const rows=tools.concat([{tool_id:'src-column-v1',name:'SRC 柱斷面設計'},{tool_id:'midas-gen-preprocessor',name:'MIDAS Gen 前處理'}]);
 assert.deepEqual(ids(await index('','rc',rows)),['rc-beam','rc-slab-shear','src-beam','src-column-v1']);
 assert.deepEqual(ids(await index('','utility',rows)),['midas-gen-preprocessor']);
 assert.deepEqual(ids(await index('MIDAS','utility',tools)),[]);
});
