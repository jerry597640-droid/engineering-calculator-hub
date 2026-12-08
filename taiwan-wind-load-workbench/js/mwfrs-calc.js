/**
 * 主要風力抵抗系統（MWFRS）計算引擎
 * 建築物耐風設計規範及解說 §2.7–2.9
 * 適用：封閉式、矩形平面、剛性建築物（f₁ ≥ 1 Hz）
 *
 * ⚠ 係數與公式尚未逐項對照公告原文驗算
 */

/* ---- 表 2.2 擴充參數（陣風反應因子用）----
 * 由搜尋取得；欄位 b, c, ℓ, ε̄, zmin
 * 尚未逐欄對照公告原文 */
var TERRAIN_EXT = {
  A: { b: 0.45, c: 0.45, l: 55,  eps: 0.50, zmin: 18  },
  B: { b: 0.62, c: 0.30, l: 98,  eps: 0.33, zmin: 9   },
  C: { b: 0.94, c: 0.20, l: 152, eps: 0.20, zmin: 4.5 }
};

/** 封閉式建築物內風壓係數 GCpi（§2.9）⚠ 待對照 */
var GCpi_ENCLOSED = 0.18;

/* ---- 陣風反應因子 G（§2.7，剛性建築）---- */
/**
 * G = 0.925 × (1 + 1.7 × gQ × Iz̄ × Q) / (1 + 1.7 × gv × Iz̄)
 * gQ = gv = 3.4
 * Iz̄ = c × (10/z̄)^(1/6)
 * Lz̄ = ℓ × (z̄/10)^ε̄
 * Q = √(1 / (1 + 0.63 × ((B+h)/Lz̄)^0.63))
 * z̄ = max(0.6h, zmin)
 *
 * @param {number} h - 建物高度 (m)
 * @param {number} B - 垂直風向寬度 (m)
 * @param {string} terrainKey - 地況 'A'/'B'/'C'
 * @returns {{ G:number, zBar:number, Iz:number, Lz:number, Q:number }}
 */
function calcGustFactor(h, B, terrainKey) {
  var te = TERRAIN_EXT[terrainKey];
  var gQ = 3.4, gv = 3.4;

  var zBar = Math.max(0.6 * h, te.zmin);
  var Iz   = te.c * Math.pow(10 / zBar, 1 / 6);
  var Lz   = te.l * Math.pow(zBar / 10, te.eps);
  var Q    = Math.sqrt(1 / (1 + 0.63 * Math.pow((B + h) / Lz, 0.63)));
  var G    = 0.925 * (1 + 1.7 * gQ * Iz * Q) / (1 + 1.7 * gv * Iz);

  return { G: G, zBar: zBar, Iz: Iz, Lz: Lz, Q: Q };
}

/* ---- 外風壓係數 Cp — 牆面（§2.8 表）---- */

/** 迎風面 Cp = 0.8（使用 q(z)） */
var CP_WINDWARD = 0.8;

/** 側風面 Cp = -0.7（使用 q(h)） */
var CP_SIDE = -0.7;

/**
 * 背風面 Cp（使用 q(h)），依 L/B 線性內插
 * L/B ≤ 1 → -0.5
 * L/B = 2 → -0.3
 * L/B ≥ 4 → -0.2
 */
function getCpLeeward(L, B) {
  var r = L / B;
  if (r <= 1) return -0.5;
  if (r <= 2) return lerp(-0.5, -0.3, (r - 1));
  if (r <= 4) return lerp(-0.3, -0.2, (r - 2) / 2);
  return -0.2;
}

/* ---- 外風壓係數 Cp — 平屋頂（MWFRS，θ ≤ 10°）---- */
/**
 * 依 h/depth 比值，回傳迎風半與背風半的 Cp
 * h/depth ≤ 0.25 → ww=-0.7, lw=-0.3
 * h/depth = 0.50 → ww=-0.9, lw=-0.5
 * h/depth ≥ 1.00 → ww=-1.3, lw=-0.7
 * 迎風半另有替代值 -0.18 須另行檢核
 *
 * @param {number} h     - 建物高度 (m)
 * @param {number} depth - 順風向深度 (m)
 * @returns {{ ww:number, lw:number }}
 */
