const { CamEngine } = require(process.argv[2]);
const fs = require('fs'), path = require('path'), http = require('http');
const pw = process.env.CAM_PASS;  // kamera paroli: set CAM_PASS=...
const dir = process.argv[3]; fs.mkdirSync(dir, { recursive: true });
const hosts = (process.argv[4] || '192.168.1.34').split(',');
fs.writeFileSync(path.join(dir, 'chinor-cams.json'), JSON.stringify({ seq: hosts.length, cams: hosts.map((h, i) => ({
  id: i + 1, host: h, port: 554, username: 'admin', password: 'b64:' + Buffer.from(pw).toString('base64'),
  main_path: '/Streaming/Channels/101', sub_path: '/Streaming/Channels/102', enabled: true })) }));
const e = new CamEngine({ dataDir: dir, resourcesPath: process.argv[5] });
function watch(url, ms) {
  return new Promise((resolve) => {
    const t0 = Date.now(); const fr = [];
    const req = http.get(url, (res) => {
      res.on('data', (ch) => { let i = -1; while ((i = ch.indexOf('--chinorcam', i + 1)) >= 0) fr.push(Date.now() - t0); });
    });
    req.on('error', () => {});
    setTimeout(() => { req.destroy(); const n = fr.length; const span = n > 1 ? (fr[n - 1] - fr[0]) / 1000 : 0;
      resolve({ first: n ? (fr[0] / 1000).toFixed(1) + 's' : 'yo\'q', fps: span ? ((n - 1) / span).toFixed(1) : 0 }); }, ms);
  });
}
(async () => {
  await e.start(); await e.ffmpeg(); const bases = await e.camBases();
  for (let i = 0; i < hosts.length; i++) {
    const id = i + 1, u = (p) => `${bases[id]}/cam/${id}/live.mjpg?t=${e.token}&p=${p}`;
    const g = await watch(u('grid'), 7000);                  // to'r (shunda camOk bo'ladi)
    e.focus(id, 'full');
    const f = await watch(u('full'), 16000);                 // kattalashtirish
    const left = [...e.workers.keys()].join(',');
    e.focus(id, 'hi');
    const h = await watch(u('hi'), 14000);                   // yaqinlashtirish
    console.log(`${hosts[i]}: to'r 1-kadr ${g.first} (${g.fps} fps) | katta: toza 1-kadr ${f.first}, ${f.fps} fps | zoom: 1-kadr ${h.first}, ${h.fps} fps | focus'dan keyin ishchilar: ${left}`);
    e.stopAll();
  }
  process.exit(0);
})();
