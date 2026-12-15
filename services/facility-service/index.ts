import http from 'http';
import { CacheAsideClient } from '../../shared/cache-aside';
import { FacilityController } from './controllers/facility.controller';
import { FacilityModel } from './models/facility.model';
import { FacilityService } from './services/facility.service';

export async function startFacilityService(port = Number(process.env.FACILITY_PORT || 4002)): Promise<http.Server> {
  const model = new FacilityModel();
  const cache = new CacheAsideClient();
  const service = new FacilityService(model, cache);
  await service.init();
  const controller = new FacilityController(service);

  const server = http.createServer((req, res) => {
    void controller.handle(req, res);
  });

  await new Promise<void>((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      console.log(`[facility-service] listening on :${port}`);
      resolve();
    });
  });
  return server;
}

if (require.main === module) {
  void startFacilityService();
}
