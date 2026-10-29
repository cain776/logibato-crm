import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const api = env.CRM_API_URL || 'http://127.0.0.1:5187';
  // xfwd: API가 로그인 시도 제한을 실제 접속 주소로 셀 수 있게 X-Forwarded-For를 붙임.
  const proxy = { '/api': { target: api, xfwd: true } };
  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: '127.0.0.1',
      port: 5177,
      strictPort: true,
      proxy,
      warmup: { clientFiles: ['./src/app/**/*.tsx', './src/pages/**/*.tsx'] },
    },
    preview: { host: '127.0.0.1', port: 5177, strictPort: true, proxy },
    test: {
      include: ['tests/**/*.test.{ts,tsx}'],
      environment: 'jsdom',
      pool: 'threads',
      maxWorkers: 1,
      setupFiles: ['./tests/setup.ts'],
      clearMocks: true,
    },
  };
});
