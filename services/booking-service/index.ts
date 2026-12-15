import http from 'http';
import { BookingController } from './controllers/booking.controller';
import { BookingModel } from './models/booking.model';
import { BookingService } from './services/booking.service';

export async function startBookingService(port = Number(process.env.BOOKING_PORT || 4003)): Promise<http.Server> {
  const model = new BookingModel();
  const service = new BookingService(model);
  await service.init();
  const controller = new BookingController(service);

  const server = http.createServer((req, res) => {
    void controller.handle(req, res);
  });

  await new Promise<void>((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      console.log(`[booking-service] listening on :${port}`);
      resolve();
    });
  });
  return server;
}

if (require.main === module) {
  void startBookingService();
}
