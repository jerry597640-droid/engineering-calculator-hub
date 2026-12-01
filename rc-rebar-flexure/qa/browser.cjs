/* Run with playwright-core and Chrome. All browser downloads stay in a temporary directory. */
const assert = require('node:assert/strict');
const fs = require('node:fs'), os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright-core');
(async()=>{
 const start=process.env.FLEX_ENTRY||pathToFileURL(path.resolve(__dirname,'../index.html')).href;
 const out=process.env.FLEX_OUTPUT||fs.mkdtempSync(path.join(os.tmpdir(),'flex-test-'));
 fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(start);await page.waitForSelector('#kpis .kpi');
 const tile=()=>page.locator('#kpis .kpi strong').first().innerText();
 const expectTile=async(v)=>assert.equal(await tile(),v);
 const field=async(sel,v)=>{const e=page.locator(sel);await e.fill(v);await e.press('Tab');};
 const tab=async(v)=>page.locator('[data-tab="'+v+'"]').click();
 const dl=async(selector,name)=>{const [download]=await Promise.all([page.waitForEvent('download',{timeout:15000}),page.locator(selector).click()]);await download.saveAs(path.join(out,name));return download.suggestedFilename();};
 await expectTile('584.05');
 if(start.startsWith('file:'))assert(await page.locator('#offlineLink').isHidden());
 for(const [i,v] of ['584.05','497.13','572.43','618.78','619.14'].entries()){await page.selectOption('#preset','p'+i);await expectTile(v);}
 await page.selectOption('#preset','p3');assert.match(await page.locator('#kpis').innerText(),/待補需求/);
 await page.locator('#group-reduction summary').click();await field('#p-eta','.60');await expectTile('572.47');await field('#p-eta','.625');await expectTile('584.05');await field('#p-eta','.70');
 await field('#p-mu','550');await page.selectOption('#direction','neg');assert.equal(await page.locator('#p-mu').inputValue(),'');
 await page.selectOption('#direction','pos');assert.equal(await page.locator('#p-mu').inputValue(),'550');
 await page.selectOption('#p-unit','si');assert.equal(await tile(),(618.7770342392245*9.80665).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}));await page.selectOption('#p-unit','grav');
 await page.locator('#canvas').scrollIntoViewIfNeeded();
 const points=async(x,y)=>page.locator('#canvas svg').evaluate((svg,[x,y])=>{const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return {x:p.x,y:p.y};},[x,y]);
 await page.click('[data-mode=P]');const pt=await points(195,264);await page.mouse.click(pt.x,pt.y);
 assert.equal(await page.locator('#barTable tbody tr').count(),24);
 await page.click('[data-mode=V]');const original=await tile();const dot=page.locator('#canvas [data-bar="24"] circle').first();
 await dot.scrollIntoViewIfNeeded();const box=await dot.boundingBox(),target=await points(206,212);
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(target.x,target.y,{steps:6});await page.mouse.up();
 assert.notEqual(await tile(),original);await page.locator('#canvas').focus();await page.keyboard.press('Delete');
 assert.equal(await page.locator('#barTable tbody tr').count(),23);await page.keyboard.press('Control+z');assert.equal(await page.locator('#barTable tbody tr').count(),24);
 await page.keyboard.press('Control+y');assert.equal(await page.locator('#barTable tbody tr').count(),23);
 await page.selectOption('#preset','p3');await page.locator('#group-generate summary').click();await page.click('#genPreview');assert(await page.locator('#genDialog').isVisible());await page.click('#applyGen');await expectTile('618.78');
 await tab('compare');await page.click('#capture');assert.equal(await page.locator('#caseTable tbody tr').count(),6);
 await page.click('[data-name="s0"]');await page.fill('#caseName','覆核方案');await page.fill('#caseNote','二次比較');await page.click('#applyName');assert.match(await page.locator('#caseTable').innerText(),/覆核方案/);
 await dl('#save','case.json');await page.locator('#jsonFile').setInputFiles(path.join(out,'case.json'));assert.equal(await tile(),'618.78');
 await tab('report');assert.match(await page.locator('#report').innerText(),/79|618.78/);
 assert((await dl('#wordBtn','report.docx')).endsWith('.docx'));await dl('#pngBtn','section.png');await dl('#svgBtn','section.svg');await dl('#htmlBtn','report.html');
 assert.equal(fs.readFileSync(path.join(out,'section.png')).subarray(1,4).toString(),'PNG');assert(fs.statSync(path.join(out,'report.docx')).size>10000);
 await page.emulateMedia({media:'print'});await page.pdf({path:path.join(out,'report.pdf'),preferCSSPageSize:true});await page.emulateMedia({media:'screen'});
 await tab('edit');await page.selectOption('#preset','slab');assert.match(await page.locator('#drawInfo').innerText(),/板帶/);await page.selectOption('#preset','p3');
 for(const width of [1920,1600,1366,1024,768,390]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+width);}
 await page.screenshot({path:path.join(out,'mobile.png')});await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(out,'desktop.png')});
 if(start.includes('standalone')){
  await page.click('#singleTest');assert.match(await page.locator('#testtitle').innerText(),/^(\d+) \/ \1 通過$/);
 }else{
  await page.goto(new URL('./tests.html',start).href);assert.match(await page.locator('#result').innerText(),/^(\d+) \/ \1 通過$/);
  await page.goto(new URL('../index.html',start).href);const appURL='https://jerry597640-droid.github.io/engineering-calculator-hub/rc-rebar-flexure/';
  const card=page.locator('a[href="'+appURL+'"]');assert.equal(await card.count(),1);
  await page.evaluate(()=>{const key='engineering-calculator-hub.v1',data=JSON.parse(localStorage.getItem(key));data.tools=data.tools.filter(t=>t.id!=='rc-rebar-flexure');data.tools.push({id:'local-test',name:'自訂保留',category:'構材分析設計',url:'https://example.org/custom',description:'測試',code:'TEST',favorite:true});localStorage.setItem(key,JSON.stringify(data));localStorage.removeItem(key+'.rc-rebar-flexure.v1');});
  await page.reload();assert.equal(await card.count(),1);assert.equal(await page.locator('a[href="https://example.org/custom"]').count(),1);
 }
 assert.deepEqual(errors,[]);console.log('PASS five presets, eta, direction, SI, pointer drag, undo/redo, generator, scenarios, JSON import/export, DOCX, SVG, PNG, report, A4 PDF and 6 viewports.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
