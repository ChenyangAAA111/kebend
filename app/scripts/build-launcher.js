'use strict';
/**
 * 编译交付包用的便携启动器（build\启动课业本.exe）。
 * 用系统自带 .NET Framework 的 csc.exe，无需额外依赖。
 * 用法：npm run launcher
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const appRoot = path.join(__dirname, '..');
const buildDir = path.join(appRoot, 'build');
const projRoot = path.join(appRoot, '..');

const candidates = [
  path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')
];
const csc = candidates.find((p) => fs.existsSync(p));
if (!csc) {
  console.error('[launcher] 未找到 csc.exe，无法编译启动器');
  process.exit(1);
}

const src = path.join(buildDir, 'launcher.cs');
const ico = path.join(projRoot, '课业本.ico');
const out = path.join(buildDir, '启动课业本.exe');

const args = ['/nologo', '/target:winexe', '/optimize+'];
if (fs.existsSync(ico)) args.push('/win32icon:' + ico);
args.push('/out:' + out, src);

execFileSync(csc, args, { stdio: 'inherit' });
const size = fs.statSync(out).size;
console.log('[launcher] 已生成 ' + out + ' (' + size + ' 字节)');