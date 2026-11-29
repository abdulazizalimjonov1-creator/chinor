// node tools/test-cams-import.js — "⇩ Serverdan" qayta importi parolsiz kameraga parol qo'yadi
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { CamEngine } = require('../lib/cams-local.js');
const e = new CamEngine({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'cams-')) });
e.data.cams = [];
const cam = { host: '1.2.3.4', username: 'admin', main_path: '/Streaming/Channels/101' };
assert.equal(e.importFrom([cam], '').added, 1);
let r = e.importFrom([cam], 'pw1');
assert.deepEqual([r.added, r.updated, r.skipped], [0, 1, 0]);
r = e.importFrom([{ ...cam, password: 'pw2' }]);           // paroli bor — tegilmaydi
assert.deepEqual([r.updated, r.skipped], [0, 1]);
assert.equal(e._dec(JSON.parse(fs.readFileSync(e.file)).cams[0].password), 'pw1');
console.log('OK');
process.exit(0);
