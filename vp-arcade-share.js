/* Venomous Press Arcade — reusable, local-only score sharing. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VPArcadeShare = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function challengeURL(slug) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new TypeError('Invalid game slug');
    const url = new URL('https://venomouspress.com/pages/' + slug);
    url.searchParams.set('utm_source', 'arcade_share');
    url.searchParams.set('utm_medium', 'referral');
    url.searchParams.set('utm_campaign', slug.replace(/-/g, '_') + '_evergreen');
    url.searchParams.set('utm_content', 'score_challenge');
    return url.href;
  }
  function validateResult(result) {
    if (!result || !Number.isSafeInteger(result.score) || result.score < 0 ||
        !Number.isSafeInteger(result.level) || result.level < 1 ||
        typeof result.won !== 'boolean') throw new TypeError('Invalid finished run');
    return {score: result.score, level: result.level, won: result.won};
  }
  function scoreText(game, result) {
    const r = validateResult(result);
    return 'I scored ' + r.score.toLocaleString('en-US') + ' in ' + game.title +
      (r.won ? ' and beat the game!' : ' (level ' + r.level + ').') +
      ' Can you beat my score? Play free: ' + challengeURL(game.slug);
  }
  function drawCard(canvas, game, result) {
    const r = validateResult(result);
    canvas.width = 1200; canvas.height = 630;
    const c = canvas.getContext('2d');
    if (!c) throw new Error('Canvas unavailable');
    const bg = c.createLinearGradient(0, 0, 1200, 630);
    bg.addColorStop(0, '#071225'); bg.addColorStop(1, '#140926');
    c.fillStyle = bg; c.fillRect(0, 0, 1200, 630);
    c.strokeStyle = '#22e6e6'; c.lineWidth = 3; c.strokeRect(22, 22, 1156, 586);
    c.strokeStyle = '#184458'; c.lineWidth = 1;
    for (let x=40; x<1180; x+=40) { c.beginPath();c.moveTo(x,40);c.lineTo(x,590);c.stroke(); }
    for (let y=40; y<600; y+=40) { c.beginPath();c.moveTo(40,y);c.lineTo(1160,y);c.stroke(); }
    c.fillStyle='#0b1022'; c.fillRect(90,72,1020,486);
    c.textAlign='center'; c.textBaseline='middle';
    function text(str, y, size, color, maxWidth=1000) {
      c.font='bold '+size+'px monospace'; c.fillStyle=color; c.fillText(str,600,y,maxWidth);
    }
    text('VENOMOUS PRESS ARCADE', 105, 29, '#8fa9ba');
    text(game.title.toUpperCase(), 169, 64, '#24ffff');
    text(r.won ? 'VICTORY' : 'FINAL SCORE', 237, 30, '#ff63e6');
    text(r.score.toLocaleString('en-US'), 338, 118, '#fff');
    text(r.won ? 'GAME CLEARED' : 'LEVEL '+r.level, 425, 29, '#74f7a7');
    text('CAN YOU BEAT MY SCORE?', 484, 31, '#ffde75');
    text('venomouspress.com/pages/'+game.slug, 530, 24, '#d0e9f5');
    return canvas;
  }
  function mount(options) {
    const {root, game, onVisibilityChange=()=>{}, onReplay=()=>{}}=options;
    // Validate once at installation, before creating any controls.
    challengeURL(game.slug);
    if (!game.title || typeof game.title!=='string') throw new TypeError('Game title required');
    const doc=root.ownerDocument, win=doc.defaultView;
    let current=null;
    root.hidden=true;
    root.classList.add('vp-share-panel');
    const heading=doc.createElement('h2'); heading.textContent='Challenge a friend';
    const summary=doc.createElement('p'); summary.className='vp-share-summary';
    const actions=doc.createElement('div'); actions.className='vp-share-actions';
    const status=doc.createElement('p'); status.className='vp-share-status'; status.setAttribute('role','status');
    const manual=doc.createElement('textarea'); manual.readOnly=true; manual.hidden=true;
    manual.setAttribute('aria-label','Challenge text and link');
    function button(label, handler) {
      const b=doc.createElement('button'); b.type='button'; b.textContent=label;
      b.addEventListener('click', handler); actions.append(b); return b;
    }
    function link(label, href) {
      const a=doc.createElement('a'); a.textContent=label; a.href=href; a.target='_blank';
      a.rel='noopener noreferrer'; actions.append(a); return a;
    }
    function manualCopy(text) {
      manual.value=text; manual.hidden=false; manual.focus(); manual.select();
      status.textContent='Copy the selected challenge text manually.';
      onVisibilityChange(true);
    }
    async function copy() {
      if (!current) return;
      const run=current, text=scoreText(game,run);
      try {
        if (!win.navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await win.navigator.clipboard.writeText(text);
        if(current===run) status.textContent='Challenge copied.';
      } catch (_) { if(current===run) manualCopy(text); }
    }
    button('Replay',()=>onReplay());
    if (typeof win.navigator.share==='function') button('Share challenge',async ()=>{
      if(!current)return;
      const run=current, text=scoreText(game,run);
      try {await win.navigator.share({title:game.title+' — Score challenge',text});}
      catch(error) {if(error?.name!=='AbortError' && current===run) manualCopy(text);}
    });
    button('Copy challenge',copy);
    button('Download score card',()=>{
      if(!current)return;
      try {
        const canvas=drawCard(doc.createElement('canvas'),game,current);
        const a=doc.createElement('a');
        a.href=canvas.toDataURL('image/png');
        a.download=game.slug+'-score-'+current.score+'.png';
        // Synchronous user-gesture download, no network or external image assets.
        doc.body.append(a); a.click(); a.remove();
        status.textContent='Score card ready. If your browser blocks downloads, copy the challenge instead.';
      } catch (_) { status.textContent='Image download unavailable. You can still copy your challenge.'; }
    });
    link('Explore more games','https://venomouspress.com/pages/arcade');
    link('Watch The Lion of God trailer','https://venomouspress.com/pages/the-secret-origin-of-samael-trailer');
    root.append(heading,summary,actions,manual,status);
    return {
      show(result) {
        current=validateResult(result);
        summary.textContent='Score: '+current.score.toLocaleString('en-US')+' · '+(current.won?'Game cleared':'Level '+current.level);
        manual.hidden=true; manual.value=''; status.textContent=''; root.hidden=false;
        onVisibilityChange(true);
      },
      hide() {
        if(root.hidden)return;
        current=null; root.hidden=true; manual.hidden=true; manual.value='';status.textContent='';
        onVisibilityChange(false);
      }
    };
  }
  return {challengeURL, validateResult, scoreText, drawCard, mount};
});
