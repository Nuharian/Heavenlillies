/**
 * The desktop wrapper.
 *
 * The game is a web page, and a web page cannot be opened from a file:// URL:
 * browsers block ES module imports across that origin, and the webcam is only
 * offered to a "secure context". So the app serves itself over 127.0.0.1 from
 * inside its own process — the same arrangement as serve.py, minus Python — and
 * points a window at it.
 *
 * Everything the game needs is packaged in, so this works with no network.
 */

const { app, BrowserWindow, session, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// Packaged, the game's files sit next to this script inside the app bundle.
const ROOT = path.join(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.data': 'application/octet-stream',
};

let server = null;

/** Serve the game folder, and nothing above it. */
function serve() {
  return new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
      let rel = decodeURIComponent((req.url || '/').split('?')[0]);
      if (rel === '/' || rel === '') rel = '/index.html';

      // Keep the request inside ROOT whatever it asks for.
      const target = path.join(ROOT, path.normalize(rel).replace(/^([/\\])+/, ''));
      if (!target.startsWith(ROOT)) {
        res.writeHead(403).end('no');
        return;
      }

      fs.readFile(target, (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
          return;
        }
        res.writeHead(200, {
          'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
          'Content-Length': data.length,
          'Cache-Control': 'no-store',
        });
        res.end(data);
      });
    });

    server.on('error', reject);
    // Port 0: let the OS pick a free one, so nothing can clash with it.
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function createWindow(port) {
  const win = new BrowserWindow({
    width: 1360,
    height: 840,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#cfe9f5',
    autoHideMenuBar: true,
    title: 'Heavenlillies',
    icon: path.join(ROOT, 'assets', 'icon.png'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  win.once('ready-to-show', () => win.show());
  win.loadURL(`http://127.0.0.1:${port}/`);

  // Any outside link opens in the real browser, not in the game window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  return win;
}

app.whenReady().then(async () => {
  // The game asks for the camera; grant that and refuse everything else.
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
    callback(permission === 'media');
  });
  session.defaultSession.setPermissionCheckHandler((contents, permission) => permission === 'media');

  try {
    const port = await serve();
    createWindow(port);
  } catch (error) {
    const { dialog } = require('electron');
    dialog.showErrorBox('Heavenlillies could not start', String(error));
    app.quit();
    return;
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) serve().then(createWindow);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => server?.close());
