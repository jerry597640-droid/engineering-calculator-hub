// SPDX-License-Identifier: AGPL-3.0-only
(() => {
  'use strict';
  const panel = document.getElementById('blorp-check');
  if (!panel || !globalThis.BlorpTW) return;
  const form = panel.querySelector('form');
  const fields = form.elements;
  // 單檔匯出會複製整個頁面。讓即時計算值留在執行中的頁面，避免離線副本顯示舊結果。
  const status = panel.querySelector('[role="status"]').attachShadow({ mode: 'open' });
  const format = n => {
    if (!Number.isFinite(n)) throw new Error('計算超出數值範圍，請檢查跨度、載重及剛度。');
    return n !== 0 && Math.abs(n) < 1e-6 ? n.toExponential(3) : String(Number(n.toFixed(6)));
  };

  function update() {
    const kind = fields.kind.value;
    panel.querySelector('#blorp-load').textContent = kind === 'point' ? '中央集中載重 (kN)' : '均布載重 (kN/m)';
    const L = fields.span.valueAsNumber;
    const load = fields.load.valueAsNumber;
    const stiffness = { E_GPa: fields.elastic.valueAsNumber, I_cm4: fields.inertia.valueAsNumber };
    const uniform = { ...stiffness, 跨度_m: L, 均布載重_kN_m: load };
    try {
      let r;
      switch (kind) {
        case 'simple': r = BlorpTW.簡支梁均布載重(uniform); break;
        case 'point': r = BlorpTW.簡支梁中央集中載重({ ...stiffness, 跨度_m: L, 集中載重_kN: load }); break;
        case 'fixed': r = BlorpTW.固端梁均布載重(uniform); break;
        case 'two': r = BlorpTW.兩跨連續梁均布載重({ ...stiffness, 單跨跨度_m: L, 均布載重_kN_m: load }); break;
      }
      const reactions = r.反力_kN ?? [r.左反力_kN, r.右反力_kN];
      const moment = r.最大彎矩_kN_m == null
        ? '最大正彎矩 ' + format(r.最大正彎矩_kN_m) + ' kN·m　' +
          (kind === 'two' ? '中支承彎矩 ' : '兩端彎矩各 ') + format(r.最大負彎矩_kN_m) + ' kN·m'
        : '最大彎矩 ' + format(r.最大彎矩_kN_m) + ' kN·m';
      status.textContent = moment + '\n最大撓度 ' + format(r.最大撓度_mm) +
        ' mm　反力 ' + reactions.map(format).join(' / ') + ' kN';
    } catch (error) {
      status.textContent = /[一-龥]/.test(error.message) ? error.message : '計算失敗，請檢查梁參數。';
    }
  }
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', update);
  update();
})();
