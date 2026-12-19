// Browser integration tests; requires Playwright and installed Chromium.
// Test-only fixture injects a finished-run hook into the served HTML; no production hooks.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const original = fs.readFileSync(path.join(root,'index.html'),'utf8');
const init = '// Init\nloadHiScore();';
assert.ok(original.includes(init), 'test-only fixture hook must match game initialization');
const html = original.replace(init,'// Init\nwindow.testFinish=(s,l,w)=>{score=s;currentLevel=l;gameState=w?"VICTORY":"GAME_OVER";saveHiScore();};\nwindow.testState=()=>gameState;\nloadHiScore();');
const artifacts = fs.mkdtempSync(path.join(os.tmpdir(),'vp-share-'));
const server=http.createServer((req,res)=>{
  const file=new URL(req.url,'http://localhost').pathname;
  if(file==='/'){res.setHeader('Content-Type','text/html');return res.end(html);}
  if(file==='/embed'){
    res.setHeader('Content-Type','text/html');
    return res.end('<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}iframe{width:100vw;height:100vh;border:0}</style><iframe sandbox="allow-scripts allow-same-origin allow-downloads allow-popups allow-popups-to-escape-sandbox" src="http://127.0.0.1:'+server.address().port+'/"></iframe>');
  }
  if(['/vp-arcade-share.js','/vp-arcade-share.css'].includes(file)){
    res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':'text/css');
    return res.end(fs.readFileSync(path.join(root,path.basename(file))));
  }
  // Serve actual soundtrack to avoid decode errors during gameplay.
  if(/^\/audio\/(?:title|combat|boss)\.mp3$/.test(file)){
    res.setHeader('Content-Type','audio/mpeg');
    return fs.createReadStream(path.join(root,file.slice(1))).pipe(res);
  }
  res.statusCode=404;res.end();
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  let browser;
  try{
    browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
    const url='http://127.0.0.1:'+server.address().port;
    for(const [name,options,embedded] of [
      ['desktop',{viewport:{width:1100,height:800}},false],
      ['mobile',{viewport:{width:375,height:667},hasTouch:true,isMobile:true},false],
      ['embedded',{viewport:{width:375,height:667},hasTouch:true,isMobile:true},true]
    ]){
      const ctx=await browser.newContext({...options,acceptDownloads:true});
      const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e)));
      await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(Error('blocked'))}}));
      await page.goto(embedded?'http://localhost:'+server.address().port+'/embed':url);
      const game=embedded?await page.waitForEvent('framenavigated',{predicate:f=>f.url()===url+'/',timeout:1000}).catch(()=>page.frames().find(f=>f.url()===url+'/')):page;
      assert.ok(game,'game frame loaded');
      const panel=game.locator('#vp-results');
      await game.locator('#c').waitFor({state:'visible'});
      await game.waitForFunction(()=>typeof window.testState==='function');
      assert.equal(await panel.isVisible(),false);
      if(options.hasTouch)await game.locator('#c').tap();else await game.locator('#c').click();
      assert.equal(await game.evaluate(()=>window.testState()),'PLAYING');
      await game.evaluate(()=>window.testFinish(12345,7,false));
      await panel.waitFor({state:'visible'});
      assert.match(await panel.innerText(),/12,345 · Level 7/);
      assert.equal(await panel.getByRole('button',{name:'Copy challenge'}).count(),1);
      await panel.getByRole('button',{name:'Copy challenge'}).click();
      const manual=panel.getByRole('textbox');await manual.waitFor({state:'visible'});
      assert.match(await manual.inputValue(),/12,345.*utm_source=arcade_share/);
      const d=page.waitForEvent('download');await panel.getByRole('button',{name:'Download score card'}).click();
      const file=await d;assert.equal(file.suggestedFilename(),'ascii-invaders-score-12345.png');
      const saved=path.join(artifacts,name+'-card.png');await file.saveAs(saved);
      const png=fs.readFileSync(saved);
      assert.equal(png.readUInt32BE(16),1200);assert.equal(png.readUInt32BE(20),630);
      await page.screenshot({path:path.join(artifacts,name+'-result.png'),fullPage:true});
      if(options.hasTouch)await panel.getByRole('button',{name:'Replay'}).tap();
      else {await panel.getByRole('button',{name:'Replay'}).focus();await page.keyboard.press('Enter');}
      await panel.waitFor({state:'hidden'});assert.equal(await game.evaluate(()=>window.testState()),'PLAYING');
      await game.evaluate(()=>window.testFinish(99999,201,true));await panel.waitFor({state:'visible'});
      assert.match(await panel.innerText(),/99,999 · Game cleared/);
      assert.equal(await game.evaluate(()=>localStorage.getItem('ascii_invaders_hi')),'99999');
      assert.deepEqual(errors,[]);
      await ctx.close();console.log(name+' integration passed');
    }
    console.log('PNG and screenshot artifacts: '+artifacts);
  } finally {if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
