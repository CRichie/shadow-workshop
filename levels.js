/* Shadow Workshop level data. Built from engine replay; no DOM or build step. */
(function (root, factory) {
  var engine = (typeof module === 'object' && module.exports) ? require('./engine.js') : root.ShadowEngine;
  var api = factory(engine);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ShadowLevels = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function (E) {
  'use strict';
  var C = {
    orange: '#f59a3a', blue: '#2f8fe6', purple: '#9867e8', teal: '#1db8a6',
    yellow: '#f2c14e', coral: '#f0746a'
  };

  function define(def) {
    var initial = E.createState(def.initial || []);
    var initCheck = E.validateState(initial);
    if (!initCheck.ok) {
      throw new Error('Invalid initial state in level ' + def.id + ': ' + initCheck.errors[0].code);
    }
    var run = E.replay(initial, def.steps || []);
    if (!run.ok) {
      throw new Error('Reference solution fails in level ' + def.id + ' at step ' + run.index +
        ': ' + (run.error && run.error.reason));
    }
    return {
      id: def.id, name: def.name, tier: def.tier, chapter: def.tier,
      hint: def.hint || '', initial: def.initial || [], steps: def.steps || [],
      initialState: initial, target: E.projections(run.state), solutionState: run.state
    };
  }

  var defs = [
    {
      id: 'little-steps', name: '小台阶', tier: 1,
      hint: '桌上缺了一格，补上一块方块。',
      initial: [
        { id: 'l1-ramp', type: 'slope', x: 1, y: 1, z: 0, rot: 1, color: C.teal },
        { id: 'l1-arm', type: 'bar', x: 1, y: 2, z: 0, rot: 0, color: C.purple }
      ],
      steps: [{ op: 'add', type: 'cube', x: 2, y: 1, rot: 0, color: C.orange }]
    },
    {
      id: 'bridge', name: '小桥', tier: 1,
      hint: '两根桥墩之间还能放下一根长条。',
      initial: [
        { id: 'l2-a', type: 'cube', x: 0, y: 1, z: 0, rot: 0, color: C.blue },
        { id: 'l2-b', type: 'cube', x: 2, y: 3, z: 0, rot: 0, color: C.purple }
      ],
      steps: [{ op: 'add', type: 'bar', x: 1, y: 2, rot: 1, color: C.orange }]
    },
    {
      id: 'corner-post', name: '拐角小桌', tier: 1,
      hint: '拐角要同时照顾横向和纵向的影子。',
      initial: [
        { id: 'l3-a', type: 'bar', x: 0, y: 2, z: 0, rot: 0, color: C.blue },
        { id: 'l3-b', type: 'cube', x: 3, y: 1, z: 0, rot: 0, color: C.purple }
      ],
      steps: [{ op: 'add', type: 'corner', x: 1, y: 0, rot: 0, color: C.orange }]
    },
    {
      id: 'quiet-ramp', name: '安静的小坡', tier: 1,
      hint: '斜坡的尖角会改变侧面影子的形状。',
      initial: [
        { id: 'l4-a', type: 'cube', x: 1, y: 1, z: 0, rot: 0, color: C.blue },
        { id: 'l4-b', type: 'cube', x: 3, y: 2, z: 0, rot: 0, color: C.purple }
      ],
      steps: [{ op: 'add', type: 'slope', x: 2, y: 1, rot: 0, color: C.teal }]
    },
    {
      id: 'window-seat', name: '窗边座位', tier: 1,
      hint: '长条立着放不下，就让它横过来。',
      initial: [
        { id: 'l5-a', type: 'corner', x: 0, y: 2, z: 0, rot: 0, color: C.blue },
        { id: 'l5-b', type: 'cube', x: 3, y: 0, z: 0, rot: 0, color: C.purple }
      ],
      steps: [{ op: 'add', type: 'bar', x: 2, y: 1, rot: 0, color: C.orange }]
    },
    {
      id: 'stack-two', name: '两块高', tier: 1,
      hint: '长条上面还能并排叠两块方块。',
      initial: [
        { id: 'l6-base', type: 'bar', x: 1, y: 1, z: 0, rot: 0, color: C.blue },
        { id: 'l6-far', type: 'cube', x: 3, y: 3, z: 0, rot: 0, color: C.purple }
      ],
      steps: [
        { op: 'add', type: 'cube', x: 1, y: 1, rot: 0, color: C.orange },
        { op: 'add', type: 'cube', x: 2, y: 1, rot: 0, color: C.teal }
      ]
    },
    {
      id: 'watchtower', name: '瞭望塔', tier: 2,
      hint: '两根柱子一样高时，长条才能稳稳架上去。',
      initial: [
        { id: 'l7-a', type: 'cube', x: 1, y: 1, z: 0, rot: 0, color: C.blue },
        { id: 'l7-b', type: 'cube', x: 1, y: 2, z: 0, rot: 0, color: C.purple },
        { id: 'l7-c', type: 'corner', x: 2, y: 1, z: 0, rot: 0, color: C.orange }
      ],
      steps: [
        { op: 'add', type: 'bar', x: 1, y: 1, rot: 1, color: C.yellow },
        { op: 'add', type: 'cube', x: 2, y: 1, rot: 0, color: C.teal }
      ]
    },
    {
      id: 'flying-eave', name: '飞檐', tier: 2,
      hint: '先在地上摆好拐角，再把长条架上两块方块。',
      initial: [
        { id: 'l8-a', type: 'cube', x: 0, y: 0, z: 0, rot: 0, color: C.blue },
        { id: 'l8-b', type: 'cube', x: 1, y: 0, z: 0, rot: 0, color: C.purple }
      ],
      steps: [
        { op: 'add', type: 'corner', x: 2, y: 1, rot: 0, color: C.orange },
        { op: 'add', type: 'bar', x: 0, y: 0, rot: 0, color: C.teal }
      ]
    },
    {
      id: 'three-steps', name: '三级台阶', tier: 2,
      hint: '中间那块方块先落地，再在它头顶加一块。',
      initial: [
        { id: 'l9-ramp', type: 'slope', x: 0, y: 0, z: 0, rot: 0, color: C.teal },
        { id: 'l9-top', type: 'cube', x: 2, y: 0, z: 0, rot: 0, color: C.purple }
      ],
      steps: [
        { op: 'add', type: 'cube', x: 1, y: 0, rot: 0, color: C.orange },
        { op: 'add', type: 'cube', x: 1, y: 0, rot: 0, color: C.yellow }
      ]
    },
    {
      id: 'twin-peaks', name: '双峰', tier: 2,
      hint: '两座小山的山顶各放一块方块。',
      initial: [
        { id: 'l10-a', type: 'cube', x: 0, y: 1, z: 0, rot: 0, color: C.blue },
        { id: 'l10-b', type: 'cube', x: 2, y: 1, z: 0, rot: 0, color: C.purple },
        { id: 'l10-c', type: 'corner', x: 1, y: 0, z: 0, rot: 0, color: C.orange }
      ],
      steps: [
        { op: 'add', type: 'cube', x: 0, y: 1, rot: 0, color: C.teal },
        { op: 'add', type: 'cube', x: 2, y: 1, rot: 0, color: C.yellow }
      ]
    },
    {
      id: 'hidden-gap', name: '藏在中间', tier: 2,
      hint: '两根长条平行摆放，缺口刚好能再放一根。',
      initial: [
        { id: 'l11-a', type: 'bar', x: 0, y: 1, z: 0, rot: 1, color: C.blue },
        { id: 'l11-b', type: 'bar', x: 2, y: 1, z: 0, rot: 1, color: C.purple }
      ],
      steps: [
        { op: 'add', type: 'bar', x: 1, y: 1, rot: 1, color: C.orange },
        { op: 'add', type: 'cube', x: 1, y: 1, rot: 0, color: C.teal }
      ]
    },
    {
      id: 'crossroad', name: '十字路口', tier: 2,
      hint: '拐角铺在底层，长条就能横跨在它上面。',
      initial: [
        { id: 'l12-a', type: 'bar', x: 1, y: 0, z: 0, rot: 0, color: C.blue },
        { id: 'l12-b', type: 'corner', x: 1, y: 2, z: 0, rot: 0, color: C.purple }
      ],
      steps: [
        { op: 'add', type: 'cube', x: 1, y: 1, rot: 0, color: C.orange },
        { op: 'add', type: 'bar', x: 1, y: 2, rot: 1, color: C.teal }
      ]
    },
    {
      id: 'ramp-pair', name: '双坡小屋', tier: 3,
      hint: '底层的两个斜坡朝向不同，先铺好它们再盖方块。',
      initial: [],
      steps: [
        { op: 'add', type: 'slope', x: 0, y: 1, rot: 0, color: C.teal },
        { op: 'add', type: 'slope', x: 2, y: 1, rot: 2, color: C.blue },
        { op: 'add', type: 'cube', x: 1, y: 1, rot: 0, color: C.orange },
        { op: 'add', type: 'cube', x: 1, y: 1, rot: 0, color: C.yellow }
      ]
    },
    {
      id: 'stepped-gable', name: '阶梯山墙', tier: 3,
      hint: '斜坡可以放在平台上，但不能再往斜坡上叠东西。',
      initial: [
        { id: 'l14-a', type: 'corner', x: 0, y: 1, z: 0, rot: 0, color: C.blue },
        { id: 'l14-b', type: 'cube', x: 3, y: 2, z: 0, rot: 0, color: C.purple }
      ],
      steps: [
        { op: 'add', type: 'cube', x: 0, y: 1, rot: 0, color: C.orange },
        { op: 'add', type: 'slope', x: 0, y: 1, rot: 0, color: C.teal },
        { op: 'add', type: 'corner', x: 1, y: 2, rot: 1, color: C.yellow }
      ]
    },
    {
      id: 'overhang', name: '小挑檐', tier: 3,
      hint: '先铺拐角，再把横梁架在两根并排的长条上。',
      initial: [
        { id: 'l15-a', type: 'bar', x: 0, y: 0, z: 0, rot: 1, color: C.purple },
        { id: 'l15-b', type: 'bar', x: 1, y: 0, z: 0, rot: 1, color: C.blue }
      ],
      steps: [
        { op: 'add', type: 'corner', x: 0, y: 0, rot: 0, color: C.orange },
        { op: 'add', type: 'bar', x: 0, y: 0, rot: 0, color: C.teal },
        { op: 'add', type: 'cube', x: 2, y: 2, rot: 0, color: C.yellow }
      ]
    },
    {
      id: 'hill-and-valley', name: '山谷', tier: 3,
      hint: '两个斜坡一左一右，中间留一条通道。',
      initial: [],
      steps: [
        { op: 'add', type: 'slope', x: 1, y: 1, rot: 1, color: C.teal },
        { op: 'add', type: 'slope', x: 2, y: 1, rot: 3, color: C.blue },
        { op: 'add', type: 'cube', x: 0, y: 1, rot: 0, color: C.orange },
        { op: 'add', type: 'corner', x: 1, y: 2, rot: 0, color: C.purple },
        { op: 'add', type: 'cube', x: 1, y: 2, rot: 0, color: C.yellow }
      ]
    },
    {
      id: 'puzzle-box', name: '百宝箱', tier: 3,
      hint: '左边和右边各留了空位，拐角、长条和斜坡都要用上。',
      initial: [
        { id: 'l17-a', type: 'corner', x: 1, y: 1, z: 0, rot: 1, color: C.blue },
        { id: 'l17-b', type: 'bar', x: 3, y: 0, z: 0, rot: 1, color: C.purple },
        { id: 'l17-c', type: 'slope', x: 1, y: 2, z: 0, rot: 3, color: C.teal },
        { id: 'l17-d', type: 'cube', x: 2, y: 3, z: 0, rot: 0, color: C.orange }
      ],
      steps: [
        { op: 'add', type: 'cube', x: 0, y: 1, rot: 0, color: C.orange },
        { op: 'add', type: 'bar', x: 0, y: 0, rot: 0, color: C.yellow },
        { op: 'add', type: 'cube', x: 3, y: 2, rot: 0, color: C.coral },
        { op: 'add', type: 'slope', x: 3, y: 2, rot: 1, color: C.teal }
      ]
    },
    {
      id: 'master-builders', name: '大师工坊', tier: 3,
      hint: '先铺好四块底层积木，再把最后的方塔盖在转弯处。',
      initial: [],
      steps: [
        { op: 'add', type: 'bar', x: 0, y: 1, rot: 0, color: C.purple },
        { op: 'add', type: 'slope', x: 3, y: 2, rot: 2, color: C.teal },
        { op: 'add', type: 'corner', x: 1, y: 2, rot: 0, color: C.blue },
        { op: 'add', type: 'cube', x: 1, y: 0, rot: 0, color: C.orange },
        { op: 'add', type: 'bar', x: 1, y: 2, rot: 1, color: C.yellow },
        { op: 'add', type: 'cube', x: 1, y: 2, rot: 0, color: C.coral }
      ]
    }
  ];

  var levels = defs.map(define);
  var byId = {};
  levels.forEach(function (level) { byId[level.id] = level; });
  var chapters = E.CHAPTERS.map(function (chapter) {
    return {
      id: chapter.id, tier: chapter.tier, name: chapter.name, subtitle: chapter.subtitle,
      levelIds: chapter.levelIds.slice(), levels: chapter.levelIds.map(function (id) { return byId[id]; })
    };
  });

  return {
    list: levels, levels: levels, byId: byId, chapters: chapters,
    get: function (id) { return byId[id] || null; },
    count: levels.length
  };
});
