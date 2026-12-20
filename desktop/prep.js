// 웹 앱 파일(저장소 루트)을 desktop/app 으로 복사합니다. start/build 때 자동 실행.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(__dirname, 'app');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'style.css', 'music.js', 'score.js', 'app.js', 'manifest.webmanifest', 'icons', 'vendor'])
  fs.cpSync(path.join(root, f), path.join(out, f), { recursive: true });
console.log('웹 앱 파일 복사 완료');
