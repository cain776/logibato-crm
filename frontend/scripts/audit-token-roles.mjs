import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/**
 * 토큰은 맞게 썼지만 역할이 어긋났을 가능성이 있는 규칙을 선택자 이름으로 찾아 보여 줌.
 * 이름만으로 판단하므로 오탐이 섞일 수 있어 build를 막지 않고 사람이 확인할 목록만 출력함.
 */
const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url));
const rules = [
  [/\b(h[1-3])\b|title\b|heading\b/, 'font-size', /caption|body|sidebar/, '제목에 작은 글자 토큰'],
  [
    /(^|[\s>])th\b|thead|-head\b|--header\b/,
    'font-size',
    /body|title|heading/,
    '표 헤더에 caption보다 큰 글자',
  ],
  [
    /help|hint|note|description|footnote|guidance/,
    'font-size',
    /title|heading|display|metric/,
    '도움말에 큰 글자',
  ],
  [/error|required|invalid|danger/, 'color', /^(?!.*danger)/, '오류·필수 표시가 danger 색이 아님'],
  [/(^|[\s.])(th|thead)\b|-head\b/, 'font-weight', /regular/, '표 헤더가 regular 굵기'],
  [
    /help|hint|note|description|caption|footnote/,
    'color',
    /color-text(?:-strong)?\)|primary\)/,
    '보조 문구가 본문·주색 글자',
  ],
];

async function cssFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) return cssFiles(filename);
      return filename.endsWith('.css') ? [filename] : [];
    }),
  );
  return nested.flat();
}

let count = 0;
for (const filename of await cssFiles(sourceRoot)) {
  const relative = path.relative(sourceRoot, filename).replaceAll('\\', '/');
  let selector = '';
  (await readFile(filename, 'utf8')).split(/\r?\n/).forEach((line, index) => {
    const open = line.match(/^\s*([^\s{@][^{]*?)\s*\{\s*$/);
    if (open) selector = open[1].trim();
    const declaration = line.match(/^\s*([a-z-]+):\s*(.+?);/);
    if (!declaration) return;
    const [, property, value] = declaration;
    for (const [selectorPattern, targetProperty, valuePattern, message] of rules) {
      if (
        property === targetProperty &&
        selectorPattern.test(selector) &&
        valuePattern.test(value)
      ) {
        count += 1;
        console.log(`${message} | ${relative}:${index + 1} ${selector} { ${property}: ${value} }`);
      }
    }
  });
}
console.log(`역할 확인 후보 ${count}건 (선택자 이름 기준 추정이므로 화면 의미를 보고 판단함)`);
