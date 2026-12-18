// Existing server: node tests/stress-scene.cjs
// Start a temporary server too: START_PORTFOLIO_SERVER=1 node tests/stress-scene.cjs
// Optional: VIEWPORT_WIDTH=1366 selects one size; SCREENSHOT_DIR sets the output directory.
// Browser-only probes are injected into the served HTML, never production code.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const base = process.env.PORTFOLIO_URL || 'http://127.0.0.1:8080';
const output = path.resolve(process.env.SCREENSHOT_DIR || 'artifacts/stress-scene');
fs.mkdirSync(output, { recursive: true });

const probe = `
window.__frameTimes = [];
window.__stressProbe = () => {
    const bone = model => {
        let found;
        model?.traverse(o => { if (!found && o.isBone && /wing/i.test(o.name)) found = o; });
        if (!found) model?.traverse(o => { if (!found && o.isBone) found = o; });
        return found?.quaternion.toArray();
    };
    const h = PhoenixModule?.HEAP32, ptr = PhoenixModule?._watersim_get_fish_buffer() / 4;
    return {
        ready: !!particlePoints && fishSprites.length === 256,
        phoenixLoaded: !!phoenixModel, clip: phoenixClip?.name,
        clones: clones.length, mixers: mixers.length,
        pathCount: PhoenixModule?._phoenixsim_get_count(),
        pathStride: PhoenixModule?._phoenixsim_get_stride(),
        pathMemoryBytes: PhoenixModule?.HEAPF32.buffer.byteLength,
        fishCount: currentFish, visible: fishSprites.filter(f => f.visible).length,
        particles: Module?._portfoliofx_get_particle_count(),
        drawCount: particlePoints?.geometry.drawRange.count,
        sceneChildren: scene.children.length,
        textures: renderer.info.memory.textures,
        geometries: renderer.info.memory.geometries,
        atlasImages: new Set(fishSprites.map(f => f.material.map.image)).size,
        atlasTextures: new Set(fishSprites.map(f => f.material.map)).size,
        atlasSize: fishSprites[0] && [fishSprites[0].material.map.image.width, fishSprites[0].material.map.image.height],
        variants: fishSprites.map(f => f.userData.variant),
        frames: window.__frameTimes.slice(),
        displayedAt: window.__displayFrame,
        metrics: Object.fromEntries(Object.entries(readings).map(([id,node]) => [id,parseFloat(node.textContent)])),
        elapsed, basePosition: phoenixModel?.position.toArray(), bone: bone(phoenixModel),
        cloneBones: clones.map(c => bone(c.model)),
        clonePositions: clones.map(c => c.model.position.toArray()),
        fish: fishSprites.slice(0,currentFish).map((f,i) => ({
            x: h[ptr+i*4]/65536, y: h[ptr+i*4+1]/65536,
            face: Math.sign(h[ptr+i*4+3]),
            variant: f.userData.variant
        })),
        cameraAspect: camera.aspect, canvasSize: [threeCanvas.width, threeCanvas.height],
        fishLayer: fishSprites[0]?.layers.mask, particleLayer: particlePoints?.layers.mask,
        phoenixLayer: phoenixModel?.layers.mask,
        gpu: (() => { const gl=renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER); })()
    };
};
`;

function checkMetrics(snapshot) {
    const data = snapshot.metrics;
    // The first rAF has no real interval. Recompute the published window from independent timestamps.
    const end = snapshot.displayedAt;
    const frames = snapshot.frames.slice(Math.max(1, end - 120), end);
    const latest = frames.at(-1);
    const sorted = frames.sort((a,b) => a-b);
    const mean = sorted.reduce((sum,x) => sum+x,0) / sorted.length;
    for (const [id,expected] of Object.entries({
        'frame-ms': latest, 'avg-frame': mean, fps: 1000/mean,
        'p95-frame': sorted[Math.ceil(.95*sorted.length)-1],
        'p99-frame': sorted[Math.ceil(.99*sorted.length)-1], 'worst-frame': sorted.at(-1)
    })) assert.equal(data[id], Number(expected.toFixed(1)), id);
    assert.ok(data['wasm-ms'] >= 0 && data['render-ms'] >= 0);
    assert.equal(data.entities,snapshot.drawCount + snapshot.visible + snapshot.pathCount);
}

