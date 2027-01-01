/* 积木造影社 game controller. Classic script, loaded after scene and data. */
(function () {
  'use strict';
  var E = window.ShadowEngine, LEVELS = window.ShadowLevels.levels, Scene = window.Scene;
  function $(id) { return document.getElementById(id); }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  let heldDelete=false, overhead=false, turnFrame=0, hover=null, press=null;
  const erasing=()=>!!(heldDelete||app.erasing);
  function clearFocus(){hover=null;press=null;$('targetInfo').hidden=true;}
  function stopTurn(){
    cancelAnimationFrame(turnFrame);turnFrame=0;board.classList.remove('turning');
  }
  function mapPiece(p) {
    return { type: p.type === 'corner' ? 'L' : p.type, cells: E.pieceCells(p), high: [[1, 0], [0, 1], [-1, 0], [0, -1]][p.rot || 0] };
  }
  var board = $('board'), msg = $('message'), msgText = msg.querySelector('.message-text');
  var matchPill = document.querySelector('.match-pill');
  var pieceBtns = Array.prototype.slice.call(document.querySelectorAll('.piece'));
  var projHosts = { front: $('frontGrid'), right: $('rightGrid'), top: $('topGrid') };
  var projStatus = { front: $('frontStatus'), right: $('rightStatus'), top: $('topStatus') };
  var projNames = { front: '正面投影', right: '右面投影', top: '上面投影' };
  var STORE_KEY = 'shadow-workshop-progress-v1';
  var app = {
    mode: 'play', view: 0, selType: 'cube', selId: null, hint: null, modal: null,
    levels: {}, sound: true, lastSound: 0, storageOk: true,
    play: { levelIndex: 0, state: E.createState([]), hist: [], pos: 0 },
    free: { state: E.createState([]), hist: [], pos: 0, challenge: null, solved: null }
  };

  function now() { return Date.now(); }
  function store() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (err) { app.storageOk = false; return null; }
  }
  function save() { flushStore(); }
  function dirty(h) {
    return !!(h.challenge || (h.hist && h.pos > 0));
  }

  /* ---------- WebAudio (lazy, no external files) ---------- */
  var actx = null;
  function tone(freqs, dur, kind) {
    if (!app.sound) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!actx) actx = new AC();
      if (actx.state === 'suspended') actx.resume();
      var t = actx.currentTime, i;
      for (i = 0; i < freqs.length; i++) {
        var o = actx.createOscillator(), g = actx.createGain(), at = t + i * dur * 0.55;
        o.type = kind || 'sine'; o.frequency.value = freqs[i];
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.07, at + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        o.connect(g); g.connect(actx.destination); o.start(at); o.stop(at + dur + 0.03);
      }
    } catch (err) {}
  }
  function sfx(kind) {
    var t = now(); if (t - app.lastSound < 40) return; app.lastSound = t;
    if (kind === 'place') tone([440, 660], 0.12, 'triangle');
    else if (kind === 'remove') tone([520, 330], 0.12, 'triangle');
    else if (kind === 'bad') tone([200, 160], 0.14, 'sawtooth');
    else if (kind === 'win') tone([523, 659, 784, 1047], 0.26, 'triangle');
    else if (kind === 'select') tone([700], 0.05, 'sine');
    else tone([600], 0.07, 'triangle');
  }

  /* ---------- state helpers ---------- */
  function cur() { return app.mode === 'free' ? app.free : app.play; }
  function level() { return LEVELS[app.play.levelIndex] || LEVELS[0]; }

  function pushHistory(h, label) {
    h.hist = h.hist.slice(0, h.pos + 1);
    h.hist.push({ state: E.cloneState(h.state), label: label || '' });
    if (h.hist.length > 80) h.hist.shift();
    h.pos = h.hist.length - 1;
  }

  function restore(h, idx) {
    if (idx < 0 || idx >= h.hist.length) return false;
    h.pos = idx;
    h.state = E.cloneState(h.hist[idx].state);
    return true;
  }
  function flushStore() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        v: 1, levels: app.levels, sound: app.sound, play: app.play, free: app.free, mode:app.mode
      }));
      app.storageOk=true;
    } catch {app.storageOk=false;}
  }
  
  /* ---------- projections (SVG masks: matched solid, missing dashed, extra hatched) ---------- */
  const TRI = ['0,10 10,10 5,5','10,10 10,0 5,5','10,0 0,0 5,5','0,0 0,10 5,5'];
  function maskSvg(mask, mode) {
    const whole={15:'0,0 10,0 10,10 0,10',3:'0,10 10,10 10,0',9:'0,0 0,10 10,10',6:'0,0 10,0 10,10',12:'0,0 10,0 0,10'};
    const parts=whole[mask]?[whole[mask]]:TRI.filter((_,i)=>mask&(1<<i));
    const style=mode==='missing'?'fill="#e1efff" stroke="#3c7cce" stroke-width=".62" stroke-dasharray="1.45 1"':mode==='extra'?'fill="url(#extraHatch)" stroke="#e36652" stroke-width=".3"':'fill="#5199e9" stroke="#e6f5ff" stroke-width=".33"';
    return parts.map(pts=>'<polygon points="'+pts+'" '+style+' stroke-linejoin="round"/>').join('');
  }
  var gridId = 0;
  function drawGrid(host, actual, target, mode) {
    var seed = 'eh' + (gridId++);
    var html = '<svg viewBox="-1 -1 34 34" aria-hidden="true">' +
      '<defs><pattern id="' + seed + '" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="#ffb7ad"/><rect width="1.5" height="4" fill="#f27e6f"/></pattern></defs>' +
      '<rect x="0" y="0" width="32" height="32" rx="3" fill="#f4f8fc" stroke="#e8f0f8"/>';
    for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) {
      var i = r * 4 + c, a = actual.masks[i] || 0, t = target ? (target.masks[i] || 0) : 0;
      html += '<g transform="translate(' + (c * 8) + ',' + (r * 8) + ')">' +
        '<rect width="8" height="8" fill="#fbfdff" stroke="#dbe7f3" stroke-width="0.45"/>' +
        '<g transform="scale(.8)">';
      if (mode === 'compare') {
        html += maskSvg(a & t, 'matched');
        html += maskSvg(t & ~a, 'missing');
        html += maskSvg(a & ~t, 'extra');
      } else if (mode === 'actual') html += maskSvg(a, 'actual');
      else html += maskSvg(t, 'target');
      html += '</g></g>';
    }
    html += '</svg>';
    host.innerHTML = html.replace(/url\(#extraHatch\)/g, 'url(#' + seed + ')');
  }
  function renderProjections() {
    const h=cur(), goal=app.mode==='play'?level().target:h.challenge?.target;
    const actual=E.orient(E.projections(h.state),app.view);
    const target=goal&&E.orient(goal,app.view);
    let n=0;
    E.VIEWS.forEach((key,index)=>{
      const host=projHosts[key], st=projStatus[key], dir=(app.view+index)%4;
      const label=index===2?'俯视':Scene.sides[dir];
      host.parentNode.querySelector('.dir-name').textContent=label;
      host.parentNode.querySelector('.dot').style.background=index===2?'#31ad82':Scene.tints[dir];
      host.setAttribute('aria-label',label+'投影');
      drawGrid(host,actual[key],target?.[key],goal?'compare':'actual');
      if(!goal){st.textContent='实时投影';st.className='proj-status';return;}
      const diff=E.compareProjections(actual[key],target[key]);
      if(diff.equal)n++;
      st.textContent=diff.equal?'吻合':diff.extra.length?'有多余':'还差一点';
      st.className='proj-status '+(diff.equal?'ok':diff.extra.length?'warn':'');
    });
    if (app.mode === 'play') {
      matchPill.querySelector('strong').textContent = n + ' / 3';
    } else if (h.challenge) matchPill.querySelector('strong').textContent = n + ' / 3';
    else matchPill.querySelector('strong').textContent = h.state.pieces.length + ' 块';
  }

  /* ---------- toast ---------- */
  function setMsg(text, good) {
    if (!text) return;
    msgText.textContent = text;
    msg.classList.toggle('is-good', !!good);
  }
  function syncModeUI() {
    var playBtn = $('playBtn'), freeBtn = $('freeBtn');
    playBtn.classList.toggle('active', app.mode === 'play');
    freeBtn.classList.toggle('active', app.mode === 'free');
    playBtn.setAttribute('aria-pressed', app.mode === 'play' ? 'true' : 'false');
    freeBtn.setAttribute('aria-pressed', app.mode === 'free' ? 'true' : 'false');
    var sb = $('soundBtn');
    sb.setAttribute('aria-pressed', app.sound ? 'true' : 'false');
    sb.classList.toggle('is-off', !app.sound);
    pieceBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-piece') === app.selType); });
    $('levelTitle').textContent = app.mode === 'free' ? (app.free.challenge ? '复原作品' : '自由搭建') : level().name;
    $('levelNum').textContent = app.mode === 'free' ? '自由' : String(app.play.levelIndex + 1);
  }
  function showScene(angle=app.view,ghost=null) {
    const h=cur();
    const tutorial=app.mode==='play'&&h.levelIndex===0&&h.pos===0&&app.selType==='cube';
    const guide=app.hint?.piece || (!erasing()&&tutorial?level().solutionState.pieces.at(-1):null);
    Scene.draw(board,h.state.pieces.map(mapPiece),angle,ghost,guide?mapPiece(guide):null,
      {top:overhead,erase:erasing()});
    board.classList.toggle('erasing',erasing());
    board.dataset.view=String(app.view);
    board.dataset.mode=overhead?'top':'iso';
    const eraseIndex=erasing()?(hover?.i??-1):-1;
    if(eraseIndex>=0) {
      board.querySelectorAll('[data-i="'+eraseIndex+'"]').forEach(n=>n.classList.add('remove-target'));
    }
  }
  function renderBoard(){
    if(turnFrame)return;
    let ghost=null, info='';
    if(hover && !app.modal){
      const {x,y,i,behind}=hover;
      if(erasing()){
        const p=cur().state.pieces[i];
        info=p?(E.canRemove(cur().state,p.id).ok?'移除'+pieceName(p.type):'请先移除上面的积木'):'这里没有积木';
      }else{
        const r=resolveDrop(app.selType,app.rot||0,x,y);
        const preview=r.ok?r.piece:{...r.preview,z:Math.min(3,E.columnTop(cur().state,x,y)||0)};
        ghost=mapPiece(preview); ghost.valid=r.ok;
        info=r.ok?(behind?'后方空格 · ':'')+'第 '+(r.z+1)+' 层':reasonText(r.reason);
      }
    }
    const tip=$('targetInfo');
    tip.hidden=!info;tip.textContent=info;
    tip.classList.toggle('danger',erasing()||ghost?.valid===false);
    showScene(app.view,ghost);
  }
  function turn(by) {
    if(drag||!by)return;
    stopTurn();clearFocus();
    const from=app.view;
    app.view=E.mod4(from+by);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(!overhead&&!reduced){
      board.classList.add('turning');
      const start=performance.now(), duration=320+85*(Math.abs(by)-1);
      function frame(now){
        const t=Math.min(1,Math.max(0,(now-start)/duration));
        if(t>=1){stopTurn();render();return;}
        showScene(from+by*t*t*(3-2*t));
        turnFrame=requestAnimationFrame(frame);
      }
      turnFrame=requestAnimationFrame(frame);
    }
    render();
    setMsg('现在朝向'+Scene.sides[app.view]+'，右边是'+Scene.sides[(app.view+1)%4]+'。');
    sfx('cam');
  }
  function toggleTop(){
    stopTurn();clearFocus();overhead=!overhead;
    render();
    setMsg(overhead?'点空格放积木，数字表示层数，箭头指向斜坡高端。':'回到立体视角，点「＋」可以放到后方空格。');
  }
  function home(){
    stopTurn();clearFocus();overhead=false;
    if(app.view)turn(app.view===3?1:-app.view);
    else {render();setMsg('已回到正面视角。');}
  }
  function setDisabled() {
    const h=cur();
    $('rotateBtn').disabled=erasing() || app.selType==='cube';
    $('removeBtn').disabled=!h.state.pieces.length;
    $('removeBtn').classList.toggle('active',erasing());
    $('removeBtn').setAttribute('aria-pressed',String(erasing()));
    $('undoBtn').disabled=h.pos<=0;
    $('redoBtn').disabled=h.pos>=h.hist.length-1;
  }
  function render() {
    const h=cur();
    if(!h.state.pieces.length)app.erasing=false;
    syncModeUI();setDisabled();renderProjections();renderBoard();
    $('topBtn').setAttribute('aria-pressed',String(overhead));
    $('topBtn').querySelector('span').textContent=overhead?'立体搭建':'俯视搭建';
    $('homeBtn').disabled=!app.view&&!overhead;
    $('removeBtn').classList.toggle('held',heldDelete);
    $('removeBtn').querySelector('span:last-child').firstChild.textContent=erasing()?'移除中 ':'移除 ';
    $('levelBtn').hidden=app.mode==='free';
    $('challengeBtn').hidden=app.mode!=='free';
    $('challengeBtn').textContent=h.challenge?'回到原作':'变成一道题';
    $('challengeBtn').disabled=!h.challenge&&!h.state.pieces.length;
    $('hintBtn').hidden=app.mode==='free'&&!h.challenge;
    const preview=$('rotateBtn').querySelector('.orientation');
    if(preview){
      const t=app.selType, r=E.mod4((app.rot||0)-app.view);
      const cells=E.shapeCells(t,r);
      const fill={cube:'#FFA731',bar:'#439ced',corner:'#8b68db',slope:'#27ab96'}[t];
      preview.innerHTML=t==='slope'?'<path d="M3 26 L28 26 L28 5 Z" fill="'+fill+'" transform="rotate('+(-90*r)+' 16 16)"/>':cells.map(([x,y])=>'<rect x="'+(2+x*15)+'" y="'+(17-y*15)+'" width="13" height="13" rx="2" fill="'+fill+'"/>').join('');
    }
    pieceBtns.forEach(b=>{b.classList.toggle('active',!erasing()&&b.dataset.piece===app.selType);b.setAttribute('aria-pressed',String(b.classList.contains('active')))});
    pieceBtns.forEach(btn=>{
      const type=btn.dataset.piece;
      const rot=type===app.selType?app.rot:0;
      const key=app.view+'-'+rot;
      if(btn.dataset.direction===key)return;
      const preview=Scene.thumbnail(mapPiece({type,x:0,y:0,z:0,rot}),app.view);
      const svg=btn.querySelector('svg');
      svg.setAttribute('viewBox',preview.viewBox);
      svg.innerHTML=preview.html;
      btn.dataset.direction=key;
    });
    const free=app.mode==='free'&&!h.challenge;
    document.querySelector('.card-head h2').textContent=free?'实时影子':'对照影子';
    document.querySelector('.card-head p').textContent=free?'搭好后，出题考考家人吧':'让三面投影都刚刚好';
    document.querySelector('.legend').hidden=free;
  }
  
  /* ---------- placement / logic ---------- */
  function selPiece() {
    var h = cur();
    for (var i = 0; i < h.state.pieces.length; i++) if (h.state.pieces[i].id === app.selId) return h.state.pieces[i];
    return null;
  }
  function reasonText(r) {
    switch (r) {
      case 'bounds': return '这里放不下啦，换个格子里吧。';
      case 'uneven-support': return '两边高低不一样，这块积木会翘起来。';
      case 'slope-top': return '斜坡上不能继续叠积木哦。';
      case 'support': return '这块会悬空，要先有下面的支撑。';
      case 'overlap': return '这里已经有积木啦。';
      case 'slope-block': return '旁边有斜坡挡着，换个格子里吧。';
      case 'type': return '这块积木有点不听话，换一块试试。';
      default: return '这里暂时放不下，再换个位置试试吧。';
    }
  }
  function resolveDrop(type,rot,x,y) {
    const preferred=app.hint?.kind==='add'?app.hint.piece:null;
    return E.dropAt(cur().state,type,rot,x,y,preferred);
  }
  function placeAt(type, rot, x, y) {
    const h=cur(), r=resolveDrop(type,rot,x,y);
    clearFocus();
    if (!r.ok) { renderBoard();setMsg(reasonText(r.reason)); sfx('bad'); return false; }
    h.state = r.state; pushHistory(h, 'add');
    app.hint = null; app.selId = r.piece.id;
    setMsg(r.z?'叠到了第 '+(r.z+1)+' 层。':heldDelete?'按住 D 继续移除。':'放好了，看看还有哪些虚线格。');
    sfx('place');
    afterChange();
    return true;
  }
  function afterChange() {
    var h = cur(); render(); flushStore();
    if (app.mode === 'play') {
      if (E.isSolved(h.state, level().target)) onSolved();
    } else if (h.challenge && E.isSolved(h.state, h.challenge.target)) onFreeChallengeSolved();
  }
  function rotateSel(){
    app.rot=((app.rot||0)+1)%4;app.hint=null;
    setMsg('已转向，点格子放下'+pieceName(app.selType)+'。');sfx('rotate');render();
  }
  function removeSel() {
    var h = cur(), p = selPiece();
    if (!p) { setMsg('先点选一块想拿走的积木。'); return; }
    var r = E.removePiece(h.state, p.id);
    if (!r.ok) {
      setMsg(r.reason === 'not-found' ? '找不到这块积木。' : (r.reason === 'support' ? '它上面还叠着积木，先拿走上面的吧。' : reasonText(r.reason)));
      sfx('bad'); return;
    }
    h.state = r.state; pushHistory(h, 'remove');
    app.selId = null; app.hint = null;
    setMsg(heldDelete?'可以继续点选移除，松开 D 恢复搭建。':'已移除。想恢复可以点撤销。'); sfx('remove');
    afterChange();
  }

  /* ---------- dialogs ---------- */
  function closeModal() {
    var m = $('swModal'); if (m) m.remove();
    app.modal = null;document.querySelector('.app').inert=false;
  }
  function openModal(html, opts) {
    stopTurn();clearFocus();heldDelete=false;render();closeModal();
    var wrap = document.createElement('div');
    wrap.id = 'swModal'; wrap.className = 'sw-modal';
    wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = '<div class="sw-dialog' + (opts && opts.wide ? ' wide' : '') + '">' + html + '</div>';
    document.body.appendChild(wrap);
    app.modal = wrap;document.querySelector('.app').inert=true;wrap.querySelector('button')?.focus({preventScroll:true});
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap) closeModal();
    });
    return wrap;
  }
  function onSolved() {
    if (app.modal) return;
    app.lastSound=0; sfx('win');
    var idx = app.play.levelIndex, lv = level();
    app.levels[lv.id] = app.levels[lv.id] || { done: false };
    app.levels[lv.id].done = true;
    app.levels[lv.id].best = app.levels[lv.id].best || app.play.state.pieces.length;
    markLevelDone(idx);
    flushStore();
    var last = LEVELS.every(l=>app.levels[l.id]?.done);
    var html = '<div class="sw-medal" aria-hidden="true"><svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="40" fill="#fff3c4"/><circle cx="48" cy="48" r="32" fill="#ffd166"/><path d="M30 44l12 12 24-26" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
      '<h3>' + (last ? '太厉害啦，全部通关！' : '三面影子都吻合啦！') + '</h3>' +
      '<p>' + (last ? '十八道关卡全部完成，你是真正的小小造影师。' : '「' + lv.name + '」完成，去试试下一道吧。') + '</p>' +
      '<div class="sw-actions">' +
      (last ? '<button type="button" class="sw-btn" data-act="stay">继续观察</button><button type="button" class="sw-btn primary" data-act="restart">从头再来</button>' :
        '<button type="button" class="sw-btn" data-act="stay">继续观察</button><button type="button" class="sw-btn primary" data-act="next">下一题</button>') +
      '</div>';
    var m = openModal(html);
    m.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act');
      closeModal();
      if (act === 'next') loadLevel(idx+1<LEVELS.length?idx+1:LEVELS.findIndex(l=>!app.levels[l.id]?.done));
      else if (act === 'restart') loadLevel(0);
    });
  }
  function levelMenu() {
    var cols = '';
    var chapters = (window.ShadowEngine.CHAPTERS || []);
    chapters.forEach(function (ch) {
      cols += '<div class="sw-tier"><h4>' + ch.name + '<small>' + (ch.subtitle || '') + '</small></h4><div class="sw-levels">';
      (ch.levels || ch.levelIds || []).forEach(function (item) {
        var lv = item && item.id ? item : (window.ShadowLevels.get ? window.ShadowLevels.get(item) : null);
        var i = LEVELS.indexOf(lv);
        if (i < 0) return;
        var rec = app.levels[lv.id];
        var cls = 'sw-lv' + (rec && rec.done ? ' done' : '') + (i === app.play.levelIndex ? ' cur' : '');
        cols += '<button type="button" class="' + cls + '" data-level="' + i + '"><span>' + (i + 1) + '</span><b>' + lv.name + (rec && rec.done ? '<i>✓</i>' : '') + '</b></button>';
      });
      cols += '</div></div>';
    });
    if (!cols) {
      cols = '<div class="sw-tier"><div class="sw-levels">';
      LEVELS.forEach(function (lv, i) {
        var rec = app.levels[lv.id];
        cols += '<button type="button" class="sw-lv' + (rec && rec.done ? ' done' : '') + (i === app.play.levelIndex ? ' cur' : '') + '" data-level="' + i + '"><span>' + (i + 1) + '</span><b>' + lv.name + (rec && rec.done ? '<i>✓</i>' : '') + '</b></button>';
      });
      cols += '</div></div>';
    }
    var doneCount = LEVELS.filter(function (lv) { return app.levels[lv.id] && app.levels[lv.id].done; }).length;
    var html = '<div class="sw-head"><h3>选择关卡</h3><button type="button" class="sw-x" data-act="x" aria-label="关闭">×</button></div>' +
      '<p class="sw-sub">共 ' + LEVELS.length + ' 道小题，随时可以跳着玩。打勾的是已经完成的关卡。</p><div class="sw-tiers">' + cols + '</div>' +
      '<div class="sw-foot"><span>已完成 ' + doneCount + ' / ' + LEVELS.length + '</span>' +
      (app.storageOk ? '' : '<em>当前浏览器不能记住进度，但游戏照常可以玩。</em>') + '</div>';
    var m = openModal(html, { wide: true });
    m.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      if (b.hasAttribute('data-level')) { closeModal(); loadLevel(Number(b.getAttribute('data-level'))); }
      else if (b.getAttribute('data-act') === 'x') closeModal();
    });
  }
  function markLevelDone(idx) { /* the selector marks records through app.levels */ }
  function helpDialog() {
    const m=openModal(
      '<div class="sw-head"><h3>玩法与快捷键</h3><button type="button" class="sw-x" aria-label="关闭">×</button></div>'+
      '<div class="sw-help"><h4>让三个方向的影子都吻合</h4><p>选积木后点格子，或从托盘拖到棋盘。蓝色表示重合，虚线表示还缺，红色斜纹表示多余。点积木顶面可以叠高。</p>'+
      '<h4>后面的格子被挡住了？</h4><p>点蓝色「＋」放在积木后面，或切换到「俯视搭建」。数字表示层数，箭头指向斜坡高端。转动积木台时，三张题卡跟着换方向，点「回正」可复原。</p>'+
      '<h4>移除与出题</h4><p>点「移除」再点积木，或按住 D 连续点选。上面有积木时要先移走上层。在自由搭建中点「变成一道题」，可以请家人照影子复原。</p>'+
      '<h4>键盘操作</h4>'+GameKeys.helpHTML+'</div>',{wide:true});
    m.querySelector('.sw-x').onclick=closeModal;
  }
  /* ---------- levels / history / mode ---------- */
  function loadLevel(idx) {
    stopTurn();clearFocus();overhead=false;
    idx = Math.max(0, Math.min(LEVELS.length - 1, idx | 0));
    var lv = LEVELS[idx];
    app.play.levelIndex = idx;app.erasing=false;app.rot=0;app.selType='cube';
    app.play.state = E.createState(lv.initial || []);
    var initLabel = 'init';
    app.play.hist = [{ state: E.cloneState(app.play.state), label: initLabel }];
    app.play.pos = 0;
    app.selId = null; app.hint = null; app.view = 0;
    setMsg(idx === 0 ? '在橙色虚线框里补一块方块。' : '“' + lv.name + '”：看看三面影子，缺哪一格就补哪一格。');
    flushStore(); render();
  }
  function undo() {
    var h = cur(); if (!restore(h, h.pos - 1)) return;
    app.hint = null; app.selId = null;app.erasing=false;
    setMsg('后退一步，再想想也可以。'); sfx('undo');
    afterChange();
  }
  function redo() {
    var h = cur(); if (!restore(h, h.pos + 1)) return;
    app.hint = null; app.selId = null;
    setMsg('又回到刚才那一步啦。'); sfx('redo');
    afterChange();
  }
  function resetLevel(){
    stopTurn();clearFocus();overhead=false;
    const h=cur();h.state=E.createState(app.mode==='play'?level().initial:[]);
    h.solved=null;app.erasing=false;app.hint=null;app.selId=null;app.view=0;app.rot=0;app.selType='cube';
    h.hist=[{state:E.cloneState(h.state),label:'init'}];h.pos=0;
    setMsg('重新开始，试试另一种搭法吧。');sfx('reset');afterChange();
  }
  function changeMode(mode) {
    stopTurn();clearFocus();overhead=false;
    if (app.mode === mode) {render();return;}
    app.mode = mode;app.view=0;app.rot=0;app.erasing=false;app.selType="cube";flushStore(); app.selId = null; app.hint = null;
    setMsg(mode === 'free' ? '自由搭建：想怎么摆都行，右边会实时显示影子。' : '回到闯关，继续让三面影子都吻合吧。');
    render();
  }

  /* ---------- free build: challenge, return to original ---------- */
  function makeChallenge() {
    var f = app.free;
    if (!f.state.pieces.length) { setMsg('先摆几块积木，再把作品变成题目吧。'); sfx('bad'); return; }
    f.challenge = { target: E.projections(f.state), original: E.cloneState(f.state) };
    f.state = E.createState([]);
    f.hist = [{ state: E.cloneState(f.state), label: 'init' }]; f.pos = 0;
    app.selId = null; app.hint = null; app.mode = 'free';
    f.solved = null;
    setMsg('题目做好啦！已清空桌面，请家人照着影子复原你的作品。'); sfx('challenge');
    render(); flushStore();
  }
  function returnToOriginal() {
    var f = app.free; if (!f.challenge) return;
    var orig = f.challenge.original;
    f.state = E.cloneState(orig);
    f.challenge = null; f.solved = null;
    f.hist = [{ state: E.cloneState(f.state), label: 'init' }]; f.pos = 0;
    app.selId = null; app.hint = null;
    setMsg('回到你的原作啦，可以继续修改或再出一道题。'); sfx('undo');
    render(); flushStore();
  }
  function onFreeChallengeSolved() {
    var f = app.free; if (!f.challenge || f.solved === 'done') return;
    f.solved = 'done'; sfx('win');
    var html = '<div class="sw-medal" aria-hidden="true"><svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="40" fill="#e3f4ff"/><circle cx="48" cy="48" r="32" fill="#6ec6ff"/><path d="M30 44l12 12 24-26" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
      '<h3>复原成功！</h3><p>你把家人的作品影子完整重现出来了。</p>' +
      '<div class="sw-actions"><button type="button" class="sw-btn" data-act="stay">继续观察</button><button type="button" class="sw-btn primary" data-act="back">回到原作</button></div>';
    var m = openModal(html);
    m.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b) return;
      closeModal();
      if (b.getAttribute('data-act') === 'back') returnToOriginal();
    });
  }
  function challengeBtn(){
    stopTurn();clearFocus();overhead=false;
    app.erasing=false;app.rot=0;app.view=0;app.selType='cube';
    if(app.free.challenge)returnToOriginal();else makeChallenge();
  }
  /* ---------- hints ---------- */
  function solutionOf(h) {
    if (app.mode === 'free' && h.challenge) return h.challenge.original || null;
    return app.mode === 'play' ? level().solutionState : null;
  }
  function hint() {
    const h=cur(), sol=solutionOf(h);clearFocus();
    if(!sol){setMsg('搭好后，点「变成一道题」请家人来试试。');return;}
    if(E.isSolved(h.state,E.projections(sol))){setMsg('三面影子都吻合啦！');return;}
    const same=(a,b)=>a.type===b.type && a.z===b.z && a.x===b.x && a.y===b.y &&
      (a.type==='cube'||(a.type==='bar'?a.rot%2===b.rot%2:a.rot===b.rot));
    const extra=h.state.pieces.slice().reverse().find(p=>!sol.pieces.some(q=>same(p,q))&&E.canRemove(h.state,p.id).ok);
    if(extra){
      app.hint={piece:extra,kind:'remove'};app.selId=extra.id;app.erasing=true;
      setMsg('点一下虚线框里的积木，把它拿走。');render();return;
    }
    const next=sol.pieces.find(p=>!h.state.pieces.some(q=>same(p,q)));
    if(!next)return;
    app.erasing=false;app.selId=null;app.selType=next.type;app.rot=next.rot||0;
    app.hint={piece:next,kind:'add'};clearFocus();
    setMsg('已选好'+pieceName(next.type)+'，点橙色虚线格放下它。');
    render();
  }
  
  function pieceName(t) {
    return { cube: '方块', bar: '长条', corner: '拐角', slope: '斜坡' }[t] || t;
  }
  // Pointer and drag events use the same world-space cell, including the
  // through-occlusion buttons. Never infer a cell from a hidden face.
  let drag=null, lastMouse=null, skipClick=false;
  function cellAt(x,y) {
    const f=document.elementFromPoint(x,y)?.closest('[data-x][data-y]');
    if(!f || !board.contains(f))return null;
    return {x:+f.dataset.x,y:+f.dataset.y,i:+f.dataset.i,behind:!!f.dataset.behind};
  }
  function previewAt(x,y) {
    if(turnFrame||app.modal)return;
    const next=cellAt(x,y);
    if(next?.x===hover?.x && next?.y===hover?.y && next?.i===hover?.i && next?.behind===hover?.behind)return;
    hover=next;renderBoard();
  }
  function selectType(type) {
    if(type!==app.selType)app.rot=0;
    app.selType=type;app.erasing=false;app.selId=null;app.hint=null;
    setMsg('已选'+pieceName(type)+'，点空格放下，点积木顶面叠高。');
    render();
  }
  function beginDrag(type,e) {
    if(!e.isPrimary||app.modal||heldDelete||turnFrame)return;
    skipClick=false;
    selectType(type);
    drag={id:e.pointerId,type,rot:app.rot||0,x:e.clientX,y:e.clientY,active:false};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  window.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    if(Math.hypot(drag.x-e.clientX,drag.y-e.clientY)>6)drag.active=true;
    if(drag.active)previewAt(e.clientX,e.clientY);
  });
  window.addEventListener('pointerup',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const d=drag;drag=null;
    if(!d.active)return;
    skipClick=true;
    const f=cellAt(e.clientX,e.clientY);clearFocus();
    if(!f||!placeAt(d.type,d.rot,f.x,f.y))render();
  });
  function cancelPointer(){
    drag=null;lastMouse=null;skipClick=false;clearFocus();renderBoard();
  }
  window.addEventListener('pointercancel',cancelPointer);
  window.addEventListener('blur',cancelPointer);
  board.addEventListener('pointerdown',e=>{
    if(app.modal||turnFrame||drag||!e.isPrimary||e.button!==0)return;
    const target=cellAt(e.clientX,e.clientY);
    if(!target)return;
    press={id:e.pointerId,target,remove:erasing()};
    board.setPointerCapture(e.pointerId);
    if(e.pointerType!=='mouse')previewAt(e.clientX,e.clientY);
  });
  board.addEventListener('pointerup',e=>{
    if(!press||press.id!==e.pointerId||e.button!==0)return;
    const {target,remove}=press;
    press=null;
    if(app.modal||turnFrame||drag||remove!==erasing())return;
    const f=cellAt(e.clientX,e.clientY);
    if(!f||f.x!==target.x||f.y!==target.y||f.i!==target.i){
      clearFocus();renderBoard();return;
    }
    clearFocus();
    if(remove){
      const piece=cur().state.pieces[f.i];
      if(!piece){setMsg('这里是空格，点积木才能移除。');renderBoard();return;}
      app.selId=piece.id;app.erasing=false;removeSel();render();
    }else placeAt(app.selType,app.rot||0,f.x,f.y);
  });
  board.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse'||drag||app.modal||turnFrame)return;
    lastMouse=[e.clientX,e.clientY];previewAt(...lastMouse);
  });
  board.addEventListener('pointerleave',()=>{
    lastMouse=null;
    if(!drag&&!press&&hover){clearFocus();renderBoard();}
  });
  GameKeys.install({
    isBlocked:()=>!!(app.modal||drag||press),
    onDeleteHold(active) {
      heldDelete=active;
      if(active){app.erasing=false;app.hint=null;}
      clearFocus();render();
      if(lastMouse&&!app.modal)previewAt(...lastMouse);
      if(!app.modal)setMsg(active?'移除中，点积木拿走，松开 D 恢复搭建。':'已恢复搭建。');
    },
    onAction(action) {
      if(action==='cancel'){
        if(app.modal){closeModal();return;}
        stopTurn();app.erasing=false;app.hint=null;cancelPointer();render();setMsg('已取消当前操作。');return;
      }
      if(heldDelete)return;
      if(E.TYPES.includes(action)){selectType(action);sfx('select');return;}
      const btn=$(action+'Btn');
      if(btn&&!btn.hidden&&!btn.disabled)btn.click();
    }
  });

  /* ---------- button wiring ---------- */
  function on(id, fn) {
    var el = $(id);
    if (el) el.addEventListener('click', function (e) { fn(e); });
  }
  on('playBtn', function () { changeMode('play'); });
  on('freeBtn', function () { changeMode('free'); });
  on('helpBtn', helpDialog);
  on('soundBtn', function () {
    app.sound = !app.sound;
    syncModeUI(); flushStore();
    if (app.sound) { app.lastSound = 0; sfx('select'); }
    setMsg(app.sound ? '音效打开啦。' : '音效关掉了，安静地想一想。');
  });
  on('levelBtn', levelMenu);
  on('hintBtn', hint);
  on('leftBtn',()=>turn(-1));
  on('rightBtn',()=>turn(1));
  on('homeBtn',home);
  on('topBtn',toggleTop);
  on('rotateBtn', rotateSel);
  on('removeBtn', ()=>{app.erasing=!app.erasing;app.hint=null;render();setMsg(app.erasing?'点要拿走的积木，再点移除可取消。':'已取消移除。')});
  on('undoBtn', undo);
  on('redoBtn', redo);
  on('resetBtn', resetLevel);
  on('challengeBtn', challengeBtn);
  pieceBtns.forEach(b=>{
    b.addEventListener('pointerdown',e=>{if(e.button===0)beginDrag(b.dataset.piece,e)});
    b.addEventListener('click',e=>{
      if(!e.detail)selectType(b.dataset.piece);
      if(!skipClick&&!app.modal&&!heldDelete)sfx('select');
      skipClick=false;
    });
    b.addEventListener('dragstart',e=>e.preventDefault());
  });
  
  /* ---------- boot ---------- */
  function boot() {
    var rec = store();
    if (rec) {
      if (rec.levels) app.levels = rec.levels;
      if (typeof rec.sound === 'boolean') app.sound = rec.sound;
      if (rec.free && rec.free.hist && rec.free.hist.length) app.free = repairHistory(rec.free);
      else if (rec.free && rec.free.challenge) app.free = repairHistory(rec.free);
      if(rec.play && LEVELS[rec.play.levelIndex])app.play=repairHistory(rec.play);else if (rec.level) {
        var idx = typeof rec.levelIndex === 'number' ? rec.levelIndex : null;
        if (idx == null || !rec.level[String(idx)]) {
          for (var k in rec.level) if (rec.level[k] && rec.level[k].hist && rec.level[k].hist.length) { idx = Number(k); break; }
        }
        if (idx != null && !isNaN(idx) && rec.level[String(idx)]) {
          app.play = repairHistory(rec.level[String(idx)]);
          app.play.levelIndex = idx;
        }
      }
    }
    if (!app.play || !app.play.hist || !app.play.hist.length) {
      var idx0 = rec && typeof rec.levelIndex === 'number' && LEVELS[rec.levelIndex] ? rec.levelIndex : 0;
      var lv = LEVELS[idx0] || LEVELS[0];
      app.play = { levelIndex: idx0, state: E.createState(lv.initial || []),
        hist: [{ state: E.createState(lv.initial || []), label: 'init' }], pos: 0 };
    }
    Object.keys(app.levels || {}).forEach(function (id) {
      var i = -1; LEVELS.forEach(function (l, j) { if (l.id === id) i = j; });
      if (i >= 0 && app.levels[id] && app.levels[id].done) markLevelDone(i);
    });
    if (!app.free || !app.free.hist || !app.free.hist.length) {
      app.free = { state: E.createState([]), hist: [{ state: E.createState([]), label: 'init' }], pos: 0, challenge: null, solved: null };
    }
    app.mode = rec?.mode==='free'?'free':'play'; app.selId = null; app.hint = null;app.rot=0;
    var lv0 = level();
    $('levelNum').textContent = String(app.play.levelIndex + 1);
    $('levelTitle').textContent = lv0.name;
    setMsg(app.mode==='free'?'继续搭建你的作品吧。':app.play.levelIndex === 0 ? '在橙色虚线框里补一块方块。' : '“' + lv0.name + '”：看看三面影子，缺哪一格就补哪一格。');
    render();
  }
  function repairHistory(src) {
    var out = { state: null, hist: [], pos: 0, levelIndex: 0, challenge: null, solved: null };
    out.levelIndex = src.levelIndex | 0;
    out.challenge = src.challenge ? clone(src.challenge) : null;
    out.solved = src.solved || null;
    var hist = Array.isArray(src.hist) ? src.hist : [];
    for (var i = 0; i < hist.length; i++) {
      if (hist[i] && hist[i].state) {
        var st = E.createState(hist[i].state.pieces || []);
        if (E.validateState(st).ok) out.hist.push({ state: st, label: hist[i].label || '' });
        if (out.hist.length >= 1 && out.pos === 0) out.pos = 0;
      }
    }
    if (!out.hist.length) {
      var lv = LEVELS[out.levelIndex] || LEVELS[0];
      var base = out.challenge ? [] : (lv.initial || []);
      out.hist = [{ state: E.createState(base), label: 'init' }];
    }
    out.pos = Math.max(0, Math.min(out.hist.length - 1, src.pos | 0));
    out.state = E.cloneState(out.hist[out.pos].state);
    return out;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
