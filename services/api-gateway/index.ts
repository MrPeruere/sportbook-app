import fs from 'fs';
import http from 'http';
import path from 'path';
import { buildSchema, graphql } from 'graphql';
import { readJsonBody, sendJson } from '../../shared/http-utils';
import { RateLimiter } from './rate-limiter';
import { GatewayContext, rootResolvers } from './resolvers';

const schemaPath = path.join(__dirname, 'schema.graphql');
const schemaSource = fs.readFileSync(schemaPath, 'utf8');
const schema = buildSchema(schemaSource);
const rateLimiter = new RateLimiter(30, 60);

export async function startApiGateway(port = Number(process.env.GATEWAY_PORT || 4000)): Promise<http.Server> {
  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const url = new URL(req.url || '/', 'http://localhost');

    if (method === 'OPTIONS') {
      sendJson(res, 204, {});
      return;
    }

    if (method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, { service: 'api-gateway', status: 'ok' });
      return;
    }

    if (method === 'GET' && url.pathname === '/schema.graphql') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(schemaSource);
      return;
    }

    if (method === 'POST' && url.pathname === '/graphql') {
      const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || 'local';
      if (!rateLimiter.allow(clientIp)) {
        sendJson(res, 429, { errors: [{ message: 'Превышен лимит запросов (30 req/s)' }] });
        return;
      }

      try {
        const body = await readJsonBody<{
          query: string;
          variables?: Record<string, unknown>;
          operationName?: string;
        }>(req);

        if (!body.query) {
          sendJson(res, 400, { errors: [{ message: 'Отсутствует поле query в GraphQL-запросе' }] });
          return;
        }

        const contextValue: GatewayContext = {
          authHeader: req.headers.authorization,
        };

        const result = await graphql({
          schema,
          source: body.query,
          rootValue: rootResolvers,
          contextValue,
          variableValues: body.variables,
          operationName: body.operationName,
        });

        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, 400, { errors: [{ message: (err as Error).message }] });
      }
      return;
    }

    sendJson(res, 404, { error: 'Not Found' });
  });

  await new Promise<void>((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      console.log(`[api-gateway] GraphQL endpoint listening on :${port}/graphql`);
      resolve();
    });
  });
  return server;
}

if (require.main === module) {
  void startApiGateway();
}
