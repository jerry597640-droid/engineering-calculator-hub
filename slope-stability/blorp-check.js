// SPDX-License-Identifier: AGPL-3.0-only
(() => {
  'use strict';
  const panel = document.getElementById('blorp-check');
  if (!panel || !globalThis.BlorpTW) return;
  const form = panel.querySelector('form');
  // 單檔匯出不複製即時結果，避免缺少外部腳本時顯示上次搜尋的臨界圓。
  const status = panel.querySelector('[role="status"]').attachShadow({ mode: 'open' });
  const format = n => {
    if (!Number.isFinite(n)) throw new Error('計算超出數值範圍，請檢查邊坡參數。');
    return n.toFixed(4);
  };

  function update() {
    try {
      const params = Object.fromEntries(Array.from(form.elements, input => [input.name, input.valueAsNumber]));
      const r = BlorpTW.圓弧滑動邊坡分析(params);
      const { x_m, y_m } = r.臨界圓心;
      status.textContent = 'Bishop FS ' + format(r.Bishop安全係數) +
        '　Fellenius FS ' + format(r.Fellenius安全係數) +
        '\n臨界圓心 (x, y) = (' + format(x_m) + ', ' + format(y_m) +
        ') m　半徑 ' + format(r.臨界半徑_m) + ' m';
    } catch (error) {
      status.textContent = /[一-龥]/.test(error.message) ? error.message : '計算失敗，請檢查邊坡參數。';
    }
  }
  let timer;
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', () => {
    clearTimeout(timer);
    status.textContent = '正在檢查參數並搜尋臨界圓…';
    timer = setTimeout(update, 200);
  });
  update();
})();
