const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.PORTFOLIO_URL || 'http://127.0.0.1:8081';
const output=path.resolve('artifacts/stress-scene/pathing');fs.mkdirSync(output,{recursive:true});
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chromium'});
 const errors=[],failed=[];const result={errors,failed};
 try {
  const page=await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1});
  page.setDefaultTimeout(60000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('requestfailed',r=>failed.push(r.url()));
  await page.route('**/telemetry-dashboard.html',async route=>{
   const response=await route.fetch();let html=await response.text();
   html=html.replace('        init().catch',`window.__pathProbe=()=>({
    ready:!!PhoenixModule && !!phoenixModel && !!particlePoints,
    count:PhoenixModule?._phoenixsim_get_count(), clones:clones.length,mixers:mixers.length,
    models:Array.from(phoenixEntities.values()).map(m=>({position:m.position.toArray(),rotation:m.rotation.toArray(),scale:m.scale.x})),
    records:PhoenixModule && Array.from(PhoenixModule.HEAPF32.subarray(PhoenixModule._phoenixsim_get_render_ptr()/4,PhoenixModule._phoenixsim_get_render_ptr()/4+PhoenixModule._phoenixsim_get_count()*8)),
    textures:renderer.info.memory.textures, memory:PhoenixModule?.HEAPF32.buffer.byteLength
   });\n        init().catch`);
   await route.fulfill({response,body:html});
  });
  await page.goto(base+'/telemetry-dashboard.html',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__pathProbe?.().ready);
  await page.waitForTimeout(2000);
  for(let i=0;i<2;i++)await page.locator('#add-phoenix').click();
  await page.waitForTimeout(1000);
  const snapshot=()=>page.evaluate(()=>window.__pathProbe());
  const before=await snapshot();assert.equal(before.count,3);
  await page.screenshot({path:path.join(output,'phoenix-before.png'),timeout:120000});
  await page.waitForTimeout(6500);
  const after=await snapshot();
  await page.screenshot({path:path.join(output,'phoenix-after.png'),timeout:120000});
  assert.equal(after.count,3);assert.equal(after.mixers,3);assert.equal(after.memory,1048576);
  result.travel=before.models.map((m,i)=>Math.hypot(after.models[i].position[0]-m.position[0],after.models[i].position[1]-m.position[1]));
  assert.ok(result.travel.every(d=>d>.4),'Every Phoenix should visibly travel rather than bob in place');
  const deltas=before.models.map((m,i)=>after.models[i].position.map((x,j)=>x-m.position[j]));
  assert.ok(Math.hypot(deltas[0][0]-deltas[1][0],deltas[0][1]-deltas[1][1])>.1,'Phoenix paths must be independent');
  for(let i=0;i<after.count;i++)for(let j=0;j<3;j++)assert.ok(Math.abs(after.models[i].position[j]-after.records[i*8+j])<.001);
  await page.locator('#remove-phoenix').click();await page.locator('#remove-phoenix').click();
  await page.waitForTimeout(1000);const removed=await snapshot();assert.equal(removed.count,1);assert.equal(removed.mixers,1);
  result.before=before.models;result.after=after.models;
  await page.close();
  const main=await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1});
  main.on('pageerror',e=>errors.push(e.message));main.on('requestfailed',r=>failed.push(r.url()));
  await main.goto(base+'/',{waitUntil:'networkidle'});await main.waitForTimeout(7000);
  assert.ok(await main.locator('body').evaluate(e=>e.classList.contains('ocean-page')));
  result.mainBackground=await main.locator('body').evaluate(e=>getComputedStyle(e,'::before').backgroundImage);
  assert.match(result.mainBackground,/background_benchmark.png/);
  await main.screenshot({path:path.join(output,'portfolio-light.png'),timeout:60000});
  await main.locator('#theme').click();await main.waitForTimeout(500);
  await main.screenshot({path:path.join(output,'portfolio-dark.png'),timeout:60000});
  await main.setViewportSize({width:390,height:844});await main.waitForTimeout(500);
  await main.screenshot({path:path.join(output,'portfolio-mobile.png'),timeout:60000});
  result.mobileOverflow=await main.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  assert.equal(result.mobileOverflow,false);
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
  console.log(JSON.stringify(result));
 }finally{fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(result,null,2));await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