(async () => {
    let server;
    if (process.env.START_PORTFOLIO_SERVER === '1') {
        server = spawn('python3', ['-m', 'http.server', '8080', '--bind', '127.0.0.1', '--directory', 'web'], {stdio:'ignore'});
        for (let attempt=0;attempt<30;attempt++) {
            try { const response=await fetch(base + '/telemetry-dashboard.html'); if(response.ok) break; } catch {}
            await new Promise(resolve=>setTimeout(resolve,100));
        }
    }
    let browser;
    const report = { base, viewports: [], errors: [], warnings: [], failedRequests: [], badResponses: [] };
    try {
        for (const viewport of [{width:1920,height:1080},{width:1366,height:768},{width:1024,height:768}].filter(v => !process.env.VIEWPORT_WIDTH || v.width === Number(process.env.VIEWPORT_WIDTH))) {
            browser = await chromium.launch({headless:true, channel:'chromium'});
            const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
            const page = await context.newPage();
            page.setDefaultTimeout(60000);
            const loaded = [];
            page.on('console', msg => {
                if (msg.type() === 'error') report.errors.push(msg.text());
                if (msg.type() === 'warning') report.warnings.push(msg.text());
            });
            page.on('pageerror', e => report.errors.push(e.message));
            page.on('crash', () => report.errors.push('Chromium page crashed'));
            page.on('requestfailed', r => report.failedRequests.push({url:r.url(),failure:r.failure()}));
            page.on('response', r => {
                if (r.status() >= 400) report.badResponses.push({url:r.url(),status:r.status()});
                if (/background\/|phoenix_bird|portfolio.wasm/.test(r.url())) loaded.push({url:r.url(),status:r.status()});
            });
            await page.route('**/telemetry-dashboard.html', async route => {
                const response = await route.fetch();
                let html = await response.text();
                html = html.replace('        init().catch', probe + '\n        init().catch');
                html = html.replace('            lastTime = now;',
                    '            window.__frameTimes.push(frameMs);\n            lastTime = now;');
                html = html.replace('            lastRefresh = now;',
                    '            window.__displayFrame = window.__frameTimes.length;\n            lastRefresh = now;');
                await route.fulfill({response, body:html});
            });
            await page.goto(base + '/telemetry-dashboard.html', {waitUntil:'networkidle'});
            await page.waitForFunction(() => window.__stressProbe?.().ready && window.__stressProbe().phoenixLoaded);
            await page.waitForTimeout(3500);
            const size = `${viewport.width}x${viewport.height}`;
            const shot = async name => { console.log(`${size}: screenshot ${name}`); return page.screenshot({path:path.join(output, `${size}-${name}.png`),timeout:120000}); };
            const snapshot = () => page.evaluate(() => window.__stressProbe());
            const initial = await snapshot();
            checkMetrics(initial);
            assert.equal(initial.fishCount,60); assert.equal(initial.visible,60);
            assert.equal(initial.mixers,1); assert.equal(initial.clones,0);
            assert.equal(initial.pathCount,1); assert.equal(initial.pathStride,8);
            assert.equal(initial.pathMemoryBytes,1048576);
            assert.ok(initial.particles > 0); assert.equal(initial.particles,initial.drawCount);
            assert.equal(initial.atlasImages,1); assert.equal(initial.atlasTextures,1);
            assert.deepEqual(initial.atlasSize,[1774,887]);
            assert.equal(new Set(initial.variants).size,40);
            assert.ok(initial.variants.every(v => Number.isInteger(v) && v>=0 && v<40));
            assert.ok(initial.fish.every(f => f.face === 1));
            assert.equal(initial.fishLayer,2);assert.equal(initial.particleLayer,4);assert.equal(initial.phoenixLayer,1);
            const layout = await page.evaluate(() => {
                const box = document.querySelector('#canvas-container').getBoundingClientRect();
                const panel = document.querySelector('#ui').getBoundingClientRect();
                const style = getComputedStyle(document.querySelector('#canvas-container'));
                return {scene:[box.width,box.height],panel:{x:panel.x,y:panel.y,width:panel.width,right:panel.right,bottom:panel.bottom},background:style.backgroundImage,cover:style.backgroundSize,overflow:document.documentElement.scrollWidth>innerWidth};
            });
            assert.deepEqual(layout.scene,[viewport.width,viewport.height]);
            assert.equal(layout.cover,'cover'); assert.match(layout.background,/background_benchmark.png/);
            assert.ok(layout.panel.width < viewport.width*.26); assert.ok(layout.panel.bottom <= viewport.height);
            assert.equal(layout.overflow,false);
            // Decode both assets in the actual browser, through the HTTP server.
            assert.deepEqual(await page.evaluate(async () => {
                return Promise.all(['background/background_benchmark.png','background/fish_sprites.png'].map(async src => {
                    const image = new Image();image.src=src;await image.decode();return [image.naturalWidth,image.naturalHeight];
                }));
            }),[[1763,892],[1774,887]]);
            await shot('initial');
            const spawned = await page.evaluate(() => {
                document.querySelector('#add-sprites').click();
                return window.__stressProbe().fish.slice(60);
            });
            assert.equal(spawned.length,25);
            assert.ok(spawned.every(f => f.x <= -100 && f.face === 1));
            assert.equal(await page.locator('#f-count').innerText(),'85');
            assert.equal((await snapshot()).visible,85);
            await page.waitForTimeout(2000); await shot('added-fish');
            await page.locator('#remove-sprites').click();
            assert.equal(await page.locator('#f-count').innerText(),'60');
            assert.equal((await snapshot()).visible,60);
            for(let i=0;i<3;i++) await page.locator('#add-phoenix').click();
            assert.equal(await page.locator('#phoenix-count').innerText(),'3');
            const clonesBefore = await snapshot();
            assert.equal(clonesBefore.mixers,4); assert.equal(clonesBefore.pathCount,4);
            await page.waitForTimeout(2500);await shot('phoenix-clones');
            const clonesAfter = await snapshot();
            assert.notDeepEqual(clonesBefore.clonePositions,clonesAfter.clonePositions);
            assert.notDeepEqual(clonesBefore.cloneBones,clonesAfter.cloneBones);
            assert.notDeepEqual(initial.basePosition,clonesAfter.basePosition);
            assert.notDeepEqual(initial.bone,clonesAfter.bone);
            // Check actual motion as well as the selected facing material, excluding wraps.
            const motionBefore = await snapshot();
            await page.waitForTimeout(600);
            const motionAfter = await snapshot();
            const moved = motionBefore.fish.map((f,i)=>({dx:motionAfter.fish[i].x-f.x,face:motionAfter.fish[i].face})).filter(f=>Math.abs(f.dx)>.001 && Math.abs(f.dx)<85);
            assert.ok(moved.length>20);assert.ok(moved.every(f=>Math.sign(f.dx)===f.face),'fish facing must match actual WASM displacement');
            await page.locator('#remove-phoenix').click();
            const removed = await snapshot();
            assert.equal(removed.clones,2);assert.equal(removed.mixers,3);assert.equal(removed.pathCount,3);
            assert.equal(removed.sceneChildren,clonesAfter.sceneChildren-1);
            await page.locator('#bench-btn').click();
            await page.waitForFunction(()=>document.querySelector('#bench-result').textContent.startsWith('Ops:'));
            const result = await page.locator('#bench-result').innerText();
            assert.ok(Number(result.split(':')[1])>200000);
            await shot('benchmark-result');
            const trials=[];
            for (const target of [{fish:110,clones:4},{fish:210,clones:8},{fish:256,clones:12}]) {
                let current=await snapshot();
                await page.evaluate(({fishClicks, cloneClicks}) => {
                    for (let i = 0; i < fishClicks; i++) document.querySelector('#add-sprites').click();
                    for (let i = 0; i < cloneClicks; i++) document.querySelector('#add-phoenix').click();
                }, {fishClicks: Math.ceil((target.fish-current.fishCount)/25), cloneClicks: target.clones-current.clones});
                current=await snapshot();
                assert.equal(current.fishCount,target.fish);
                assert.equal(current.clones,target.clones);
                const start=current.frames.length;
                const clickStart=Date.now();
                await page.waitForTimeout(3500);
                current=await snapshot();
                checkMetrics(current);
                console.log(`${size}: stress ${current.fishCount} fish / ${current.clones} clones`);
                const frames=current.frames.slice(start);
                assert.ok(frames.length>=2,'main loop must continue at stress load');
                assert.equal(current.visible,current.fishCount);
                assert.equal(current.mixers,current.clones+1);
                assert.equal(current.pathCount,current.clones+1);
                assert.equal(current.particles,initial.particles);
                assert.equal(current.drawCount,initial.particles);
                const avg=frames.reduce((a,b)=>a+b,0)/frames.length;
                trials.push({fish:current.fishCount,clones:current.clones,frames:frames.length,averageFrameMs:+avg.toFixed(1),actualFps:+(1000/avg).toFixed(1),maxFrameMs:+Math.max(...frames).toFixed(1),displayFps:await page.locator('#fps').innerText(),wallMs:Date.now()-clickStart});
            }
            await shot('stress-256-fish-12-clones');
            // Repeated removal leaves no extra models/mixers or DOM nodes.
            const removeStart=Date.now();
            await page.evaluate(() => {
                for(let i=0;i<12;i++) document.querySelector('#remove-phoenix').click();
                for(let i=0;i<11;i++) document.querySelector('#remove-sprites').click();
            });
            const empty=await snapshot();
            assert.equal(empty.clones,0);assert.equal(empty.mixers,1);assert.equal(empty.pathCount,1);assert.equal(empty.fishCount,0);
            assert.equal(empty.visible,0);assert.equal(empty.sceneChildren,initial.sceneChildren);
            assert.equal(empty.textures,initial.textures,'clone-owned bone textures must be released');
            await page.locator('#remove-phoenix').click(); // no underflow
            await page.locator('#add-sprites').click();
            assert.equal((await snapshot()).visible,25);
            assert.deepEqual((await snapshot()).variants,initial.variants);
            const removalMs=Date.now()-removeStart;
            // Resize the same running scene, not just fresh-page dimensions.
            await page.setViewportSize({width:1100,height:720});
            await page.waitForTimeout(1000);
            const resized=await snapshot();
            assert.ok(Math.abs(resized.cameraAspect-1100/720)<.001);
            assert.deepEqual(resized.canvasSize,[1100,720]);
            report.viewports.push({viewport,layout,loaded,result,initialMetrics:initial.metrics,initialParticles:initial.particles,initialFrameMs:initial.frames.slice(-10),trials,removalMs,gpu:initial.gpu,textureCount:initial.textures,finalTextureCount:empty.textures});
            console.log(JSON.stringify(report.viewports.at(-1)));
            await browser.close();
            browser = null;
        }
        assert.deepEqual(report.errors,[]);assert.deepEqual(report.failedRequests,[]);assert.deepEqual(report.badResponses,[]);
    } finally {
        fs.writeFileSync(path.join(output,`${process.env.VIEWPORT_WIDTH || 'all'}-report.json`),JSON.stringify(report,null,2));
        await browser?.close();
        server?.kill();
    }
})().catch(error => {console.error(error);process.exitCode=1;});
