import { defineConfig, devices } from '@playwright/test';

// Pruebas de punta a punta. La app se compila en modo local (sin Firebase) para probar sin cuentas.
//   npm run test:e2e
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  reporter: [['list']],
  globalSetup: './tests/e2e/global-setup.js',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    ...devices['iPhone 13'],
    browserName: 'chromium',
  },
  webServer: {
    command: 'VITE_LOCAL_ONLY=1 npx vite build --outDir .e2e-dist --emptyOutDir && npx vite preview --outDir .e2e-dist --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
