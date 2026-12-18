const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  // Capture console errors
  const consoleErrors = [];
  const consoleLogs = [];
  page.on('console', msg => {
    const text = msg.text();
    if (msg.type() === 'error' || msg.type() === 'warning') {
      consoleErrors.push(text);
    } else {
      consoleLogs.push(text);
    }
  });

  // Listen for page errors
  page.on('pageerror', err => consoleErrors.push('Page error: ' + err.message));
  page.on('crash', () => console.log('PAGE CRASHED'));

  // Navigate to local server
  await page.goto('http://localhost:8000/telemetry-dashboard.html', { waitUntil: 'load', timeout: 30000 });

  // Wait for the page to load
  await page.waitForTimeout(3000);

  // Initial diagnostics via page evaluation
  const diag1 = await page.evaluate(() => {
    // Check the loop/dt values - we need to inject logging into the page
    // For now just get counts
    const pCount = document.getElementById('p-count')?.innerText;
    const fCount = document.getElementById('f-count')?.innerText;
    const phoenixCount = document.getElementById('phoenix-count')?.innerText;
    return { pCount, fCount, phoenixCount };
  });
  console.log('DIAG1:', JSON.stringify(diag1));

  // Take screenshot 1
  await page.screenshot({ path: 'frame1.png', fullPage: false });

  // Wait 1 second
  await page.waitForTimeout(1000);

  // Take screenshot 2
  await page.screenshot({ path: 'frame2.png', fullPage: false });

  // Get counts again
  const diag2 = await page.evaluate(() => {
    const pCount = document.getElementById('p-count')?.innerText;
    const fCount = document.getElementById('f-count')?.innerText;
    return { pCount, fCount };
  });
  console.log('DIAG2:', JSON.stringify(diag2));

  // Wait another second
  await page.waitForTimeout(1000);

  // Take screenshot 3
  await page.screenshot({ path: 'frame3.png', fullPage: false });

  const diag3 = await page.evaluate(() => {
    const pCount = document.getElementById('p-count')?.innerText;
    const fCount = document.getElementById('f-count')?.innerText;
    return { pCount, fCount };
  });
  console.log('DIAG3:', JSON.stringify(diag3));

  // Get console errors
  console.log('CONSOLE ERRORS:', JSON.stringify(consoleErrors.slice(0, 20)));
  console.log('CONSOLE LOGS:', JSON.stringify(consoleLogs.slice(0, 20)));

  await browser.close();
})();
