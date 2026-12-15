# SportBook — Система управления бронированием спортивных залов и площадок

MVP-прототип клиент-серверного приложения по дисциплине «Архитектура клиент-серверных приложений».

## Архитектура и технологический стек
- **Архитектурный стиль**: Микросервисная архитектура + единый GraphQL API Gateway + Database per Service.
- **Паттерны проектирования**: MVC (`models/`, `services/`, `controllers/`), API Gateway, Repository (`DocumentStore`), Cache-Aside (`Redis` + автоматический in-memory fallback), State Machine (`ALLOWED_BOOKING_TRANSITIONS`), Token Bucket Rate Limiting (30 req/s).
- **Технологии**: TypeScript 5.7, Node.js 22, GraphQL SDL (`graphql-js`), MongoDB 7, Redis 7, React 18 + Vite, Nginx 1.27, Docker Compose, Kubernetes, Jenkins CI/CD.

## Структура проекта
- `shared/` — общие модули (`DocumentStore`, `CacheAsideClient`, криптография `PBKDF2-SHA256` и `JWT HS256`).
- `services/auth-service/` — сервис идентификации, аутентификации и RBAC (`client`, `trainer`, `manager`, `admin`).
- `services/facility-service/` — каталог спортивных залов и площадок, ревизии тарифов/расписания и кэш Redis.
- `services/booking-service/` — бронирования, защита от пересечения слотов (Double-Booking Prevention), конечный автомат статусов, отзывы и метрики.
- `services/api-gateway/` — единый GraphQL-шлюз (`schema.graphql`, резолверы, агрегация, rate limiting).
- `frontend/` — одностраничное веб-приложение (React 18 + TypeScript + Vite).
- `gateway/nginx.conf`, `docker-compose.yml`, `k8s/`, `Jenkinsfile` — инфраструктура развёртывания и CI/CD.
- `tests/integration.test.ts` — 8 сквозных интеграционных тестов (`TC-01`..`TC-08`).

## Быстрый запуск локально
```bash
npm install
npm --prefix frontend install
npm --prefix frontend run build
npm run test:integration
npm run start:local
```
После запуска веб-приложение и GraphQL-шлюз доступны по адресу `http://127.0.0.1:8080`.

## Запуск в Docker Compose
```bash
docker compose up --build -d
```
