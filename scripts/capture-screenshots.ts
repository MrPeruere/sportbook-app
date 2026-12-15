import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { startLocalCluster } from './start-local';

const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SCREENSHOTS_DIR = path.resolve(__dirname, '../../screenshots');

function runChrome(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(CHROME_BIN, args, { stdio: 'ignore' });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Chrome exited with code ${code}`));
    });
  });
}

async function captureAll(): Promise<void> {
  if (!fs.existsSync(SCREENSHOTS_DIR)) {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  }

  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sportbook-ui-'));
  process.env.LOCAL_DATA_DIR = tempDataDir;
  process.env.AUTH_PORT = '4211';
  process.env.FACILITY_PORT = '4212';
  process.env.BOOKING_PORT = '4213';
  process.env.GATEWAY_PORT = '4210';
  process.env.AUTH_SERVICE_URL = 'http://127.0.0.1:4211';
  process.env.FACILITY_SERVICE_URL = 'http://127.0.0.1:4212';
  process.env.BOOKING_SERVICE_URL = 'http://127.0.0.1:4213';

  const port = 8091;
  const cluster = await startLocalCluster(port);

  const pages = [
    {
      file: '01_catalog.png',
      url: `http://127.0.0.1:${port}/?role=client&tab=catalog`,
      height: 800,
    },
    {
      file: '02_facility_booking.png',
      url: `http://127.0.0.1:${port}/?role=client&tab=detail&facility=fac-101`,
      height: 840,
    },
    {
      file: '03_my_bookings.png',
      url: `http://127.0.0.1:${port}/?role=client&tab=bookings`,
      height: 760,
    },
    {
      file: '04_manager_panel.png',
      url: `http://127.0.0.1:${port}/?role=manager&tab=manager`,
      height: 840,
    },
  ];

  try {
    for (const p of pages) {
      const outPath = path.join(SCREENSHOTS_DIR, p.file);
      const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-prof-'));
      try {
        await runChrome([
          '--headless=new',
          '--disable-gpu',
          '--hide-scrollbars',
          '--no-first-run',
          '--no-default-browser-check',
          `--user-data-dir=${profileDir}`,
          `--window-size=1280,${p.height}`,
          '--virtual-time-budget=2500',
          `--screenshot=${outPath}`,
          p.url,
        ]);
        console.log(`[screenshot] saved ${outPath}`);
      } finally {
        fs.rmSync(profileDir, { recursive: true, force: true });
      }
    }
  } finally {
    await cluster.closeAll();
    fs.rmSync(tempDataDir, { recursive: true, force: true });
    process.exit(0);
  }
}

captureAll().catch((err) => {
  console.error('Screenshot capture failed:', err);
  process.exit(1);
});
