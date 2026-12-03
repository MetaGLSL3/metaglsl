// End-to-end tests: npm run test:e2e (uses the installed Google Chrome)
const { defineConfig, devices } = require('@playwright/test');
module.exports = defineConfig({
  testDir: 'e2e',
  timeout: 60000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://127.0.0.1:3333', trace: 'retain-on-failure' },
  // visual references (9.10), one folder per system: fonts are not drawn the same way everywhere
  snapshotPathTemplate: '{testDir}/__screenshots__/{platform}/{arg}{ext}',
  // a missing reference is written (and reported), an existing one is compared
  updateSnapshots: 'missing',
  projects: [
    { name: 'desktop', testIgnore: /visual\.spec/, use: { ...devices['Desktop Chrome'], channel: process.env.CI ? undefined : 'chrome', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } },
    { name: 'mobile', testIgnore: /visual\.spec/, use: { ...devices['Pixel 7'], channel: process.env.CI ? undefined : 'chrome', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } },
    { name: 'visual', testMatch: /visual\.spec/, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, channel: process.env.CI ? undefined : 'chrome', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } }
  ],
  webServer: { command: 'node e2e/serve.js', url: 'http://127.0.0.1:3333/api/site', reuseExistingServer: false, timeout: 20000 }
});
