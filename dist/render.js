/* 积木造影社 · 等距 3D 场景渲染（无依赖，可独立运行） */
(function (root) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var VB_W = 640, VB_H = 520;
  var N = 4, H = 1;                       // 4×4 格，格高 1
  var S = 58, SX = 63, SY = 28;        // 等距投影比例（1 : 1.732 : 1）
  var O = { x: 320, y: 357 };             // 世界原点 (0,0,0) 的屏幕位置

  var COLORS = {
    amber:  ['#FFD27A', '#FFB23F', '#D97F16', '#8A4A08', '#FFE8B8'],
    blue:   ['#8CCBFF', '#4E9EF0', '#2C6FC4', '#163F7A', '#D8EEFF'],
    violet: ['#C9A8FF', '#9C78F0', '#6E4BC6', '#3D267E', '#EDE0FF'],
    teal:   ['#7FE6D2', '#38BFAE', '#1E9186', '#0D5750', '#D2FAF2']
  };

  /* ---------- 小工具 ---------- */
  function num(v, d) { v = Number(v); return isFinite(v) ? v : d; }
  const sides = ["正面","右面","背面","左面"];
  const tints = ["#315db9","#127c91","#8156b8","#b66630"];
  function f(n) { return Math.round(n * 100) / 100; }
  function pts(list) { return list.map(function (p) { return f(p[0]) + ',' + f(p[1]); }).join(' '); }

  /* ---------- 视角旋转：x,y → y,3-x，每四分之一圈一次 ---------- */
  function rot(x, y, view) {
    var k = ((Math.round(num(view, 0)) % 4) + 4) % 4, i, t;
    for (i = 0; i < k; i++) { t = x; x = y; y = N - 1 - t; }
    return [x, y];
  }
  function unrot(x, y, view) {
    var k = ((Math.round(num(view, 0)) % 4) + 4) % 4, i, t;
    for (i = 0; i < k; i++) { t = x; x = N - 1 - y; y = t; }
    return [x, y];
  }
  function rotDir(dx, dy, view) {
    var k = ((Math.round(num(view, 0)) % 4) + 4) % 4, i, t;
    for (i = 0; i < k; i++) { t = dx; dx = dy; dy = -t; }
    return [dx, dy];
  }

  /* ---------- 等距投影：观察者位于 +x/-y/+z 方向 ---------- */
  function P(x, y, z) {
    return [O.x + (x + y - N) * SX, O.y + (x - y) * SY - z * S];
  }
  // 屏幕 (sx,sy) 反算某高度 z 平面上的世界点
  function planeAt(sx, sy, z) {
    var a = (sx - O.x) / SX + N, b = (sy - O.y + z * S) / SY;
    return [(a + b) / 2, (a - b) / 2];
  }

  /* ---------- 积木几何 ---------- */
  function normPiece(p, index) {
    var cells = (p && Array.isArray(p.cells)) ? p.cells : [];
    var cs = [], base = Infinity, i, c;
    for (i = 0; i < cells.length; i++) {
      c = cells[i]; if (!c) continue;
      c = [Math.round(num(c[0], 0)), Math.round(num(c[1], 0)), Math.round(num(c[2], 0))];
      cs.push(c); if (c[2] < base) base = c[2];
    }
    if (!cs.length) return null;
    return {
      type: p.type || 'cube', color: ({bar:'blue',L:'violet',corner:'violet',slope:'teal'})[p.type] || 'amber',
      cells: cs, base: base, high: p.high || [1, 0], index: index,
      valid: p.valid !== false, ghost: !!p.ghost, hint: !!p.hint
    };
  }
  // All polygons retain the coordinates of the cell they were cut from.
  function visibleFaces(piece, view, all) {
    const faces=[], own=new Set(piece.cells.map(c=>c.join(',')));
    const [dx,dy]=rotDir(...piece.high,view);
    for (const [x,y,z] of piece.cells) {
      const [i,j]=rot(x,y,view);
      const h=(u,v)=>piece.type!=='slope'?1:dx ? (dx>0?u:1-u) : (dy>0?v:1-v);
      const v=(u,w,top=true)=>[i+u,j+w,z+(top?h(u,w):0)];
      const a=v(0,0),b=v(1,0),c=v(1,1),d=v(0,1);
      const depth=i-j+z;
      const put=(kind,poly)=>faces.push({kind,poly,depth,x,y});
      const adjacent=(u,w)=>own.has([...unrot(i+u,j+w,view),z].join(','));
      if (!adjacent(0,-1)&&(h(0,0)||h(1,0))) put('front',[v(0,0,false),v(1,0,false),b,a]);
      if (!adjacent(1,0)&&(h(1,0)||h(1,1))) put('right',[v(1,0,false),v(1,1,false),c,b]);
      put(piece.type==='slope'?'slope':'top',[a,b,c,d]);
    }
    return faces;
  }
  function silhouette(piece, v, axis, cell, P) {
    const [x,y]=rot(cell[0],cell[1],v), z=cell[2];
    const dir=piece.type==='slope'?rotDir(...piece.high,v)[axis]:0;
    const at=(u,h)=>axis===0?P(x+u,N,z+h):P(0,y+u,z+h);
    return pts([at(0,0),at(1,0),at(1,dir<0?0:1),at(0,dir>0?0:1)]);
  }
  
  // Rotate in the horizontal plane before projecting. Snapping only the face
  // selection keeps the mesh continuous across the mid-turn visibility change.
  function frame(turn) {
    const nearest=Math.round(turn), v=((nearest%4)+4)%4;
    const angle=(turn-nearest)*Math.PI/2, cos=Math.cos(angle), sin=Math.sin(angle);
    return { v, project(x,y,z) {
      const dx=x-N/2, dy=y-N/2;
      return P(N/2+dx*cos+dy*sin,N/2+dy*cos-dx*sin,z);
    }};
  }
  function build(svg, pieces, view, ghost, hint, options={}) {
    const {v,project:P}=frame(view);
    const inMotion=!Number.isInteger(view);
    if(options.top) return plan(pieces,v,ghost,hint,options);

    var list = [], i, k, out = [];
    var raw = Array.isArray(pieces) ? pieces : [];
    for (i = 0; i < raw.length; i++) { var np = normPiece(raw[i], i); if (np) list.push(np); }
    var g = ghost ? normPiece(ghost, -1) : null; if (g) g.ghost = true;
    var h = hint ? normPiece(hint, -1) : null; if (h) h.hint = true;

    out.push('<svg xmlns="' + NS + '" viewBox="0 0 ' + VB_W + ' ' + VB_H + '" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="img" aria-label="积木立体场景">');
    out.push('<defs>');

    out.push('<linearGradient id="rimTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6A8FE8"/><stop offset="1" stop-color="#3F5FC4"/></linearGradient>');
    out.push('<linearGradient id="rimSide" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3F5FC4"/><stop offset="1" stop-color="#2A3F94"/></linearGradient>');
    out.push('<linearGradient id="ivoryTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFDF4"/><stop offset="1" stop-color="#F3EAD2"/></linearGradient>');
    out.push('<linearGradient id="wallFront" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFF3F7" stop-opacity=".55"/><stop offset="1" stop-color="#8FE3EE" stop-opacity=".18"/></linearGradient>');
    out.push('<linearGradient id="wallRight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A8ECF5" stop-opacity=".5"/><stop offset="1" stop-color="#7FD8E8" stop-opacity=".16"/></linearGradient>');

    out.push('<filter id="soft" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="7"/></filter>');
    out.push('<filter id="blur2" x="-25%" y="-25%" width="150%" height="160%"><feGaussianBlur stdDeviation="2.4"/></filter>');
    out.push('<filter id="wallBlur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="1.2"/></filter>');
    // 每种颜色的面渐变
    Object.keys(COLORS).forEach(function (name) {
      var c = COLORS[name];
      out.push('<linearGradient id="top_' + name + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient>');
      out.push('<linearGradient id="right_' + name + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c[1] + '"/><stop offset="1" stop-color="' + c[2] + '"/></linearGradient>');
      out.push('<linearGradient id="front_' + name + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c[2] + '"/><stop offset="1" stop-color="' + c[3] + '"/></linearGradient>');
    });
    out.push('</defs>');

    
  /* 底座：4×4 厚象牙盘 + 蓝紫边沿 */
    var baseZ = -0.46;
    var topCorners = [P(0, 0, 0), P(N, 0, 0), P(N, N, 0), P(0, N, 0)];
    var botCorners = [P(0, 0, baseZ), P(N, 0, baseZ), P(N, N, baseZ), P(0, N, baseZ)];
    // 底座接触阴影
    out.push('<g filter="url(#soft)" opacity=".42"><polygon points="' + pts([P(0, 0, baseZ - 0.12), P(N, 0, baseZ - 0.12), P(N, N, baseZ - 0.12), P(0, N, baseZ - 0.12)]) + '" fill="#1B2A4A"/></g>');
    // 边沿侧面（右、前）
    out.push('<polygon points="' + pts([topCorners[1], topCorners[2], botCorners[2], botCorners[1]]) + '" fill="' + tints[(v+1)%4] + '" pointer-events="none"/>');
    out.push('<polygon points="' + pts([topCorners[0], topCorners[1], botCorners[1], botCorners[0]]) + '" fill="' + tints[v] + '" pointer-events="none"/>');
    out.push('<polygon points="' + pts([topCorners[1], topCorners[2], botCorners[2], botCorners[1]]) + '" fill="none" stroke="#1E2F6E" stroke-opacity=".35" stroke-width="1.5"/>');
    // 顶面
    out.push('<polygon points="' + pts(topCorners) + '" fill="url(#rimTop)" pointer-events="none"/>');
    out.push('<polygon points="' + pts([P(0.05, 0.05, 0), P(N - 0.05, 0.05, 0), P(N - 0.05, N - 0.05, 0), P(0.05, N - 0.05, 0)]) + '" fill="url(#ivoryTop)"/>');
    // 4×4 格子（每格可点，data-x/data-y 为世界格）
    for (k = 0; k < N * N; k++) {
      var gx = k % N, gy = Math.floor(k / N);
      var w = unrot(gx, gy, v);
      var q = [P(gx, gy, 0), P(gx + 1, gy, 0), P(gx + 1, gy + 1, 0), P(gx, gy + 1, 0)];
      out.push('<polygon points="' + pts(q) + '" fill="' + ((gx + gy) % 2 ? '#FBF3DD' : '#FFF9EC') + '" stroke="#D9CDB0" stroke-width="1.2" data-floor="1" data-x="' + w[0] + '" data-y="' + w[1] + '" data-i="-1"/>');
    }
    out.push('<polygon points="' + pts(topCorners) + '" fill="none" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="1.5" pointer-events="none"/>');

    /* 投影墙：后墙 y=N（正面）与左墙 x=0（右面） */
    var wallH = 4;
    const wallOpacity=(a,b)=>Math.min(1,Math.abs(a[0]-b[0])/155);
    // 后墙 y=N
    var bq = [P(0, N, 0), P(N, N, 0), P(N, N, wallH), P(0, N, wallH)];
    out.push('<g class="wall wall-back" data-direction="' + sides[v] + '" opacity="'+wallOpacity(bq[0],bq[1])+'"><polygon points="' + pts(bq) + '" fill="url(#wallFront)" stroke="#62ABCE" stroke-opacity=".8" stroke-width="1.5"/>');
    // 墙网格
    for (k = 0; k <= N; k++) {
      out.push('<line x1="' + f(P(k, N, 0)[0]) + '" y1="' + f(P(k, N, 0)[1]) + '" x2="' + f(P(k, N, wallH)[0]) + '" y2="' + f(P(k, N, wallH)[1]) + '" stroke="#62ABCE" stroke-opacity=".5" stroke-width="1"/>');
    }
    for (k = 1; k <= 4; k++) {
      out.push('<line x1="' + f(P(0, N, k)[0]) + '" y1="' + f(P(0, N, k)[1]) + '" x2="' + f(P(N, N, k)[0]) + '" y2="' + f(P(N, N, k)[1]) + '" stroke="#62ABCE" stroke-opacity=".5" stroke-width="1"/>');
    }
    // 墙上影子（积木在墙上的投影：沿 y 方向压到 y=N）
    out.push('<g class="wall-shadow" fill="#3D8DD1" opacity=".35" pointer-events="none">');
    for (i = 0; i < list.length; i++) {
      var pc = list[i];
      for (k = 0; k < pc.cells.length; k++) {
        var cc = pc.cells[k], rq = rot(cc[0], cc[1], v);
        var z0 = cc[2], z1 = cc[2] + 1;
        out.push('<polygon points="' + silhouette(pc,v,0,cc,P) + '"/>');
      }
    }
    out.push('</g>');
    out.push('</g>');
    // 左墙 x=0
    var lq = [P(0, 0, 0), P(0, N, 0), P(0, N, wallH), P(0, 0, wallH)];
    out.push('<g class="wall wall-left" data-direction="' + sides[(v+1)%4] + '" opacity="'+wallOpacity(lq[0],lq[1])+'"><polygon points="' + pts(lq) + '" fill="url(#wallRight)" stroke="#62ABCE" stroke-opacity=".8" stroke-width="1.5"/>');
    for (k = 0; k <= N; k++) {
      out.push('<line x1="' + f(P(0, k, 0)[0]) + '" y1="' + f(P(0, k, 0)[1]) + '" x2="' + f(P(0, k, wallH)[0]) + '" y2="' + f(P(0, k, wallH)[1]) + '" stroke="#62ABCE" stroke-opacity=".5" stroke-width="1"/>');
    }
    for (k = 1; k <= 4; k++) {
      out.push('<line x1="' + f(P(0, 0, k)[0]) + '" y1="' + f(P(0, 0, k)[1]) + '" x2="' + f(P(0, N, k)[0]) + '" y2="' + f(P(0, N, k)[1]) + '" stroke="#62ABCE" stroke-opacity=".5" stroke-width="1"/>');
    }
    out.push('<g class="wall-shadow" fill="#3D8DD1" opacity=".35" pointer-events="none">');
    for (i = 0; i < list.length; i++) {
      var pl = list[i];
      for (k = 0; k < pl.cells.length; k++) {
        var cl = pl.cells[k], rl = rot(cl[0], cl[1], v);
        var lz0 = cl[2], lz1 = cl[2] + 1;
        out.push('<polygon points="' + silhouette(pl,v,1,cl,P) + '"/>');
      }
    }
    out.push('</g>');
    out.push('</g>');

    function label(a,b,side) {
      const angle=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
      const pos='translate('+f((a[0]+b[0])/2)+' '+f((a[1]+b[1])/2+13)+') rotate('+f(angle)+')';
      out.push('<text transform="'+pos+'" opacity="'+wallOpacity(a,b)+'" text-anchor="middle" dominant-baseline="central" font-weight="800" font-size="16" fill="white" pointer-events="none">'+sides[side]+'</text>');
    }
    label(topCorners[0],topCorners[1],v);
    label(topCorners[1],topCorners[2],(v+1)%4);
    const occupied=new Set(), solidPolys=[];
    out.push('<g fill="#1b2a4a" opacity=".23" filter="url(#blur2)" pointer-events="none">');
    list.forEach(p=>p.cells.forEach(([x,y,z])=>{
      if(z!==0) return;
      occupied.add(x+','+y);
      const [a,b]=rot(x,y,v);
      out.push('<polygon points="'+pts([P(a,b,0),P(a+1,b,0),P(a+1,b+1,0),P(a,b+1,0)])+'"/>');
    }));
    out.push('</g>');

    /* 积木：按深度排序（远→近） */
    var items = [];
    list.forEach(p=>{
      const byDepth=new Map();
      for(const face of visibleFaces(p,v,list)){
        if(!byDepth.has(face.depth))byDepth.set(face.depth,[]);
        byDepth.get(face.depth).push(face);
      }
      byDepth.forEach((faces,depth)=>items.push({piece:p,faces,depth}));
    });
    items.sort((a,b)=>a.depth-b.depth);
    
    items.forEach(function (it) {
      var p = it.piece, c = COLORS[p.color] || COLORS.amber;
      out.push('<g class="solid-piece" data-i="' + p.index + '" data-color="' + p.color + '">');
      
      it.faces.forEach(function (F) {
        var poly = F.poly.map(function (q) { return P(q[0], q[1], q[2]); });
        var fill, stroke, sw, hitXY;
        if (F.kind === 'top') { fill = 'url(#top_' + p.color + ')'; stroke = c[4]; sw = 1.4; }
        else if (F.kind === 'right') { fill = 'url(#right_' + p.color + ')'; stroke = c[1]; sw = 1.2; }
        else if (F.kind === 'front') { fill = 'url(#front_' + p.color + ')'; stroke = c[2]; sw = 1.2; }
        else if (F.kind === 'slope') {
          // 三角斜坡面：用顶面渐变 + 高光
          fill = 'url(#top_' + p.color + ')'; stroke = c[4]; sw = 1.4;
        } else { fill = 'url(#front_' + p.color + ')'; stroke = c[2]; sw = 1.2; }
        solidPolys.push(poly);
        hitXY=[F.x,F.y];
        out.push('<polygon data-face="'+F.kind+'" points="' + pts(poly) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '" stroke-linejoin="round" data-x="' + hitXY[0] + '" data-y="' + hitXY[1] + '" data-i="' + p.index + '"/>');
        // 棱线高光
        if (F.kind === 'top' || F.kind === 'slope') {
          out.push('<polyline points="' + pts([poly[0], poly[1], poly[2]]) + '" fill="none" stroke="#FFFFFF" stroke-opacity=".55" stroke-width="1.4" stroke-linecap="round" pointer-events="none"/>');
        } else if (F.kind === 'right' || F.kind === 'front') {
          out.push('<line x1="' + f(poly[0][0]) + '" y1="' + f(poly[0][1]) + '" x2="' + f(poly[1][0]) + '" y2="' + f(poly[1][1]) + '" stroke="#FFFFFF" stroke-opacity=".28" stroke-width="1.2" stroke-linecap="round" pointer-events="none"/>');
        }
      });
      out.push('</g>');
    });

    /* 幽灵 / 提示叠加层（半透明虚线，pointer-events:none） */
    function overlay(ov, kind) {
      if (!ov) return;
      var col = COLORS[ov.color] || COLORS.amber;
      var strokeCol = ov.valid === false ? '#FF7A59' : (kind === 'hint' ? '#F39421' : '#2E86FF');
      var fillCol = ov.valid === false ? '#FF7A59' : (kind === 'hint' ? '#F39421' : '#2E86FF');
      out.push('<g class="overlay ' + kind + (ov.valid === false ? ' invalid' : ' valid') + '" pointer-events="none" opacity="' + (ov.valid === false ? '.55' : '.75') + '">');
      var ovAll = list.concat([ov]);
      var faces = visibleFaces(ov, v, ovAll);
      faces.sort(function (a, b) { return a.depth - b.depth; });
      faces.forEach(function (F) {
        var poly = F.poly.map(function (q) { return P(q[0], q[1], q[2]); });
        out.push('<polygon points="' + pts(poly) + '" fill="' + fillCol + '" fill-opacity=".16" stroke="' + strokeCol + '" stroke-width="2.2" stroke-dasharray="6 5" stroke-linejoin="round"/>');
        if (kind === 'hint') out.push('<polygon points="' + pts(poly) + '" fill="none" stroke="#FFFFFF" stroke-width="1" stroke-dasharray="2 6" stroke-linejoin="round"/>');
      });
      out.push('</g>');
    }
    // A small target just behind the occluding edge preserves the ordinary
    // stacking area on the top face. Its coordinates belong to the floor.
    if (!options.erase && !inMotion) {
      for(let x=0;x<N;x++) for(let y=0;y<N;y++) {
        if(occupied.has(x+','+y)) continue;
        const [i,j]=rot(x,y,v), [cx,cy]=P(i+.5,j+.5,0);
        // Leave half-visible cells directly accessible. At the far rim even
        // a sliver of visible floor can be hard to hit, so offer the shortcut.
        const blocked=(dx,dy)=>solidPolys.some(poly=>inside(cx+dx,cy+dy,poly));
        const coverage=[[-18,-7],[18,-7],[-18,7],[18,7],[0,-16],[0,16]].filter(([dx,dy])=>blocked(dx,dy)).length;
        if(coverage<5 && !((j===N-1||i===0)&&coverage>=2)) continue;
        if(h && !h.cells.some(([a,b])=>a===x&&b===y))continue;
        out.push('<g class="behind" transform="translate('+cx+' '+(cy-54)+')" data-x="'+x+'" data-y="'+y+'" data-i="-1" data-behind="1"><title>放在后方空格</title>'+
          '<circle r="19" fill="transparent"/><circle r="13" fill="#fff" stroke="#5196dc" stroke-width="2"/>'+
          '<path d="M-5 0H5M0-5V5" fill="none" stroke="#236bb4" stroke-width="2.8" stroke-linecap="round"/></g>');
      }
    }
    overlay(g, 'ghost');
    if (!g) overlay(h, 'hint');

    out.push('</svg>');
    return out.join('');
  }

  function inside(x,y,poly) {
    let hit=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++) {
      const [a,b]=poly[i], [c,d]=poly[j];
      if((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) hit=!hit;
    }
    return hit;
  }

  // Straight down, only the highest occupied face of each column is selectable.
  function plan(pieces,v,ghost,hint,options) {
    const columns=new Map(), projected=ghost||hint;
    const active=new Set((projected?.cells||[]).map(([x,y])=>x+','+y));
    const color=ghost?(ghost.valid?'#277cd9':'#db5548'):'#e88a23';
    pieces.forEach((piece,i)=>piece.cells.forEach(([x,y,z])=>{
      const key=x+','+y;
      if(!columns.has(key)||columns.get(key).z<z)columns.set(key,{i,z,piece});
    }));
    const out=['<g class="plan-board"><rect x="99" y="36" width="442" height="449" rx="22" fill="'+tints[v]+'"/><rect x="99" y="31" width="442" height="442" rx="22" fill="#fffdf7" stroke="#bacfe2" stroke-width="3"/>'];
    for(let col=0;col<N;col++) for(let row=0;row<N;row++){
      const [x,y]=unrot(col,N-1-row,v), key=x+','+y;
      const top=columns.get(key), i=top?.i??-1;
      const fill=top?COLORS[normPiece(top.piece,i).color][1]:((row+col)%2?'#f3f5ee':'#faf8ed');
      out.push('<g transform="translate('+(110+col*105)+' '+(42+row*105)+')" data-x="'+x+'" data-y="'+y+'" data-i="'+i+'" '+(top?'data-face="top"':'data-floor="1"')+'>');
      out.push('<rect width="105" height="105" fill="transparent"/><rect x="2" y="2" width="101" height="101" rx="11" fill="'+fill+'" stroke="'+(top?'#ffffff':'#d5deeb')+'" stroke-width="2"/>');
      if(top){
        out.push('<text x="52.5" y="55" text-anchor="middle" dominant-baseline="central" fill="#142d50" font-size="32" font-weight="800" pointer-events="none">'+(top.z+1)+'</text>');
        if(top.piece.type==='slope'){
          const [dx,dy]=rotDir(...top.piece.high,v);
          out.push('<path transform="rotate('+Math.atan2(-dy,dx)*180/Math.PI+' 52.5 52.5)" d="M88 21V84M72 52H87M79 44l8 8-8 8" fill="none" stroke="#12564f" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>');
        }
      }
      if(active.has(key))out.push('<rect x="5" y="5" width="95" height="95" rx="10" fill="'+color+'" fill-opacity=".16" stroke="'+color+'" stroke-width="5" stroke-dasharray="11 5" pointer-events="none"/>');
      out.push('</g>');
    }
    [[320,504],[579,254],[320,16],[61,254]].forEach(([x,y],n)=>{
      const side=(n+v)%4;
      out.push('<text x="'+x+'" y="'+y+'" text-anchor="middle" dominant-baseline="central" font-size="22" font-weight="800" fill="'+tints[side]+'">'+sides[side]+'</text>');
    });
    return out.join('')+'</g>';
  }

  // Tray previews share the same geometry and camera as the building table.
  function thumbnail(piece,view) {
    const p=normPiece(piece,0), palette=COLORS[p.color], points=[];
    const faces=visibleFaces(p,view,[]).sort((a,b)=>a.depth-b.depth);
    const result=faces.map(face=>{
      const pts2d=face.poly.map(coord=>P(...coord));
      points.push(...pts2d);
      const shade=face.kind==='front'?1:face.kind==='right'?2:0;
      return '<polygon points="'+pts(pts2d)+'" stroke="#ffffff" stroke-opacity=".65" stroke-linejoin="round" stroke-width="2.8" fill="'+palette[shade]+'"/>';
    });
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const x=Math.min(...xs),y=Math.min(...ys);
    return {viewBox:[x-11,y-11,Math.max(...xs)-x+22,Math.max(...ys)-y+22].join(' '),html:result.join('')};
  }

  /* ---------- 公开 API ---------- */
  function draw(svg, pieces, view, ghost, hint, options) {
    if (!svg) return;
    svg.innerHTML = build(svg, pieces, view, ghost, hint, options);
  }
  function hit(svg, target) {
    var el = target;
    while (el && el !== svg) {
      if (el.getAttribute && el.getAttribute('data-i') !== null) {
        var r = el.getBoundingClientRect ? el.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
        return {
          x: Number(el.getAttribute('data-x')), y: Number(el.getAttribute('data-y')),
          i: Number(el.getAttribute('data-i')), floor: el.getAttribute('data-floor') === '1',
          rect: r, el: el
        };
      }
      el = el.parentNode;
    }
    return null;
  }

  var api = { thumbnail, sides, tints, frame, draw: draw, build: build, hit: hit, rot: rot, unrot: unrot, planeAt: planeAt, P: P, COLORS: COLORS, VB_W: VB_W, VB_H: VB_H };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Scene = api;
})(typeof window !== 'undefined' ? window : this);