function getCpRoofFlat(h, depth) {
  var r = h / depth;
  var ww, lw;
  if (r <= 0.25) {
    ww = -0.7; lw = -0.3;
  } else if (r <= 0.5) {
    ww = lerp(-0.7, -0.9, (r - 0.25) / 0.25);
    lw = lerp(-0.3, -0.5, (r - 0.25) / 0.25);
  } else if (r <= 1.0) {
    ww = lerp(-0.9, -1.3, (r - 0.5) / 0.5);
    lw = lerp(-0.5, -0.7, (r - 0.5) / 0.5);
  } else {
    ww = -1.3; lw = -0.7;
  }
  return { ww: ww, lw: lw };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/* ---- 設計風壓 p（kgf/m²）---- */
/**
 * p = q × G × Cp − qi × (±GCpi)
 *
 * @param {number} q        - 外風速壓 q(z) 或 q(h) (kgf/m²)
 * @param {number} G        - 陣風反應因子
 * @param {number} Cp       - 外風壓係數
 * @param {number} qi       - 內風速壓，通常 = q(h) (kgf/m²)
 * @param {number} gcpiSign - +1 或 -1
 * @returns {number} 設計風壓 (kgf/m²)，正=向內，負=向外（吸力）
 */
function calcDesignPressure(q, G, Cp, qi, gcpiSign) {
  return q * G * Cp - qi * gcpiSign * GCpi_ENCLOSED;
}

/**
 * 計算一個風向的完整 MWFRS 風壓
 *
 * @param {object} params
 * @param {number} params.B       - 垂直風向寬度 (m)
 * @param {number} params.L       - 順風向深度 (m)
 * @param {number} params.H       - 建物高度 (m)
 * @param {number} params.interval- 高度間距 (m)
 * @param {string} params.terrain - 地況
 * @param {number} params.Kzt
 * @param {number} params.I       - 用途係數
 * @param {number} params.V10C    - V10(C) (m/s)
 * @returns {object} 完整結果
 */
function calcMWFRS(params) {
  var t = TERRAIN[params.terrain];
  var alpha = t.alpha, zg = t.zg;
  var H = params.H, B = params.B, L = params.L;

  /* q(h) */
  var KzH = calcKz(H, alpha, zg);
  var qH  = calcQz(KzH, params.Kzt, params.I, params.V10C);

  /* G */
  var gustResult = calcGustFactor(H, B, params.terrain);
  var G = gustResult.G;

  /* Cp */
  var cpLeeward = getCpLeeward(L, B);
  var cpRoof    = getCpRoofFlat(H, L);

  /* 迎風面各高度壓力 */
  var windwardRows = [];
  var z = params.interval;
  while (z <= H + 0.001) {
    var Kz = calcKz(z, alpha, zg);
    var qz = calcQz(Kz, params.Kzt, params.I, params.V10C);
    windwardRows.push({
      z: Math.round(z * 100) / 100,
      Kz: Kz,
      qz: qz,
      pPlus:  calcDesignPressure(qz, G, CP_WINDWARD, qH, +1),
      pMinus: calcDesignPressure(qz, G, CP_WINDWARD, qH, -1)
    });
    z = Math.round((z + params.interval) * 100) / 100;
  }
  /* 確保包含 H */
  var last = windwardRows[windwardRows.length - 1];
  if (!last || Math.abs(last.z - H) > 0.01) {
    var KzH2 = calcKz(H, alpha, zg);
    var qzH  = calcQz(KzH2, params.Kzt, params.I, params.V10C);
    windwardRows.push({
      z: H, Kz: KzH2, qz: qzH,
      pPlus:  calcDesignPressure(qzH, G, CP_WINDWARD, qH, +1),
      pMinus: calcDesignPressure(qzH, G, CP_WINDWARD, qH, -1)
    });
  }

  /* 其他面（均使用 q(h)） */
  function surfaceP(Cp) {
    return {
      Cp: Cp,
      pPlus:  calcDesignPressure(qH, G, Cp, qH, +1),
      pMinus: calcDesignPressure(qH, G, Cp, qH, -1)
    };
  }

  return {
    qH: qH, KzH: KzH, G: G,
    gustDetail: gustResult,
    LoverB: L / B,
    HoverL: H / L,
    cpLeeward: cpLeeward,
    cpRoofWW: cpRoof.ww,
    cpRoofLW: cpRoof.lw,
    windward: windwardRows,
    leeward: surfaceP(cpLeeward),
    side:    surfaceP(CP_SIDE),
    roofWW:  surfaceP(cpRoof.ww),
    roofLW:  surfaceP(cpRoof.lw)
  };
}
