const {test}=require('node:test');
const assert=require('node:assert/strict');
const api=require('./vp-arcade-share.js');
const game={title:'ASCII Invaders',slug:'ascii-invaders'};
const result={score:12345,level:7,won:false};
function fixture(clipboard) {
  const clicks=[], actions=[], drawn=[];
  const canvasContext={createLinearGradient:()=>({addColorStop(){}}),fillRect(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText:(...a)=>drawn.push(a)};
  const doc={defaultView:{navigator:{clipboard}},createElement(tag){
    const node={tag,ownerDocument:doc,hidden:false,textContent:'',value:'',children:[],classList:{add(){}},
      append(...children){this.children.push(...children)},
      setAttribute(){},
      addEventListener(name,fn){this[name+'Handler']=fn},
      focus(){},select(){this.selected=true},
      click(){clicks.push(this);return this.clickHandler?.()},
      remove(){},getContext:()=>canvasContext,toDataURL:()=> 'data:image/png;base64,AAAA'
    };
    return node;
  }};
  doc.body=doc.createElement('body');
  const root=doc.createElement('section');
  const mount=api.mount({root,game,onReplay:()=>actions.push('replay'),onVisibilityChange:v=>actions.push(v)});
  return {root,mount,clicks,actions,drawn,find:label=>root.children[2].children.find(c=>c.textContent===label),manual:root.children[3],status:root.children[4]};
}
test('validates completed score and builds a public challenge URL without player data',()=>{
  assert.equal(new URL(api.challengeURL(game.slug)).pathname,'/pages/ascii-invaders');
  assert.equal(new URL(api.challengeURL(game.slug)).searchParams.get('utm_content'),'score_challenge');
  assert.match(api.scoreText(game,result),/12,345.*level 7/);
  assert.match(api.scoreText(game,{score:100,level:200,won:true}),/beat the game/);
  for(const value of [-1,1.5,Infinity,NaN])assert.throws(()=>api.validateResult({...result,score:value}));
  assert.throws(()=>api.challengeURL('../oops'));
});
test('card contains final score, challenge and correct dimensions',()=>{
  const f=fixture();const canvas=f.root.ownerDocument.createElement('canvas');
  api.drawCard(canvas,game,result);
  assert.equal(canvas.width,1200);assert.equal(canvas.height,630);
  assert.ok(f.drawn.some(([s])=>s==='12,345'));
  assert.ok(f.drawn.some(([s])=>s==='LEVEL 7'));
  assert.ok(f.drawn.some(([s])=>s==='venomouspress.com/pages/ascii-invaders'));
});
test('panel hides until result, copy failure selects manual text, download creates PNG, replay clears',async()=>{
  const f=fixture({writeText:async()=>{throw Error('permission denied')}});
  assert.equal(f.root.hidden,true);f.mount.show(result);
  assert.equal(f.root.hidden,false);assert.match(f.root.children[1].textContent,/12,345 · Level 7/);
  await f.find('Copy challenge').click();
  assert.equal(f.manual.hidden,false);assert.equal(f.manual.selected,true);
  assert.match(f.manual.value,/utm_source=arcade_share/);
  f.find('Download score card').click();
  const download=f.clicks.find(c=>c.download);assert.equal(download.download,'ascii-invaders-score-12345.png');
  f.find('Replay').click();assert.ok(f.actions.includes('replay'));
  f.mount.hide();assert.equal(f.root.hidden,true);assert.equal(f.manual.value,'');
  f.mount.show({score:99999,level:200,won:true});
  assert.match(f.root.children[1].textContent,/99,999 · Game cleared/);
  assert.equal(f.manual.hidden,true);
});
test('successful copy writes challenge text; stale async copy cannot update a later run',async()=>{
  let release, actual;
  const f=fixture({writeText:text=>{actual=text;return new Promise(r=>release=r)}});
  f.mount.show(result);const pending=f.find('Copy challenge').click();
  f.mount.hide();f.mount.show({score:30,level:1,won:false});
  release();await pending;assert.match(actual,/12,345/);assert.equal(f.status.textContent,'');
});
