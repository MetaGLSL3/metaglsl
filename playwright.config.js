// End-to-end tests: npm run test:e2e (uses the installed Google Chrome)
const { defineConfig, devices } = require('@playwright/test');
module.exports = defineConfig({
  testDir: 'e2e',
  timeout: 60000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://127.0.0.1:3333', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: process.env.CI ? undefined : 'chrome', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: process.env.CI ? undefined : 'chrome', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } }
  ],
  webServer: { command: 'node e2e/serve.js', url: 'http://127.0.0.1:3333/api/site', reuseExistingServer: false, timeout: 20000 }
});
