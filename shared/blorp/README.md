# blorp-engine 瀏覽器版

[上游核心](https://github.com/tgsteep/blorp-engine/tree/6c57643) 取自 6c57643e722936ef89a4182088eacc21af8e78ab。繁中包裝層取自同一工作目錄中尚未提交的檔案，以下為 SHA-256。

- src/tw/beam.ts `b52e82963c4d17e3a093068ce6e434bc79bd0e9bcf85cffe9636625a4001db57`
- src/tw/slope.ts `f61719a3c91ef8598bd1a62d5487ce244cbb0bf101a481e195fe88ba43a3490f`

使用 Node.js 24.22.1 內建型別移除功能，保留運算與註解。依相依順序合併模組，只將繁中介面公開至 globalThis.BlorpTW。從工具中心根目錄執行以下指令可重建。網站執行時無需 Node.js。

```sh
node <<'JS'
const fs = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const read = name => fs.readFileSync('../blorp-engine/src/' + name + '.ts', 'utf8');
const api = [];
let js = `/*!
 * blorp-engine | Copyright (c) 2026 TOLYA
 * SPDX-License-Identifier: AGPL-3.0-only | See LICENSE and NOTICE
 * https://github.com/tgsteep/blorp-engine/tree/6c57643 + local src/tw wrappers
 * 2026-12-25: TypeScript stripped and bundled for browsers.
 */
(() => {
'use strict';
`;
for (const name of ['civil/bearing', 'civil/beam', 'civil/slope', 'tw/beam', 'tw/slope']) {
  let src = read(name);
  if (name === 'civil/bearing') src = src.match(/^export const GW = .*$/m)[0];
  if (name.startsWith('tw/')) {
    for (const m of src.matchAll(/^export (?:function|const) ([^(: ]+)/gm)) api.push(m[1]);
  }
  src = src.replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  js += '\n// src/' + name + '.ts\n' + stripTypeScriptTypes(src)
    .replace(/ +$/gm, '').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
js += '\nglobalThis.BlorpTW = {\n  ' + api.join(',\n  ') + '\n};\n})();\n';
fs.writeFileSync('shared/blorp/blorp-tw.js', js);
JS
```

驗證指令為 `node beam-analysis/tests/verify-blorp.cjs` 與 `node slope-stability/tests/verify-blorp.cjs`。本目錄採 [AGPL-3.0-only](LICENSE)，詳見 [NOTICE](NOTICE)。
