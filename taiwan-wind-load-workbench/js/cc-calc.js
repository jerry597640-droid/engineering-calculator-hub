/**
 * 局部構件及外部被覆物（C&C）計算引擎
 * 建築物耐風設計規範及解說 第三章
 * 適用：封閉式建築物
 *
 * GCp 值參考 ASCE 7-02 Figure 6-11（台灣規範 §3.3），
 * ⚠ 尚未逐項對照公告原文驗算
 */

/* ---- 受風面積斷點（公制化）---- */
var CC_A_MIN = 1;    // m²（ASCE 7: 10 ft² ≈ 0.93 m²，取整 1）
var CC_A_MAX = 50;   // m²（ASCE 7: 500 ft² ≈ 46.5 m²，取整 50）

/* ---- 牆面 GCp（Figure 6-11A 等效）---- */
var CC_WALL = {
  zone4: {
    label: 'Zone 4（一般牆面區）',
    posMin: 0.7,  posMax: 1.0,
    negMin: -0.7, negMax: -1.1
  },
  zone5: {
    label: 'Zone 5（端部區，寬度 a）',
    posMin: 0.7,  posMax: 1.0,
    negMin: -0.8, negMax: -1.4
  }
};

/* ---- 平屋頂 GCp（θ ≤ 10°，Figure 6-11B 等效）---- */
var CC_ROOF_FLAT = {
  zone1: {
    label: 'Zone 1（屋頂一般區）',
    posMin: 0.3,  posMax: 0.3,
    negMin: -0.9, negMax: -1.0
  },
  zone2: {
    label: 'Zone 2（屋頂邊緣區，寬度 a）',
    posMin: 0.3,  posMax: 0.3,
    negMin: -1.1, negMax: -1.8
  },
  zone3: {
    label: 'Zone 3（屋頂角隅區，a × a）',
    posMin: 0.3,  posMax: 0.3,
    negMin: -1.1, negMax: -2.8
  }
};

/* ---- 女兒牆 GCpn（MWFRS 合力係數，§3.5 等效）---- */
var PARAPET_GCpn_WW = 1.5;
var PARAPET_GCpn_LW = -1.0;

/**
 * 依受風面積對數線性內插 GCp
 * posMin/negMin = 大面積端（≥ CC_A_MAX）
 * posMax/negMax = 小面積端（≤ CC_A_MIN）
 *
 * @param {number} valMax - 小面積端值
 * @param {number} valMin - 大面積端值
 * @param {number} A      - 受風面積 (m²)
 * @returns {number}
 */
function interpGCp(valMax, valMin, A) {
  if (A <= CC_A_MIN) return valMax;
  if (A >= CC_A_MAX) return valMin;
  var t = (Math.log10(A) - Math.log10(CC_A_MIN)) /
          (Math.log10(CC_A_MAX) - Math.log10(CC_A_MIN));
  return valMax + (valMin - valMax) * t;
}

/**
 * 計算分區邊界寬度 a (m)
 * a = max( min(0.1 × Dmin, 0.4h), max(0.04 × Dmin, 0.9) )
 */
function calcZoneWidth(D1, D2, h) {
  var dMin = Math.min(D1, D2);
  var upper = Math.min(0.1 * dMin, 0.4 * h);
  var lower = Math.max(0.04 * dMin, 0.9);
  return Math.max(upper, lower);
}

/**
 * 計算一個 Zone 的 C&C 設計風壓
 *
 * h ≤ 18m: p = q(h) × [GCp − (±GCpi)]
 * h > 18m: 迎風牆用 q(z)，其餘用 q(h)（本版簡化皆用 q(h)，偏保守）
 *
 * @param {number} qh      - q(h) (kgf/m²)
 * @param {number} gcpPos  - GCp 正壓值
 * @param {number} gcpNeg  - GCp 負壓值（負數）
 * @param {number} gcpi    - GCpi 絕對值（0.18）
 * @returns {{ pMaxIn: number, pMaxOut: number }}
 */
function calcCCPressure(qh, gcpPos, gcpNeg, gcpi) {
  return {
    pMaxIn:  qh * (gcpPos + gcpi),
    pMaxOut: qh * (gcpNeg - gcpi)
  };
}

/**
 * 計算所有 Zone 的 C&C 風壓
 *
 * @param {object} params
 * @param {number} params.D1, params.D2, params.H
 * @param {number} params.A       - 受風面積 (m²)
 * @param {string} params.terrain
 * @param {number} params.Kzt, params.I, params.V10C
 * @returns {object}
 */
function calcCC(params) {
  var t = TERRAIN[params.terrain];
  var H = params.H, A = params.A;
  var KzH = calcKz(H, t.alpha, t.zg);
  var qH  = calcQz(KzH, params.Kzt, params.I, params.V10C);
  var aWidth = calcZoneWidth(params.D1, params.D2, H);
  var gcpi = GCpi_ENCLOSED;

  function zoneResult(zoneData) {
    var gcpPos = interpGCp(zoneData.posMax, zoneData.posMin, A);
    var gcpNeg = interpGCp(zoneData.negMax, zoneData.negMin, A);
    var p = calcCCPressure(qH, gcpPos, gcpNeg, gcpi);
    return {
      label: zoneData.label,
      gcpPos: gcpPos,
      gcpNeg: gcpNeg,
      pMaxIn: p.pMaxIn,
      pMaxOut: p.pMaxOut
    };
  }

  return {
    qH: qH, KzH: KzH, aWidth: aWidth,
    wall: {
      zone4: zoneResult(CC_WALL.zone4),
      zone5: zoneResult(CC_WALL.zone5)
    },
    roof: {
      zone1: zoneResult(CC_ROOF_FLAT.zone1),
      zone2: zoneResult(CC_ROOF_FLAT.zone2),
      zone3: zoneResult(CC_ROOF_FLAT.zone3)
    }
  };
}

/**
 * 女兒牆設計風壓 (kgf/m²)
 * pp = q(hp) × GCpn
 *
 * @param {number} hp      - 女兒牆頂高度 (m)
 * @param {string} terrain
 * @param {number} Kzt, I, V10C
 * @returns {{ qHp:number, ppWW:number, ppLW:number }}
 */
function calcParapet(hp, terrain, Kzt, I, V10C) {
  var t = TERRAIN[terrain];
  var KzHp = calcKz(hp, t.alpha, t.zg);
  var qHp  = calcQz(KzHp, Kzt, I, V10C);
  return {
    qHp: qHp,
    KzHp: KzHp,
    ppWW: qHp * PARAPET_GCpn_WW,
    ppLW: qHp * PARAPET_GCpn_LW
  };
}

/**
 * 招牌風力 (kgf)
 * F = q(z) × G × Cf × As
 *
 * @param {number} zSign   - 招牌中心高度 (m)
 * @param {number} As      - 招牌面積 (m²)
 * @param {number} Cf      - 力係數（預設 1.2）
 * @param {string} terrain
 * @param {number} Kzt, I, V10C
 * @returns {{ qz:number, G:number, F:number }}
 */
function calcSign(zSign, As, Cf, terrain, Kzt, I, V10C) {
  var t = TERRAIN[terrain];
  var Kz = calcKz(zSign, t.alpha, t.zg);
  var qz = calcQz(Kz, Kzt, I, V10C);
  var G = 0.85;
  return {
    qz: qz,
    Kz: Kz,
    G: G,
    Cf: Cf,
    F: qz * G * Cf * As,
    pSign: qz * G * Cf
  };
}
