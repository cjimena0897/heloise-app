import { defineConfig, devices } from '@playwright/test';

// Pruebas del modo nube contra los emuladores de Firebase (auth :9099, firestore :8080).
// Requiere tener los emuladores corriendo con las reglas de firestore.rules:
//   npx firebase emulators:start --only auth,firestore --project demo-ajvc
//   npm run test:nube
export default defineConfig({
  testDir: 'tests/nube',
  timeout: 60_000,
  expect: { timeout: 12_000 },
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4175', trace: 'off', ...devices['iPhone 13'], browserName: 'chromium' },
  webServer: {
    command: 'VITE_FIREBASE_EMULATOR=1 npx vite build --outDir .e2e-dist-nube --emptyOutDir && npx vite preview --outDir .e2e-dist-nube --port 4175 --strictPort',
    url: 'http://localhost:4175',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
