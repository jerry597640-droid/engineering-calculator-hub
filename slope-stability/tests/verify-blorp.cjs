const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(require.resolve('../../shared/blorp/blorp-tw.js'), 'utf8'), context);
const { 圓弧滑動邊坡分析 } = context.BlorpTW;
const slope = {
  坡高_m: 10, 坡面角度_deg: 26.565, 凝聚力_kPa: 3, 摩擦角_deg: 19.6,
  單位重_kN_m3: 20, 堅硬層深度_m: 20, 坡後水位高_m: 0, 坡頂均布超載_kPa: 0,
};
const r = 圓弧滑動邊坡分析(slope);
assert.ok(Math.abs(r.Bishop安全係數 - 0.985) <= 0.985 * 0.02, String(r.Bishop安全係數));
assert.ok([r.Fellenius安全係數, r.臨界圓心.x_m, r.臨界圓心.y_m, r.臨界半徑_m].every(Number.isFinite));
assert.ok(r.臨界半徑_m > 0);
assert.throws(() => 圓弧滑動邊坡分析({ ...slope, 坡面角度_deg: 90 }), /坡面角度/);
console.log('B1', r);
