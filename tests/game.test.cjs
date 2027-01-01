const {test} = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');
const levels = require('../dist/levels.js').list;

// Independent rasterization: read each direction directly from cell coordinates.
function reference(cells) {
const grids=['front','right','top'].map(()=>Array(16).fill(0));
for (const [x,y,z,high] of cells){
const [dx,dy]=high || [0,0];
grids[0][(3-z)*4+x]|= dx===0?15:dx>0?3:9;
grids[1][(3-z)*4+y]|= dy===0?15:dy>0?3:9;
grids[2][(3-y)*4+x]=15;
}return grids}
const altBase=[[0,0,0],[0,1,0],[1,0,0],[1,1,0]];
const a=altBase.concat([[0,0,1],[1,1,1]]);
const b=altBase.concat([[1,0,1],[0,1,1]]);
assert.deepEqual(reference(a),reference(b));
const asym=[[3,0,0],[3,0,1],[3,2,0],[1,3,0],[0,1,0]];

const dirs = [[1,0],[0,1],[-1,0],[0,-1]];
function crossCheck(state) {
  const cells = state.pieces.flatMap(p => E.pieceCells(p).map(c =>
    p.type === 'slope' ? [...c,dirs[p.rot]] : c));
  const result = E.projections(state);
  assert.deepEqual(['front','right','top'].map(k => result[k].masks), reference(cells));
  return state;
}
const cubes = cells => E.createState(cells.map(([x,y,z]) => ({x,y,z,type:'cube'})));

test('18 道独立题目，每一步都能合法落下，三面投影符合手算规则', () => {
  assert.equal(levels.length,18);
  assert.equal(new Set(levels.map(l => JSON.stringify(l.target))).size,18);
  assert.equal(levels[0].initial.length,2);
  assert.equal(levels[0].steps.length,1);
  for (const level of levels) {
    let state = E.createState(level.initial);
    assert.ok(E.validateState(state).ok,level.name);
    assert.ok(!E.isSolved(state,level.target),level.name);
    crossCheck(state);
    for (const step of level.steps) {
      const result = E.applyStep(state,step);
      assert.ok(result.ok,level.name);
      state = crossCheck(result.state);
      assert.ok(E.validateState(state).ok,level.name);
    }
    assert.ok(E.isSolved(state,level.target),level.name);
  }
});
test('非对称结构的右视图与正视图不同，交换上层对角线仍可过关', () => {
  const s = crossCheck(cubes(asym));
  assert.notDeepEqual(E.project(s,'right').masks,E.project(s,'front').masks);
  assert.ok(E.isSolved(cubes(a),E.projections(cubes(b))));
});
test('斜坡的 64 种位置和方向，斜面禁放，反向不匹配', () => {
  for(let rot=0;rot<4;rot++) for(let x=0;x<4;x++) for(let y=0;y<4;y++) {
    const s = crossCheck(E.createState([{type:'slope',rot,x,y,z:0}]));
    assert.ok(!E.addPiece(s,{type:'cube',x,y}).ok);
    const other = E.createState([{type:'slope',x,y,z:0,rot:(rot+2)%4}]);
    assert.ok(!E.isSolved(s,E.projections(other)));
  }
});
test('越界、碰撞、支撑、承重件保护、满高与旋转周期', () => {
  const base = cubes([[0,0,0],[0,0,1]]);
  assert.ok(!E.addPiece(base,{type:'bar',x:0,y:0}).ok);
  assert.ok(!E.addPiece(base,{type:'bar',x:3,y:0}).ok);
  assert.ok(!E.addPiece(base,{type:'cube',x:0,y:0,z:0},{drop:false}).ok);
  assert.ok(!E.removePiece(base,base.pieces[0].id).ok);
  assert.ok(E.removePiece(base,base.pieces[1].id).ok);
  const tower = cubes([0,1,2,3].map(z => [0,0,z]));
  assert.ok(!E.addPiece(tower,{type:'cube',x:0,y:0}).ok);
  for(const type of E.TYPES) {
    let p={type,rot:0};
    for(let k=0;k<4;k++) p=E.rotatePiece(p);
    assert.equal(p.rot,0);
  }
});

