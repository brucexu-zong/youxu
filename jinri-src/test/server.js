// 测试用的本地网站：和正式网址同样的路径结构（/youxu/jinri/ 是今日事，/youxu/holidays/CN.json 是国务院放假安排）
// skewMs：让服务器的“标准时间”故意偏一点，测试手机时间提醒；down：模拟连不上
const http = require('http'), fs = require('fs'), path = require('path');
const SITE = process.env.SITE_DIR ? path.resolve(process.env.SITE_DIR) : path.join(__dirname, '..', 'site');
const HOL = process.env.HOL_FILE ? path.resolve(process.env.HOL_FILE) : [path.join(__dirname, '..', '..', 'holidays', 'CN.json'), '/home/claude/youxu/holidays/CN.json'].find((f) => fs.existsSync(f));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.ics': 'text/calendar' };
module.exports = function start(opts = {}) {
  const log = [];
  const srv = http.createServer((req, res) => {
    log.push({ method: req.method, url: req.url, len: +(req.headers['content-length'] || 0) });
    const u = decodeURIComponent(req.url.split('?')[0]);
    let file = null;
    if (u === '/youxu/holidays/CN.json') { if (opts.down) { res.writeHead(503); return res.end(); } file = HOL; }
    else if (u.startsWith('/youxu/jinri/')) file = path.join(SITE, u.slice('/youxu/jinri/'.length) || 'index.html');
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.setHeader('Date', new Date(Date.now() + (opts.skewMs || 0)).toUTCString());
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ base: 'http://127.0.0.1:' + srv.address().port + '/youxu/jinri/', log, opts, close: () => srv.close() })));
};
