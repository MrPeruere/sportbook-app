import fs from 'fs';
import http from 'http';
import path from 'path';
import { startApiGateway } from '../services/api-gateway';
import { startAuthService } from '../services/auth-service';
import { startBookingService } from '../services/booking-service';
import { startFacilityService } from '../services/facility-service';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

export interface LocalCluster {
  port: number;
  closeAll: () => Promise<void>;
}

export async function startLocalCluster(edgePort = Number(process.env.PORT || 8080)): Promise<LocalCluster> {
  const authServer = await startAuthService(Number(process.env.AUTH_PORT || 4001));
  const facilityServer = await startFacilityService(Number(process.env.FACILITY_PORT || 4002));
  const bookingServer = await startBookingService(Number(process.env.BOOKING_PORT || 4003));
  const gatewayPort = Number(process.env.GATEWAY_PORT || 4000);
  const gatewayServer = await startApiGateway(gatewayPort);

  const distDir = path.resolve(__dirname, '../frontend/dist');

  const edgeServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${edgePort}`);

    if (reqUrl.pathname === '/graphql' || reqUrl.pathname === '/schema.graphql' || reqUrl.pathname === '/health') {
      const proxyReq = http.request(
        {
          hostname: '127.0.0.1',
          port: gatewayPort,
          path: req.url,
          method: req.method,
          headers: req.headers,
        },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
          proxyRes.pipe(res, { end: true });
        }
      );
      proxyReq.on('error', (err) => {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Gateway proxy error: ${err.message}` }));
      });
      req.pipe(proxyReq, { end: true });
      return;
    }

    // Статическая раздача SPA (аналог Nginx frontend_spa)
    const relPath = reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname.replace(/^\/+/, '');
    let filePath = path.join(distDir, relPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }
    if (!fs.existsSync(filePath)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Frontend bundle not found. Run npm --prefix frontend run build');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise<void>((resolve) => {
    edgeServer.listen(edgePort, '127.0.0.1', () => {
      console.log(`[edge-proxy] SportBook доступен по адресу http://127.0.0.1:${edgePort}`);
      console.log(`[edge-proxy] GraphQL endpoint: http://127.0.0.1:${edgePort}/graphql`);
      resolve();
    });
  });

  const servers = [edgeServer, gatewayServer, bookingServer, facilityServer, authServer];
  return {
    port: edgePort,
    closeAll: async () => {
      await Promise.all(
        servers.map(
          (srv) =>
            new Promise<void>((resolve) => {
              srv.close(() => resolve());
            })
        )
      );
    },
  };
}

if (require.main === module) {
  void startLocalCluster();
}
