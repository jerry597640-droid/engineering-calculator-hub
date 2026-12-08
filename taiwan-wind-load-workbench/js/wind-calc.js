/**
 * 風速壓計算引擎
 * 建築物耐風設計規範及解說
 *
 * ⚠ 公式與係數尚未逐項對照公告原文驗算
 */

/* ---- 地況參數（表 2.2）---- */
var TERRAIN = {
  A: { alpha: 0.32, zg: 500, label: 'A — 密集市區（10 km 以上密集建築群）' },
  B: { alpha: 0.25, zg: 400, label: 'B — 郊區或工業區（市郊、叢林）' },
  C: { alpha: 0.15, zg: 300, label: 'C — 空曠平坦地區（海岸、草原）' }
};

/* ---- 用途係數（§2.5）⚠ 待對照公告 ---- */
var IMPORTANCE = [
  { cat: 1, label: '第一類', I: 1.1, desc: 'I = 1.1' },
  { cat: 2, label: '第二類', I: 1.1, desc: 'I = 1.1' },
  { cat: 3, label: '第三類', I: 1.1, desc: 'I = 1.1' },
  { cat: 4, label: '第四類', I: 0.9, desc: 'I = 0.9' },
  { cat: 5, label: '第五類', I: 1.0, desc: 'I = 1.0' }
];

/**
 * 風速壓高度分佈係數 K(z)
 * K(z) = 2.774 × (z / zg)^(2α)
 * z ≤ 5 m 時取 z = 5 m（§2.6）
 *
 * @param {number} z   - 離地高度 (m)
 * @param {number} alpha - 地況指數
 * @param {number} zg  - 梯度高度 (m)
 * @returns {number} K(z)
 */
function calcKz(z, alpha, zg) {
  var zEff = Math.max(z, 5);
  return 2.774 * Math.pow(zEff / zg, 2 * alpha);
}

/**
 * 風速壓 q(z) (kgf/m²)
 * q(z) = 0.06 × K(z) × Kzt × [I × V10(C)]²
 *
 * @param {number} Kz   - K(z)
 * @param {number} Kzt  - 地形係數（第一版 = 1.0）
 * @param {number} I    - 用途係數
 * @param {number} V10C - 基本設計風速 V10(C) (m/s)
 * @returns {number} q(z) (kgf/m²)
 */
function calcQz(Kz, Kzt, I, V10C) {
  return 0.06 * Kz * Kzt * Math.pow(I * V10C, 2);
}

/**
 * 批次計算各高度的 K(z) 與 q(z)
 *
 * @param {object} params
 * @param {number} params.zStart  - 起始高度 (m)
 * @param {number} params.zEnd    - 結束高度 (m)
 * @param {number} params.zStep   - 間距 (m)
 * @param {string} params.terrain - 地況代號 'A'/'B'/'C'
 * @param {number} params.Kzt     - 地形係數
 * @param {number} params.I       - 用途係數
 * @param {number} params.V10C    - 基本設計風速 (m/s)
 * @returns {Array<{z:number, Kz:number, qz:number}>}
 */
function calcTable(params) {
  var t = TERRAIN[params.terrain];
  var rows = [];
  var z = params.zStart;
  /* 防止無窮迴圈 */
  var maxRows = 200;
  while (z <= params.zEnd + 0.001 && rows.length < maxRows) {
    var Kz = calcKz(z, t.alpha, t.zg);
    var qz = calcQz(Kz, params.Kzt, params.I, params.V10C);
    rows.push({ z: z, Kz: Kz, qz: qz });
    z = Math.round((z + params.zStep) * 1000) / 1000; /* 避免浮點誤差 */
  }
  return rows;
}
