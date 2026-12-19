import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { startLocalCluster } from '../scripts/start-local';

const TEST_PORT = 8089;
const ENDPOINT = `http://127.0.0.1:${TEST_PORT}/graphql`;

async function gql<T = Record<string, unknown>>(
  query: string,
  variables?: Record<string, unknown>,
  token?: string
): Promise<{ data?: T; errors?: Array<{ message: string }> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch(ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
  });
  return (await resp.json()) as { data?: T; errors?: Array<{ message: string }> };
}

async function runTests(): Promise<void> {
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sportbook-test-'));
  process.env.LOCAL_DATA_DIR = tempDataDir;
  process.env.AUTH_PORT = '4101';
  process.env.FACILITY_PORT = '4102';
  process.env.BOOKING_PORT = '4103';
  process.env.GATEWAY_PORT = '4100';
  process.env.AUTH_SERVICE_URL = 'http://127.0.0.1:4101';
  process.env.FACILITY_SERVICE_URL = 'http://127.0.0.1:4102';
  process.env.BOOKING_SERVICE_URL = 'http://127.0.0.1:4103';

  const cluster = await startLocalCluster(TEST_PORT);
  const results: Array<{ id: string; name: string; status: string }> = [];

  try {
    // TC-01: Регистрация, аутентификация и проверка профиля me (HS256 JWT)
    {
      const regRes = await gql<{ register: { accessToken: string; user: { email: string; role: string } } }>(
        `mutation($email: String!, $password: String!, $fullName: String!) {
          register(email: $email, password: $password, fullName: $fullName, role: client) {
            accessToken
            user { id email fullName role }
          }
        }`,
        { email: 'new.athlete@sportbook.ru', password: 'Password123!', fullName: 'Иван Петров' }
      );
      assert(!regRes.errors, `register failed: ${JSON.stringify(regRes.errors)}`);
      const token = regRes.data!.register.accessToken;
      assert(token.split('.').length === 3, 'JWT должен состоять из 3 частей');

      const meRes = await gql<{ me: { email: string; role: string } }>(`query { me { id email role } }`, undefined, token);
      assert.strictEqual(meRes.data!.me.email, 'new.athlete@sportbook.ru');
      assert.strictEqual(meRes.data!.me.role, 'client');
      results.push({ id: 'TC-01', name: 'Регистрация, вход и проверка профиля (HS256 JWT)', status: 'PASSED' });
    }

    // Авторизация предзаполненных ролей client и manager
    const clientLogin = await gql<{ login: { accessToken: string } }>(
      `mutation { login(email: "client@sportbook.ru", password: "Sport123!") { accessToken } }`
    );
    const clientToken = clientLogin.data!.login.accessToken;

    const managerLogin = await gql<{ login: { accessToken: string } }>(
      `mutation { login(email: "manager@sportbook.ru", password: "Sport123!") { accessToken } }`
    );
    const managerToken = managerLogin.data!.login.accessToken;

    // TC-02: Контроль ролевого доступа (RBAC)
    {
      const forbiddenRes = await gql(
        `mutation {
          createFacility(
            name: "Неавторизованный зал"
            sportType: "Волейбол"
            surface: "ПВХ"
            address: "ул. Тестовая, 1"
            description: "Тест RBAC"
            capacity: 12
            hourlyRate: 2500
          ) { id }
        }`,
        undefined,
        clientToken
      );
      assert(forbiddenRes.errors && forbiddenRes.errors.length > 0, 'Клиенту должно быть запрещено создавать площадки');
      assert(
        forbiddenRes.errors[0].message.includes('только менеджеру'),
        `Ожидалось сообщение RBAC, получено: ${forbiddenRes.errors[0].message}`
      );
      results.push({ id: 'TC-02', name: 'Контроль ролевого доступа (RBAC 403 для роли client)', status: 'PASSED' });
    }

    let createdFacilityId = '';

    // TC-03: Создание площадки менеджером, автогенерация slug и ревизия v1
    {
      const createRes = await gql<{
        createFacility: { id: string; slug: string; currentRevision: number; status: string };
      }>(
        `mutation {
          createFacility(
            name: "Крытый корт «Энергия»"
            sportType: "Большой теннис"
            surface: "Хард"
            address: "ул. Удальцова, д. 40"
            description: "Новый крытый корт с профессиональным освещением"
            capacity: 4
            hourlyRate: 3100
            openHour: 8
            closeHour: 22
          ) { id slug currentRevision status }
        }`,
        undefined,
        managerToken
      );
      assert(!createRes.errors, `createFacility failed: ${JSON.stringify(createRes.errors)}`);
      const fac = createRes.data!.createFacility;
      createdFacilityId = fac.id;
      assert(fac.slug.includes('energiya'), `Некорректный транслитерированный slug: ${fac.slug}`);
      assert.strictEqual(fac.currentRevision, 1);
      assert.strictEqual(fac.status, 'active');
      results.push({ id: 'TC-03', name: 'Создание площадки менеджером, генерация slug и ревизия v1', status: 'PASSED' });
    }

    // TC-04: Обновление тарифа площадки и версионирование расписания (v1 -> v2)
    {
      const updRes = await gql<{ updateFacility: { currentRevision: number; hourlyRate: number } }>(
        `mutation($id: ID!) {
          updateFacility(id: $id, hourlyRate: 3400, closeHour: 23, changeNote: "Сезонное обновление тарифа") {
            id currentRevision hourlyRate closeHour
          }
        }`,
        { id: createdFacilityId },
        managerToken
      );
      assert(!updRes.errors, `updateFacility failed: ${JSON.stringify(updRes.errors)}`);
      assert.strictEqual(updRes.data!.updateFacility.currentRevision, 2);
      assert.strictEqual(updRes.data!.updateFacility.hourlyRate, 3400);

      const revRes = await gql<{ facilityRevisions: Array<{ version: number; hourlyRate: number }> }>(
        `query($id: ID!) { facilityRevisions(facilityId: $id) { version hourlyRate changeNote } }`,
        { id: createdFacilityId }
      );
      assert.strictEqual(revRes.data!.facilityRevisions.length, 2);
      assert.strictEqual(revRes.data!.facilityRevisions[0].version, 2);
      assert.strictEqual(revRes.data!.facilityRevisions[1].version, 1);
      results.push({ id: 'TC-04', name: 'Изменение тарифа и история ревизий расписания (v1..v2)', status: 'PASSED' });
    }

    // TC-05: Стратегия Cache-Aside при поиске и фильтрации каталога площадок
    {
      const statsBefore = await gql<{ platformStats: { cache: { hits: number; misses: number } } }>(
        `query { platformStats { cache { backend hits misses invalidations } } }`
      );
      const hitsBefore = statsBefore.data!.platformStats.cache.hits;

      await gql(`query { facilities(sportType: "Большой теннис", status: active) { id name hourlyRate } }`);
      await gql(`query { facilities(sportType: "Большой теннис", status: active) { id name hourlyRate } }`);

      const statsAfter = await gql<{ platformStats: { cache: { hits: number } } }>(
        `query { platformStats { cache { hits } } }`
      );
      assert(
        statsAfter.data!.platformStats.cache.hits > hitsBefore,
        `Ожидался рост Cache-Aside hits (${hitsBefore} -> ${statsAfter.data!.platformStats.cache.hits})`
      );
      results.push({ id: 'TC-05', name: 'Поиск, фильтрация каталога и кэширование Cache-Aside', status: 'PASSED' });
    }

    let createdBookingId = '';

    // TC-06: Создание бронирования и защита от двойного бронирования (409 Conflict)
    {
      const bkgRes = await gql<{
        createBooking: { id: string; status: string; totalPrice: number };
      }>(
        `mutation($fid: ID!) {
          createBooking(facilityId: $fid, date: "2026-12-10", startHour: 14, endHour: 16, participants: 2, equipmentNote: "Ракетки 2 шт.") {
            id status totalPrice
          }
        }`,
        { fid: createdFacilityId },
        clientToken
      );
      assert(!bkgRes.errors, `createBooking failed: ${JSON.stringify(bkgRes.errors)}`);
      createdBookingId = bkgRes.data!.createBooking.id;
      assert.strictEqual(bkgRes.data!.createBooking.status, 'pending');
      assert.strictEqual(bkgRes.data!.createBooking.totalPrice, 6800); // 2 часа * 3400 руб.

      // Попытка пересекающегося бронирования 15:00-17:00
      const conflictRes = await gql(
        `mutation($fid: ID!) {
          createBooking(facilityId: $fid, date: "2026-12-10", startHour: 15, endHour: 17, participants: 2) { id }
        }`,
        { fid: createdFacilityId },
        clientToken
      );
      assert(conflictRes.errors && conflictRes.errors.length > 0, 'Должен сработать запрет пересечения слотов');
      assert(
        conflictRes.errors[0].message.includes('Конфликт расписания'),
        `Ожидалось сообщение о конфликте, получено: ${conflictRes.errors[0].message}`
      );
      results.push({ id: 'TC-06', name: 'Создание бронирования и защита от двойного бронирования', status: 'PASSED' });
    }

    // TC-07: Конечный автомат бронирования (pending -> confirmed -> completed) и RBAC
    {
      const clientConfirmErr = await gql(
        `mutation($id: ID!) { transitionBookingStatus(id: $id, status: confirmed) { id status } }`,
        { id: createdBookingId },
        clientToken
      );
      assert(clientConfirmErr.errors && clientConfirmErr.errors.length > 0, 'Клиент не может подтверждать заявку');

      const confirmed = await gql<{ transitionBookingStatus: { status: string } }>(
        `mutation($id: ID!) { transitionBookingStatus(id: $id, status: confirmed) { id status } }`,
        { id: createdBookingId },
        managerToken
      );
      assert.strictEqual(confirmed.data!.transitionBookingStatus.status, 'confirmed');

      const completed = await gql<{ transitionBookingStatus: { status: string } }>(
        `mutation($id: ID!) { transitionBookingStatus(id: $id, status: completed) { id status } }`,
        { id: createdBookingId },
        managerToken
      );
      assert.strictEqual(completed.data!.transitionBookingStatus.status, 'completed');

      const invalidBack = await gql(
        `mutation($id: ID!) { transitionBookingStatus(id: $id, status: pending) { id status } }`,
        { id: createdBookingId },
        managerToken
      );
      assert(invalidBack.errors && invalidBack.errors.length > 0, 'Недопустимый переход completed -> pending должен отклоняться');
      results.push({ id: 'TC-07', name: 'Конечный автомат статусов бронирования (State Machine)', status: 'PASSED' });
    }

    // TC-08: Отзывы, модерация и агрегированные метрики комплекса (platformStats)
    {
      const addRev = await gql<{ addReview: { id: string; status: string } }>(
        `mutation($fid: ID!) {
          addReview(facilityId: $fid, rating: 5, comment: "Превосходное покрытие и яркий свет!") { id status }
        }`,
        { fid: createdFacilityId },
        clientToken
      );
      assert.strictEqual(addRev.data!.addReview.status, 'pending');

      const modRev = await gql<{ moderateReview: { status: string } }>(
        `mutation($id: ID!) { moderateReview(id: $id, status: approved) { id status } }`,
        { id: addRev.data!.addReview.id },
        managerToken
      );
      assert.strictEqual(modRev.data!.moderateReview.status, 'approved');

      const stats = await gql<{
        platformStats: { totalFacilities: number; completedBookings: number; totalRevenue: number };
      }>(
        `query { platformStats { totalFacilities activeFacilities totalBookings completedBookings totalRevenue } }`
      );
      assert(stats.data!.platformStats.totalFacilities >= 6);
      assert(stats.data!.platformStats.completedBookings >= 2);
      assert(stats.data!.platformStats.totalRevenue >= 20000);
      results.push({ id: 'TC-08', name: 'Отзывы, модерация и агрегированные метрики комплекса', status: 'PASSED' });
    }

    // TC-09: Одновременный параллельный прогон двух пересекающихся броней (14:00-16:00 и 15:00-17:00)
    {
      const raceDate = '2026-12-12';
      const [resA, resB] = await Promise.all([
        gql<{ createBooking: { id: string; startHour: number; endHour: number; status: string } }>(
          `mutation($fid: ID!, $d: String!) {
            createBooking(facilityId: $fid, date: $d, startHour: 14, endHour: 16, participants: 2) {
              id startHour endHour status
            }
          }`,
          { fid: createdFacilityId, d: raceDate },
          clientToken
        ),
        gql<{ createBooking: { id: string; startHour: number; endHour: number; status: string } }>(
          `mutation($fid: ID!, $d: String!) {
            createBooking(facilityId: $fid, date: $d, startHour: 15, endHour: 17, participants: 2) {
              id startHour endHour status
            }
          }`,
          { fid: createdFacilityId, d: raceDate },
          clientToken
        ),
      ]);

      const successes = [resA, resB].filter((r) => !r.errors && r.data?.createBooking?.id);
      const conflicts = [resA, resB].filter(
        (r) => r.errors && r.errors.length > 0 && r.errors[0].message.includes('Конфликт расписания')
      );

      assert.strictEqual(successes.length, 1, `Ровно 1 параллельный запрос должен победить, получено ${successes.length}`);
      assert.strictEqual(conflicts.length, 1, `Ровно 1 параллельный запрос должен получить 409 Conflict, получено ${conflicts.length}`);

      const dayBookings = await gql<{ bookings: Array<{ id: string }> }>(
        `query($fid: ID!, $d: String!) { bookings(facilityId: $fid, date: $d) { id } }`,
        { fid: createdFacilityId, d: raceDate },
        clientToken
      );
      assert.strictEqual(dayBookings.data!.bookings.length, 1, 'В БД должна сохраниться ровно одна бронь на спорную дату');

      results.push({
        id: 'TC-09',
        name: 'Параллельная гонка 14:00-16:00 и 15:00-17:00 (1 создан / 1 отказ 409)',
        status: 'PASSED',
      });
    }

    // TC-10: Замер целевого p95 каталога (без кэша и из кэша Cache-Aside, NFR-01)
    let p95DbMs = 0;
    let p95CacheMs = 0;
    {
      const percentile95 = (samples: number[]): number => {
        const sorted = [...samples].sort((a, b) => a - b);
        const idx = Math.max(0, Math.ceil(0.95 * sorted.length) - 1);
        return Number(sorted[idx].toFixed(2));
      };

      // Сбрасываем/обновляем токен-бакет лимитера (burst=45, 30 req/s) перед серией замеров p95
      await new Promise((resolve) => setTimeout(resolve, 1100));

      const dbLatencies: number[] = [];
      for (let i = 0; i < 20; i += 1) {
        const maxRate = 5000 + i;
        const t0 = performance.now();
        const r = await gql(`query($r: Int!) { facilities(status: active, maxRate: $r) { id name hourlyRate } }`, { r: maxRate });
        dbLatencies.push(performance.now() - t0);
        assert(!r.errors, `Ошибка холодного запроса каталога: ${JSON.stringify(r.errors)}`);
      }

      await new Promise((resolve) => setTimeout(resolve, 1100));

      // Прогрев кэша и серия из 20 запросов с Cache-Aside hit
      await gql(`query { facilities(status: active) { id name hourlyRate } }`);
      const cacheLatencies: number[] = [];
      for (let i = 0; i < 20; i += 1) {
        const t0 = performance.now();
        const r = await gql(`query { facilities(status: active) { id name hourlyRate } }`);
        cacheLatencies.push(performance.now() - t0);
        assert(!r.errors, `Ошибка кэшированного запроса каталога: ${JSON.stringify(r.errors)}`);
      }

      p95DbMs = percentile95(dbLatencies);
      p95CacheMs = percentile95(cacheLatencies);
      assert(p95DbMs <= 320, `p95 без кэша (${p95DbMs} мс) превысил порог NFR-01 (320 мс)`);
      assert(p95CacheMs <= 110, `p95 из кэша (${p95CacheMs} мс) превысил порог NFR-01 (110 мс)`);

      results.push({
        id: 'TC-10',
        name: `Замер p95 каталога NFR-01: кэш=${p95CacheMs} мс (<=110), БД=${p95DbMs} мс (<=320)`,
        status: 'PASSED',
      });
    }

    console.log('\n=== РЕЗУЛЬТАТЫ ИНТЕГРАЦИОННОГО ТЕСТИРОВАНИЯ SPORTBOOK ===');
    for (const r of results) {
      console.log(`[${r.status}] ${r.id}: ${r.name}`);
    }
    console.log(`Метрики NFR-01: p95(cache)=${p95CacheMs} мс | p95(db)=${p95DbMs} мс`);
    console.log(`Итого: ${results.length}/${results.length} (100% PASSED)\n`);
  } finally {
    await cluster.closeAll();
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('Integration tests FAILED:', err);
  process.exit(1);
});
