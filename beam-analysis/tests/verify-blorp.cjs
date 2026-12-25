const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(require.resolve('../../shared/blorp/blorp-tw.js'), 'utf8'), context);
const api = context.BlorpTW;
const beam = { 跨度_m: 6, E_GPa: 200, I_cm4: 8000, 均布載重_kN_m: 10 };

function check(name, actual, expected, tolerance = 0.0001) {
  assert.equal(actual.length, expected.length);
  expected.forEach((value, i) => {
    assert.ok(Math.abs(actual[i] - value) <= Math.abs(value) * tolerance,
      name + ' 預期 ' + value + '，取得 ' + actual[i]);
  });
  console.log(name, ...actual);
}

const simple = api.簡支梁均布載重(beam);
check('A1', [simple.左反力_kN, simple.右反力_kN, simple.最大彎矩_kN_m, simple.最大撓度_mm],
  [30, 30, 45, 10.546875], 0.01);
const two = api.兩跨連續梁均布載重({ ...beam, 單跨跨度_m: 6 });
check('A4', [...two.反力_kN, two.中支承彎矩_kN_m], [22.5, 75, 22.5, -45]);
const fixed = api.固端梁均布載重(beam);
check('A5', [fixed.最大負彎矩_kN_m, fixed.最大撓度_mm], [-30, 2.1094]);
const point = api.簡支梁中央集中載重({ ...beam, 集中載重_kN: 20 });
check('中央集中', [point.左反力_kN, point.右反力_kN, point.最大彎矩_kN_m, point.最大撓度_mm],
  [10, 10, 30, 5.625]);
assert.throws(() => api.簡支梁均布載重({ ...beam, 跨度_m: 0 }), /跨度/);
