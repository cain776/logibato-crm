import { Writable } from 'node:stream';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { createInitialAdmin, setupRequired } from './auth-accounts.ts';
import { settings } from './db.ts';

async function ask(prompt: string): Promise<string> {
  const input = createInterface({ input: stdin, output: stdout });
  try {
    return await input.question(prompt);
  } finally {
    input.close();
  }
}

/** readline의 터미널 입력 처리는 유지하고 입력 문자의 출력만 버림. 비밀번호를 인자로 받지 않음. */
async function secret(prompt: string): Promise<string> {
  const hiddenOutput = new Writable({
    write(_chunk, _encoding, next) {
      next();
    },
  });
  const input = createInterface({ input: stdin, output: hiddenOutput, terminal: true });
  stdout.write(prompt);
  try {
    return await input.question('');
  } finally {
    input.close();
    hiddenOutput.end();
    stdout.write('\n');
  }
}

try {
  if (!stdin.isTTY || !stdout.isTTY)
    throw new Error('터미널에서 node server/src/create-admin.ts를 직접 실행해주세요.');
  if (!(await setupRequired()))
    throw new Error('이미 사용 중인 관리자 계정이 있습니다. 로그인 후 계정 관리에서 추가해주세요.');
  const users = (await settings.read()).users.filter((user) => user.active);
  if (!users.length)
    throw new Error('사용 중인 담당자가 없습니다. settings.json의 담당자를 먼저 확인해주세요.');
  stdout.write(
    '첫 관리자와 연결할 담당자를 선택해주세요. 기존 업무 기록의 담당자 ID를 유지합니다.\n',
  );
  users.forEach((user, index) => stdout.write(`${index + 1}. ${user.name} (${user.id})\n`));
  const choice = (await ask('담당자 번호 또는 ID [1]: ')).trim() || '1';
  const user = users.find((item) => item.id === choice) ?? users[Number(choice) - 1];
  if (!user) throw new Error('담당자 번호 또는 ID를 확인해주세요.');
  const username = await ask('로그인 아이디 (영문·숫자·._-, 3~50자): ');
  const password = await secret('비밀번호 (4~128자, 입력 내용 숨김): ');
  if (password !== (await secret('비밀번호 확인: ')))
    throw new Error('비밀번호 확인이 일치하지 않습니다.');
  const account = await createInitialAdmin({ username, password, userId: user.id });
  stdout.write(
    `관리자 계정을 만들었습니다: ${account.username} / ${account.name}\n로그인 화면에서 접속해주세요.\n`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : '관리자 계정을 만들지 못했습니다.');
  process.exitCode = 1;
}
