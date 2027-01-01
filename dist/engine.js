/* Shadow Workshop pure engine. Classic script: window.ShadowEngine + module.exports. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ShadowEngine = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  var SIZE = 4;
  var MAX_Z = 3;
  var VIEWS = ['front', 'right', 'top'];
  var TYPES = ['cube', 'bar', 'corner', 'slope'];
  var COLORS = { cube: '#f59a3a', bar: '#2f8fe6', corner: '#9867e8', slope: '#1db8a6' };
  var BOTTOM = 1, RIGHT = 2, TOP = 4, LEFT = 8, FULL = 15;
  var BIT = [BOTTOM, RIGHT, TOP, LEFT];

  function mod4(n) { var v = Math.floor(Number(n) || 0); return ((v % 4) + 4) % 4; }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function key(x, y, z) { return x + ',' + y + ',' + z; }
  function inGrid(x, y, z) {
    return Math.floor(x) === x && Math.floor(y) === y && Math.floor(z) === z &&
      x >= 0 && x < SIZE && y >= 0 && y < SIZE && z >= 0 && z <= MAX_Z;
  }

  /* Rotation turns toward +x, +y, -x, -y in order (a quarter turn counter-clockwise). */
  function rotatePoint(dx, dy, rot) {
    var r = mod4(rot), x = dx, y = dy, i, t;
    for (i = 0; i < r; i++) { t = x; x = -y; y = t; }
    return [x, y];
  }

  /* Footprints are normalised so anchor x,y is always their minimum corner. */
  function shapeCells(type, rot) {
    var r = mod4(rot), raw, minX = 0, minY = 0, out = [], i, p;
    if (type === 'cube') raw = [[0, 0]];
    else if (type === 'bar') raw = [[0, 0], [1, 0]];
    else if (type === 'corner') raw = [[0, 0], [1, 0], [0, 1]];
    else if (type === 'slope') raw = [[0, 0]];
    else return [];
    for (i = 0; i < raw.length; i++) {
      p = rotatePoint(raw[i][0], raw[i][1], r);
      if (p[0] < minX) minX = p[0];
      if (p[1] < minY) minY = p[1];
    }
    for (i = 0; i < raw.length; i++) {
      p = rotatePoint(raw[i][0], raw[i][1], r);
      out.push([p[0] - minX, p[1] - minY]);
    }
    return out;
  }

  function normRot(rot) { return mod4(rot); }
  function validType(type) { return TYPES.indexOf(type) >= 0; }

  function pieceCells(piece) {
    var out = shapeCells(piece.type, piece.rot || 0), i;
    for (i = 0; i < out.length; i++) out[i] = [piece.x + out[i][0], piece.y + out[i][1], piece.z];
    return out;
  }

  /* Local voxel cells; the z layer is the bottom flat face for every shape. */
  function localCells(type, rot, z) {
    var out = shapeCells(type, rot || 0), base = z || 0, i;
    for (i = 0; i < out.length; i++) out[i] = [out[i][0], out[i][1], base];
    return out;
  }

  var api = {
    SIZE: SIZE, MAX_Z: MAX_Z, VIEWS: VIEWS, TYPES: TYPES, COLORS: COLORS,
    BOTTOM: BOTTOM, RIGHT: RIGHT, TOP: TOP, LEFT: LEFT, FULL: FULL,
    mod4: mod4, normRot: normRot, validType: validType, inGrid: inGrid,
    rotatePoint: rotatePoint, shapeCells: shapeCells, localCells: localCells,
    pieceCells: pieceCells, clone: clone
  };

  function defaultColor(type) { return COLORS[type] || '#888888'; }

  function normalizePiece(piece, index) {
    var p = piece || {};
    return {
      id: p.id == null ? 'p' + index : String(p.id),
      type: p.type,
      x: Number(p.x) || 0,
      y: Number(p.y) || 0,
      z: p.z == null ? 0 : (Number(p.z) || 0),
      rot: normRot(p.rot || 0),
      color: p.color || defaultColor(p.type)
    };
  }

  function createState(pieces) {
    return { pieces: (pieces || []).map(normalizePiece) };
  }

  function cloneState(state) {
    return { pieces: ((state && state.pieces) || []).map(function (p) {
      return { id: p.id, type: p.type, x: p.x, y: p.y, z: p.z, rot: p.rot, color: p.color };
    }) };
  }

  /* Flat occupancy map: "x,y,z" -> piece. Later entries win on overlap so callers can validate. */
  function occupancy(state) {
    var occ = {}, ps = (state && state.pieces) || [], i, j, cells;
    for (i = 0; i < ps.length; i++) {
      cells = pieceCells(ps[i]);
      for (j = 0; j < cells.length; j++) occ[key(cells[j][0], cells[j][1], cells[j][2])] = ps[i];
    }
    return occ;
  }

  /* Height at which the next flat face could rest above column (x,y). null means blocked by a slope. */
  function columnTop(state, x, y, occ) {
    var map = occ || occupancy(state), top = -1, z, p;
    for (z = 0; z <= MAX_Z; z++) if (map[key(x, y, z)]) top = z;
    if (top < 0) return 0;
    p = map[key(x, y, top)];
    return p.type === 'slope' ? null : top + 1;
  }

  function validateState(state) {
    var errors = [], ps = (state && state.pieces) || [], occ = {}, ids = {}, i, j, p, cells, k, below;
    for (i = 0; i < ps.length; i++) {
      p = ps[i];
      if (!p || !validType(p.type)) { errors.push({ code: 'type', pieceId: p && p.id }); continue; }
      if (ids[p.id]) errors.push({ code: 'duplicate-id', pieceId: p.id });
      ids[p.id] = true;
      cells = pieceCells(p);
      for (j = 0; j < cells.length; j++) {
        k = key(cells[j][0], cells[j][1], cells[j][2]);
        if (!inGrid(cells[j][0], cells[j][1], cells[j][2])) errors.push({ code: 'bounds', pieceId: p.id, cell: cells[j] });
        else if (occ[k]) errors.push({ code: 'overlap', pieceId: p.id, otherId: occ[k].id, cell: cells[j] });
        else occ[k] = p;
      }
    }
    for (i = 0; i < ps.length; i++) {
      p = ps[i];
      if (!p || !validType(p.type)) continue;
      cells = pieceCells(p);
      for (j = 0; j < cells.length; j++) {
        if (cells[j][2] <= 0 || !inGrid(cells[j][0], cells[j][1], cells[j][2])) continue;
        below = occ[key(cells[j][0], cells[j][1], cells[j][2] - 1)];
        if (!below || below.type === 'slope') errors.push({ code: 'support', pieceId: p.id, cell: cells[j] });
      }
    }
    return { ok: errors.length === 0, errors: errors };
  }

  function withoutPiece(state, id) {
    return { pieces: ((state && state.pieces) || []).filter(function (p) { return p.id !== id; }) };
  }

  function uniqueId(state, type, wanted) {
    if (wanted != null) return String(wanted);
    var used = {}, ps = (state && state.pieces) || [], i, base = type + '-', n = 1;
    for (i = 0; i < ps.length; i++) used[ps[i].id] = true;
    while (used[base + n]) n++;
    return base + n;
  }

  /* Flat landing: all footprint columns must offer the same flat support height. */
  function flatLanding(state, piece) {
    var p = piece || {}, cells = shapeCells(p.type, p.rot || 0), base = withoutPiece(state, p.id);
    var x = Number(p.x) || 0, y = Number(p.y) || 0, supports = [], i, cx, cy, t, hi = 0;
    if (!validType(p.type) || !cells.length) return { ok: false, reason: 'type' };
    if (Math.floor(x) !== x || Math.floor(y) !== y) return { ok: false, reason: 'bounds' };
    for (i = 0; i < cells.length; i++) {
      cx = x + cells[i][0]; cy = y + cells[i][1];
      if (cx < 0 || cx >= SIZE || cy < 0 || cy >= SIZE) return { ok: false, reason: 'bounds' };
      t = columnTop(base, cx, cy);
      if (t === null) return { ok: false, reason: 'slope-top' };
      supports.push(t);
      if (t > hi) hi = t;
    }
    for (i = 0; i < supports.length; i++) {
      if (supports[i] !== hi) return { ok: false, reason: 'uneven-support', z: hi, supports: supports };
    }
    if (hi > MAX_Z) return { ok: false, reason: 'bounds', z: hi, supports: supports };
    return { ok: true, z: hi, supports: supports };
  }

  /* Checks support, bounds, overlap and duplicate ids against the state after this placement. */
  function canPlace(state, piece, options) {
    var opts = options || {}, raw = piece || {};
    var target = {
      id: raw.id == null ? null : String(raw.id), type: raw.type,
      x: Number(raw.x) || 0, y: Number(raw.y) || 0,
      z: raw.z == null ? 0 : (Number(raw.z) || 0), rot: normRot(raw.rot || 0),
      color: raw.color || defaultColor(raw.type)
    };
    var base = withoutPiece(state, target.id), landed, candidate, state2, report, i, first;
    if (opts.drop !== false) {
      landed = flatLanding(state, target);
      if (!landed.ok) return { ok: false, reason: landed.reason, z: landed.z, supports: landed.supports, piece: target };
      target.z = landed.z;
    }
    if (target.id != null) {
      for (i = 0; i < ((state && state.pieces) || []).length; i++) {
        if (state.pieces[i].id === target.id) return { ok: false, reason: 'duplicate-id', piece: target };
      }
    }
    candidate = target;
    state2 = { pieces: base.pieces.concat([candidate]) };
    report = validateState(state2);
    if (!report.ok) {
      first = report.errors[0];
      return { ok: false, reason: first.code, errors: report.errors, piece: candidate, z: candidate.z };
    }
    return { ok: true, z: candidate.z, piece: candidate, state: state2 };
  }

  function addPiece(state, piece, options) {
    var raw = piece || {}, p = {
      id: uniqueId(state, raw.type, raw.id), type: raw.type,
      x: Number(raw.x) || 0, y: Number(raw.y) || 0,
      z: raw.z == null ? 0 : (Number(raw.z) || 0), rot: normRot(raw.rot || 0),
      color: raw.color || defaultColor(raw.type)
    };
    var result = canPlace(state, p, options);
    if (!result.ok) return result;
    return { ok: true, z: result.z, piece: result.state.pieces[result.state.pieces.length - 1], state: result.state };
  }

  function canRemove(state, id) {
    var ps = (state && state.pieces) || [], piece = null, i, remaining, report, blocked = [];
    for (i = 0; i < ps.length; i++) if (ps[i].id === id) { piece = ps[i]; break; }
    if (!piece) return { ok: false, reason: 'not-found' };
    remaining = withoutPiece(state, id);
    report = validateState(remaining);
    if (!report.ok) {
      for (i = 0; i < report.errors.length; i++) {
        if (report.errors[i].pieceId && blocked.indexOf(report.errors[i].pieceId) < 0) blocked.push(report.errors[i].pieceId);
      }
      return { ok: false, reason: report.errors[0].code, blockedBy: blocked, errors: report.errors, piece: piece };
    }
    return { ok: true, piece: piece, state: remaining };
  }

  function removePiece(state, id) {
    return canRemove(state, id);
  }

  /* Pure orientation change; anchor stays the footprint's minimum corner. */
  function rotatePiece(piece, dir) {
    var out = {}, k;
    for (k in (piece || {})) if (Object.prototype.hasOwnProperty.call(piece, k)) out[k] = piece[k];
    out.id = piece && piece.id != null ? String(piece.id) : out.id;
    out.rot = normRot((piece && piece.rot || 0) + (dir == null ? 1 : dir));
    return out;
  }

  function rotateInPlace(state, id, dir) {
    var ps = (state && state.pieces) || [], old = null, i, base, candidate, result;
    for (i = 0; i < ps.length; i++) if (ps[i].id === id) { old = ps[i]; break; }
    if (!old) return { ok: false, reason: 'not-found' };
    base = withoutPiece(state, id);
    candidate = rotatePiece(old, dir);
    result = canPlace(base, candidate, { drop: true });
    if (!result.ok) return result;
    return { ok: true, z: result.z, piece: result.piece, state: result.state };
  }

  function applyStep(state, step) {
    var s = step || {}, r;
    if (s.op === 'add') {
      r = addPiece(state, { id: s.id, type: s.type, x: s.x, y: s.y, z: s.z, rot: s.rot, color: s.color }, { drop: s.drop !== false });
      return r;
    }
    if (s.op === 'remove') return removePiece(state, s.id);
    if (s.op === 'rotate') return rotateInPlace(state, s.id, s.dir == null ? 1 : s.dir);
    return { ok: false, reason: 'bad-op' };
  }

  function replay(initial, steps) {
    var state = initial && initial.pieces ? cloneState(initial) : createState(initial || []);
    var list = steps || [], i, result;
    for (i = 0; i < list.length; i++) {
      result = applyStep(state, list[i]);
      if (!result.ok) return { ok: false, error: result, index: i, state: state };
      state = result.state;
    }
    return { ok: true, state: state, index: list.length };
  }

  /*
   * Views: front columns are x; right columns are y; both rows put z=3 at the top.
   * Top columns are x and rows put y=3 (back) at the top. Each cell stores a
   * 4-triangle mask: 1 bottom, 2 right, 4 top, 8 left. A ramp facing a view's
   * horizontal axis shows a half-cell triangle; facing along the view axis it
   * fills the cell.
   */
  function rampMask(type, rot, view) {
    var r = mod4(rot);
    if (type !== 'slope') return FULL;
    if (view === 'top') return FULL;
    if (view === 'front') {
      if (r === 0) return BOTTOM | RIGHT;
      if (r === 2) return BOTTOM | LEFT;
      return FULL;
    }
    if (r === 1) return BOTTOM | RIGHT;
    if (r === 3) return BOTTOM | LEFT;
    return FULL;
  }

  function project(state, view) {
    var v = view || 'front', masks = [], i, ps = (state && state.pieces) || [], p, cells, j, c, r, m;
    for (i = 0; i < 16; i++) masks.push(0);
    for (i = 0; i < ps.length; i++) {
      p = ps[i];
      if (!p || !validType(p.type)) continue;
      cells = pieceCells(p);
      for (j = 0; j < cells.length; j++) {
        c = v === 'right' ? cells[j][1] : cells[j][0]; r = cells[j][1];
        if (v === 'top') { r = SIZE - 1 - r; }
        else { r = MAX_Z - cells[j][2]; }
        if (!(r >= 0 && r < SIZE && c >= 0 && c < SIZE)) continue;
        m = rampMask(p.type, p.rot || 0, v);
        masks[r * SIZE + c] |= m;
      }
    }
    return { view: v, cols: SIZE, rows: SIZE, masks: masks };
  }

  function projections(state) {
    return { front: project(state, 'front'), right: project(state, 'right'), top: project(state, 'top') };
  }

  // Rotate both the task and the answer for display only. A back view
  // reflects the columns as well as the left/right triangle bits.
  function orient(proj, turns) {
    const v=mod4(turns);
    if(!v)return proj;
    function side(n,view) {
      const src=(n%2?proj.right:proj.front).masks;
      if(n%4<2)return {view,rows:SIZE,cols:SIZE,masks:src.slice()};
      const masks=src.map((_,i)=>{
        const m=src[i+SIZE-1-2*(i%SIZE)];
        return (m&5)|((m&2)<<2)|((m&8)>>2);
      });
      return {view,rows:SIZE,cols:SIZE,masks};
    }
    const masks=[];
    proj.top.masks.forEach((m,i)=>{
      let x=i%SIZE,y=Math.floor(i/SIZE);
      for(let k=0;k<v;k++) [x,y]=[SIZE-1-y,x];
      masks[y*SIZE+x]=m;
    });
    return {front:side(v,'front'),right:side(v+1,'right'),top:{view:'top',rows:SIZE,cols:SIZE,masks}};
  }
  api.orient=orient;

  // A multi-cell piece can be picked up by any of its occupied cells.
  // Keep the usual anchor first, then try the nearest legal footprint.
  function dropAt(state,type,rot,x,y,preferred) {
    const cells=shapeCells(type,rot).sort((a,b)=>a[0]+a[1]-b[0]-b[1]);
    const candidates=cells.map(([u,v])=>({type,rot,x:x-u,y:y-v}));
    if(preferred && type===preferred.type && rot===preferred.rot &&
       (preferred.x===x&&preferred.y===y || pieceCells(preferred).some(([px,py])=>px===x&&py===y))) {
      candidates.unshift({type,rot,x:preferred.x,y:preferred.y});
    }
    let failure;
    for(const p of candidates) {
      const r=addPiece(state,p);
      if(r.ok)return r;
      if(!failure || failure.reason==='bounds') failure={...r,preview:p};
    }
    return failure||{ok:false,reason:'type'};
  }
  api.dropAt=dropAt;

  function equalProjection(a, b) {
    if (!a || !b || !a.masks || !b.masks || a.masks.length !== 16 || b.masks.length !== 16) return false;
    if (a.view && b.view && a.view !== b.view) return false;
    for (var i = 0; i < a.masks.length; i++) if (a.masks[i] !== b.masks[i]) return false;
    return true;
  }

  function projectionsEqual(a, b) {
    if (!a || !b) return false;
    if (a.masks && b.masks) return equalProjection(a, b);
    for (var i = 0; i < VIEWS.length; i++) {
      if (!equalProjection(a[VIEWS[i]], b[VIEWS[i]])) return false;
    }
    return true;
  }

  function compareProjections(actual, target) {
    var valid = !!(actual && actual.masks && target && target.masks &&
      actual.masks.length === 16 && target.masks.length === 16);
    var out = { equal: valid, missing: [], matched: [], extra: [], missingMask: [], matchedMask: [], extraMask: [] };
    var i, b, k, bit, aMask, tMask, same, miss, ext, bitLabel;
    for (i = 0; i < 16; i++) {
      aMask = (actual && actual.masks && actual.masks[i]) || 0;
      tMask = (target && target.masks && target.masks[i]) || 0;
      same = aMask & tMask; miss = tMask & ~aMask; ext = aMask & ~tMask;
      out.matchedMask.push(same); out.missingMask.push(miss); out.extraMask.push(ext);
      if (miss || ext) out.equal = false;
      for (k = 0; k < BIT.length; k++) {
        bit = BIT[k]; bitLabel = bit === BOTTOM ? 'bottom' : bit === RIGHT ? 'right' : bit === TOP ? 'top' : 'left';
        b = { r: Math.floor(i / SIZE), c: i % SIZE, bit: bit, side: bitLabel };
        if (same & bit) out.matched.push(b);
        if (miss & bit) out.missing.push(b);
        if (ext & bit) out.extra.push(b);
      }
    }
    return out;
  }

  function compareTargets(actual, targets) {
    var t = targets && targets.target ? targets.target : targets;
    var out = { equal: true, views: {} };
    for (var i = 0; i < VIEWS.length; i++) {
      var view = VIEWS[i];
      var a = actual && actual.masks ? actual : actual && actual[view];
      var b = t && t[view];
      var diff = compareProjections(a, b);
      out.views[view] = diff;
      if (!diff.equal) out.equal = false;
    }
    return out;
  }

  function isSolved(state, targets) {
    return compareTargets(projections(state), targets).equal;
  }

  function targetsOf(state) { return projections(state); }

  var CHAPTERS = [
    { id: 1, tier: 1, name: '初识影子', subtitle: '看清一个方向', levelIds: ['little-steps', 'bridge', 'corner-post', 'quiet-ramp', 'window-seat', 'stack-two'] },
    { id: 2, tier: 2, name: '搭高望远', subtitle: '叠高与遮挡', levelIds: ['watchtower', 'flying-eave', 'three-steps', 'twin-peaks', 'hidden-gap', 'crossroad'] },
    { id: 3, tier: 3, name: '巧手造影', subtitle: '斜坡与多解', levelIds: ['ramp-pair', 'stepped-gable', 'overhang', 'hill-and-valley', 'puzzle-box', 'master-builders'] }
  ];

  api.CHAPTERS = CHAPTERS;
  api.rampMask = rampMask;
  api.project = project;
  api.getProjection = project;
  api.projections = projections;
  api.targetsOf = targetsOf;
  api.equalProjection = equalProjection;
  api.projectionsEqual = projectionsEqual;
  api.compareProjections = compareProjections;
  api.compareTargets = compareTargets;
  api.isSolved = isSolved;
  api.matchesTargets = isSolved;
  api.withoutPiece = withoutPiece;
  api.uniqueId = uniqueId;
  api.flatLanding = flatLanding;
  api.landing = flatLanding;
  api.canPlace = canPlace;
  api.addPiece = addPiece;
  api.canRemove = canRemove;
  api.removePiece = removePiece;
  api.rotatePiece = rotatePiece;
  api.rotateInPlace = rotateInPlace;
  api.applyStep = applyStep;
  api.replay = replay;
  api.replaySolution = replay;
  api.defaultColor = defaultColor;
  api.normalizePiece = normalizePiece;
  api.createState = createState;
  api.cloneState = cloneState;
  api.occupancy = occupancy;
  api.occupancyMap = occupancy;
  api.columnTop = columnTop;
  api.validateState = validateState;
  api.key = key;
  return api;
});
