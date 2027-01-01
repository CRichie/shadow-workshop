(function () {
  'use strict';

  var PLAIN = {
    '1': 'cube', '2': 'bar', '3': 'corner', '4': 'slope',
    z: 'undo', y: 'redo', r: 'rotate', q: 'left', arrowleft: 'left', e: 'right', arrowright: 'right',
    '0': 'home', f: 'top', h: 'hint'
  };
  var EDITABLE = /^(INPUT|TEXTAREA|SELECT)$/;
  var HELP = [
    '<dl>',
    '<dt><kbd>D</kbd> + <kbd>鼠标左键</kbd></dt><dd>按住 D 连续移除，松开恢复</dd>',
    '<dt><kbd>1</kbd>–<kbd>4</kbd></dt><dd>选择积木</dd>',
    '<dt><kbd>R</kbd></dt><dd>旋转积木</dd>',
    '<dt><kbd>Q</kbd> / <kbd>E</kbd></dt><dd>向左 / 向右转动视角</dd>',
    '<dt><kbd>0</kbd></dt><dd>回到正面视角</dd>',
    '<dt><kbd>F</kbd></dt><dd>切换俯视 / 立体视角</dd>',
    '<dt><kbd>H</kbd></dt><dd>查看提示</dd>',
    '<dt><kbd>Z</kbd> / <kbd>Y</kbd></dt><dd>撤销 / 重做（可配合 Ctrl 或 ⌘）</dd>',
    '<dt><kbd>Esc</kbd></dt><dd>取消当前操作</dd>',
    '</dl>'
  ].join('');

  function hasEditableAttr(node) {
    if (!node || node.nodeType !== 1 || typeof node.getAttribute !== 'function') return false;
    var attr = node.getAttribute('contenteditable');
    return attr !== null && attr.toLowerCase() !== 'false';
  }

  function isEditable(node) {
    for (; node && node.nodeType === 1; node = node.parentNode) {
      if (EDITABLE.test(node.tagName)) return true;
      if (node.isContentEditable || hasEditableAttr(node)) return true;
    }
    return false;
  }

  window.GameKeys = {
    helpHTML: HELP,

    install: function (options) {
      var opts = options || {};
      var onAction = typeof opts.onAction === 'function' ? opts.onAction : function () {};
      var onDeleteHold = typeof opts.onDeleteHold === 'function' ? opts.onDeleteHold : function () {};

      function blocked() {
        if (typeof opts.isBlocked !== 'function') return false;
        try { return !!opts.isBlocked(); } catch (err) { return true; }
      }

      function inEditor(event) {
        if (event.isComposing || event.keyCode === 229 || event.key === 'Process') return true;
        if (isEditable(event.target) || isEditable(document.activeElement)) return true;
        var path = typeof event.composedPath === 'function' ? event.composedPath() : [];
        for (var i = 0; i < path.length; i++) {
          if (isEditable(path[i])) return true;
        }
        return false;
      }

      function actionFor(event) {
        var lower = typeof event.key === 'string' ? event.key.toLowerCase() : '';
        var mod = event.ctrlKey || event.metaKey;
        if (mod || event.altKey) {
          if (!mod || event.altKey) return null;
          if (lower === 'z') return event.shiftKey ? 'redo' : 'undo';
          if (lower === 'y') return event.shiftKey ? null : 'redo';
          return null;
        }
        return PLAIN[lower] || null;
      }

      var held = false;

      function releaseDelete() {
        if (!held) return;
        held = false;
        onDeleteHold(false);
      }

      function onKeyDown(event) {
        if (inEditor(event)) return;
        var key = typeof event.key === 'string' ? event.key : '';
        var lower = key.toLowerCase();
        if (key === 'Escape') {
          if (event.repeat) return;
          event.preventDefault();
          releaseDelete();
          onAction('cancel');
          return;
        }
        if (lower === 'd') {
          if (!event.ctrlKey && !event.metaKey && !event.altKey) {
            if (blocked()) return;
            event.preventDefault();
            if (!held && !event.repeat) {
              held = true;
              onDeleteHold(true);
            }
          }
          return;
        }
        if (event.repeat) return;
        var action = actionFor(event);
        if (!action || blocked()) return;
        event.preventDefault();
        onAction(action);
      }

      function onKeyUp(event) {
        if (held && event.key && event.key.toLowerCase() === 'd') releaseDelete();
      }
      function onBlur() { releaseDelete(); }
      function onVisibility() { if (document.hidden) releaseDelete(); }

      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('keyup', onKeyUp, true);
      window.addEventListener('blur', onBlur);
      document.addEventListener('visibilitychange', onVisibility);

      return function cleanup() {
        releaseDelete();
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('keyup', onKeyUp, true);
        window.removeEventListener('blur', onBlur);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    }
  };
})();
