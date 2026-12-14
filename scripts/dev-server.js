#!/usr/bin/env node
/**
 * Zero-dependency LAN dev server for testing Back on Track on mobile phones
 * (iOS Safari / Android Chrome / WeChat Browser) over local Wi-Fi.
 *
 * Usage: node scripts/dev-server.js [port]
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const ROOT = path.join(__dirname, '..', 'minigame');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
};

function getLanIps() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || '/').split('?')[0];
  let relPath = decodeURIComponent(cleanUrl === '/' ? '/index.html' : cleanUrl);
  const absPath = path.normalize(path.join(ROOT, relPath));

  if (!absPath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(absPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(absPath).toLowerCase();
    const mime = MIME[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-store',
      'Content-Length': stat.size,
    });
    fs.createReadStream(absPath).pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLanIps();
  console.log('\n✈️  Back on Track · 海岛空管 试玩服务已启动！\n');
  console.log(`   电脑本地预览:  http://localhost:${PORT}`);
  if (ips.length > 0) {
    ips.forEach((ip) => {
      console.log(`   手机同一Wi-Fi: http://${ip}:${PORT}`);
    });
  } else {
    console.log('   (未检测到局域网 IP，请确认电脑已连接 Wi-Fi)');
  }
  console.log('\n   微信开发者工具: 直接导入项目根目录 (project.config.json) 即可扫码真机预览。\n');
});