const Scene = require('../dist/render.js');
test('转台四个方向的三张题卡与实体旋转逐格一致，斜坡方向随动', () => {
  for(const level of levels) for(const state of [level.initialState,level.solutionState]) {
    const original=E.projections(state);
    for(let turn=0;turn<4;turn++) {
      const cells=state.pieces.flatMap(p=>E.pieceCells(p).map(([x,y,z])=>{
        for(let j=0;j<turn;j++) [x,y]=[y,3-x];
        return [x,y,z,p.type==='slope'?dirs[(p.rot+4-turn)%4]:null];
      }));
      const rotated=E.orient(original,turn);
      assert.deepEqual(E.VIEWS.map(view=>rotated[view].masks),reference(cells),level.name);
      assert.deepEqual(E.orient(rotated,4-turn),original);
    }
  }
});
test('第三关蓝色长条后两个空格各有独立落点，俯视图能操作全部 16 格',()=>{
  const state=E.addPiece(levels[2].initialState,{type:'cube',x:2,y:0}).state;
  const mapped=state.pieces.map(p=>({type:p.type,cells:E.pieceCells(p)}));
  const board=Scene.build(null,mapped,0);
  for(const x of [0,1]){
    assert.ok(board.includes('data-x="'+x+'" data-y="3" data-i="-1" data-behind="1"'));
    const piece=E.dropAt(state,'cube',0,x,3).piece;
    assert.deepEqual([piece.x,piece.y,piece.z],[x,3,0]);
  }
  for(let v=0;v<4;v++){
    const plan=Scene.build(null,mapped,v,null,null,{top:true});
    assert.equal(new Set(plan.match(/data-x="[0-3]" data-y="[0-3]"/g)).size,16);
    assert.ok(!Scene.build(null,mapped,v,null,null,{erase:true}).includes('data-behind'));
    for(let x=0;x<4;x++) for(let y=0;y<4;y++) assert.deepEqual(Scene.unrot(...Scene.rot(x,y,v),v),[x,y]);
  }
});
test('靠边自动吸附只落到包含所点格子的合法位置',()=>{
  const empty=E.createState([]);
  const edge=E.dropAt(empty,'bar',0,3,3);
  assert.deepEqual(E.pieceCells(edge.piece),[[2,3,0],[3,3,0]]);
  for(const type of E.TYPES) for(let r=0;r<4;r++) for(let x=0;x<4;x++)for(let y=0;y<4;y++){
    const result=E.dropAt(empty,type,r,x,y);
    if(!result.ok){assert.equal(type,'corner');continue;}
    assert.ok(E.pieceCells(result.piece).some(c=>c[0]===x&&c[1]===y));
    assert.ok(E.validateState(result.state).ok);
  }
  const slope=E.createState([{type:'slope',x:3,y:3,z:0,rot:0}]);
  assert.ok(!E.dropAt(slope,'bar',0,3,3).ok);
});
test('按住 D 临时移除，松开、失焦和切出页面时还原，弹窗与输入法不误触',()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const listeners={},events=[];
  const target={addEventListener:(k,f)=>listeners[k]=f,removeEventListener:k=>delete listeners[k]};
  const document={...target,hidden:false},window={...target};
  vm.runInNewContext(fs.readFileSync(require.resolve('../dist/shortcuts.js'),'utf8'),{window,document});
  let blocked=false;
  const clean=window.GameKeys.install({onAction:a=>events.push(a),onDeleteHold:h=>events.push(h),isBlocked:()=>blocked});
  const send=(key,extra={})=>listeners.keydown({key,preventDefault(){},...extra});
  send('d');send('d',{repeat:true});listeners.keyup({key:'D'});
  send('D');listeners.blur();send('d');document.hidden=true;listeners.visibilitychange();document.hidden=false;
  send('d',{ctrlKey:true});send('d',{isComposing:true});send('z',{target:{tagName:'INPUT',nodeType:1}});
  blocked=true;send('D');send('2');blocked=false;
  for(const k of ['z','Y','q','E','f','0','R','1','2','3','4','h'])send(k);
  assert.deepEqual(events,[true,false,true,false,true,false,'undo','redo','left','right','top','home','rotate','cube','bar','corner','slope','hint']);
  clean();assert.deepEqual(Object.keys(listeners),[]);
});
