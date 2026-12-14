import { defineConfig, devices } from '@playwright/test';

// Gera os prints do README (docs/prints) com um perfil fictício.
//
// Isolamento: o Vite sobe numa porta própria (outra origem, logo outro
// localStorage/IndexedDB) e aponta para um agente numa porta onde nada escuta.
// Todas as chamadas ao agente são respondidas pelo próprio teste com dados de
// demonstração (prints/demo-data.ts): nada lê a área de transferência, os
// arquivos recentes ou as pastas de quem gera os prints.
//
// Uso: npm run prints   (usa o Microsoft Edge instalado)

const APP_PORT = 4180;
export const FAKE_AGENT_PORT = 5399;

export default defineConfig({
  testDir: './prints',
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    ...devices['Desktop Edge'],
    channel: 'msedge',
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 1,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  webServer: {
    command: `npx vite --port ${APP_PORT} --strictPort`,
    url: `http://localhost:${APP_PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      VITE_AGENT_WS_URL: `ws://127.0.0.1:${FAKE_AGENT_PORT}/ws`,
      VITE_AGENT_HTTP_URL: `http://127.0.0.1:${FAKE_AGENT_PORT}`,
    },
  },
});
