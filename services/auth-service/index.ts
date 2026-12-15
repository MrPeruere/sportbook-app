import http from 'http';
import { AuthController } from './controllers/auth.controller';
import { UserModel } from './models/user.model';
import { AuthService } from './services/auth.service';

export async function startAuthService(port = Number(process.env.AUTH_PORT || 4001)): Promise<http.Server> {
  const model = new UserModel();
  const service = new AuthService(model);
  await service.init();
  const controller = new AuthController(service);

  const server = http.createServer((req, res) => {
    void controller.handle(req, res);
  });

  await new Promise<void>((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      console.log(`[auth-service] listening on :${port}`);
      resolve();
    });
  });
  return server;
}

if (require.main === module) {
  void startAuthService();
}
