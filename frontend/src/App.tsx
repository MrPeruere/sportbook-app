import React, { useEffect, useState } from 'react';
import { graphqlRequest } from './api/graphql';
import { FacilityDetailView } from './components/FacilityDetailView';
import { ManagerPanelView } from './components/ManagerPanelView';
import { MyBookingsView } from './components/MyBookingsView';
import { Facility, PlatformStats, Role, User } from './types';

const DEMO_ACCOUNTS: Record<Role, { email: string; label: string }> = {
  client: { email: 'client@sportbook.ru', label: 'Клиент' },
  trainer: { email: 'trainer@sportbook.ru', label: 'Тренер' },
  manager: { email: 'manager@sportbook.ru', label: 'Менеджер' },
  admin: { email: 'admin@sportbook.ru', label: 'Администратор' },
};

const ROLE_LABELS: Record<Role, string> = {
  client: 'Клиент',
  trainer: 'Тренер',
  manager: 'Менеджер',
  admin: 'Администратор',
};

type ActiveTab = 'catalog' | 'detail' | 'bookings' | 'manager';

export const App: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const initialTab = (params.get('tab') as ActiveTab) || 'catalog';
  const initialDemoRole = (params.get('role') as Role) || 'client';
  const initialFacilityId = params.get('facility') || 'fac-101';

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [tab, setTab] = useState<ActiveTab>(initialTab);
  const [banner, setBanner] = useState<string | null>(null);

  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [selectedFacility, setSelectedFacility] = useState<Facility | null>(null);
  const [stats, setStats] = useState<PlatformStats | null>(null);

  const [search, setSearch] = useState('');
  const [sportFilter, setSportFilter] = useState('');
  const [surfaceFilter, setSurfaceFilter] = useState('');

  const loadCatalog = async (filters?: { search?: string; sportType?: string; surface?: string }) => {
    const qSearch = filters?.search ?? search;
    const qSport = filters?.sportType ?? sportFilter;
    const qSurface = filters?.surface ?? surfaceFilter;

    const data = await graphqlRequest<{ facilities: Facility[]; platformStats: PlatformStats }>(
      `query($sportType: String, $surface: String, $search: String) {
        facilities(sportType: $sportType, surface: $surface, search: $search, status: active) {
          id slug name sportType surface address description capacity hourlyRate openHour closeHour
          amenities status managerName currentRevision averageRating totalBookings confirmedHours
        }
        platformStats {
          totalFacilities activeFacilities totalBookings pendingBookings confirmedBookings
          completedBookings totalRevenue pendingReviews
          cache { backend hits misses invalidations }
        }
      }`,
      {
        sportType: qSport || undefined,
        surface: qSurface || undefined,
        search: qSearch || undefined,
      },
      token
    );

    setFacilities(data.facilities);
    setStats(data.platformStats);
    return data.facilities;
  };

  const loginAsRole = async (role: Role) => {
    const account = DEMO_ACCOUNTS[role];
    const data = await graphqlRequest<{ login: { accessToken: string; user: User } }>(
      `mutation($email: String!, $password: String!) {
        login(email: $email, password: $password) {
          accessToken
          user { id email fullName phone role createdAt }
        }
      }`,
      { email: account.email, password: 'Sport123!' }
    );
    setToken(data.login.accessToken);
    setUser(data.login.user);
    setBanner(`Выполнен вход (JWT HS256): ${data.login.user.fullName} — ${ROLE_LABELS[data.login.user.role]}`);
    return data.login;
  };

  useEffect(() => {
    void (async () => {
      await loginAsRole(initialDemoRole);
      const list = await loadCatalog();
      // Повторный чтение для прогрева Cache-Aside телеметрии
      const listWarm = await loadCatalog();
      const target = listWarm.find((f) => f.id === initialFacilityId) || list[0] || null;
      setSelectedFacility(target);
    })();
  }, []);

  const cycleRole = async () => {
    const order: Role[] = ['client', 'trainer', 'manager', 'admin'];
    const currentIdx = user ? order.indexOf(user.role) : 0;
    const nextRole = order[(currentIdx + 1) % order.length];
    const auth = await loginAsRole(nextRole);
    if (!['manager', 'admin'].includes(auth.user.role) && tab === 'manager') {
      setTab('catalog');
    }
  };

  const isStaff = user && ['manager', 'admin'].includes(user.role);

  return (
    <div>
      <header className="topbar">
        <div className="brand">
          <span className="brand-title">SportBook</span>
          <span className="brand-sub">Бронирование спортивных залов и площадок · GraphQL & MongoDB</span>
        </div>

        <nav className="nav-tabs">
          <button
            className={`btn ${tab === 'catalog' || tab === 'detail' ? 'btn-primary' : ''}`}
            onClick={() => setTab('catalog')}
          >
            Каталог площадок
          </button>
          {user && (
            <button
              className={`btn ${tab === 'bookings' ? 'btn-primary' : ''}`}
              onClick={() => setTab('bookings')}
            >
              Мои бронирования
            </button>
          )}
          {isStaff && (
            <button
              className={`btn ${tab === 'manager' ? 'btn-primary' : ''}`}
              onClick={() => setTab('manager')}
            >
              Панель менеджера
            </button>
          )}
        </nav>

        <div className="user-controls">
          {user ? (
            <>
              <span className="btn" style={{ cursor: 'default' }}>
                {user.fullName} ({ROLE_LABELS[user.role]})
              </span>
              <button className="btn" onClick={() => void cycleRole()}>Сменить роль</button>
              <button
                className="btn"
                onClick={() => {
                  setToken(null);
                  setUser(null);
                  setTab('catalog');
                  setBanner('Сессия завершена');
                }}
              >
                Выйти
              </button>
            </>
          ) : (
            <button className="btn btn-primary" onClick={() => void loginAsRole('client')}>
              Войти (JWT)
            </button>
          )}
        </div>
      </header>

      <main className="container">
        {banner && (
          <div className="banner">
            <span>{banner}</span>
            <button className="btn btn-sm" onClick={() => setBanner(null)}>Скрыть</button>
          </div>
        )}

        {tab === 'catalog' && (
          <div>
            <div className="section-header">
              <h1 className="section-title">Каталог спортивных залов и площадок</h1>
              {stats && (
                <div className="telemetry-pill">
                  GraphQL Gateway · Cache-Aside ({stats.cache.backend}): попаданий {stats.cache.hits} / промахов {stats.cache.misses} · Активных броней: {stats.totalBookings}
                </div>
              )}
            </div>

            <form
              className="filter-bar"
              onSubmit={(e) => {
                e.preventDefault();
                void loadCatalog();
              }}
            >
              <input
                type="text"
                placeholder="Поиск по названию зала, адресу или покрытию..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select value={sportFilter} onChange={(e) => setSportFilter(e.target.value)}>
                <option value="">Все виды спорта</option>
                <option value="Мини-футбол">Мини-футбол</option>
                <option value="Баскетбол">Баскетбол</option>
                <option value="Большой теннис">Большой теннис</option>
                <option value="Волейбол">Волейбол</option>
                <option value="Функциональный зал">Функциональный зал</option>
              </select>
              <select value={surfaceFilter} onChange={(e) => setSurfaceFilter(e.target.value)}>
                <option value="">Любое покрытие</option>
                <option value="газон">Искусственный газон</option>
                <option value="паркет">Кленовый паркет</option>
                <option value="Хард">Хард (Acrylic)</option>
                <option value="Taraflex">ПВХ Taraflex</option>
              </select>
              <button type="submit" className="btn btn-primary">Применить фильтр</button>
            </form>

            <div className="grid-2">
              {facilities.slice(0, 4).map((f) => (
                <div key={f.id} className="card">
                  <div className="card-meta">
                    <span>{f.sportType} · {f.surface}</span>
                    <span>{String(f.openHour).padStart(2, '0')}:00–{String(f.closeHour).padStart(2, '0')}:00 · до {f.capacity} чел. · ★ {f.averageRating.toFixed(1)}</span>
                  </div>
                  <h3 className="card-title">{f.name}</h3>
                  <p className="card-desc">{f.description}</p>
                  <div className="tags">
                    {f.amenities.slice(0, 4).map((a) => (
                      <span key={a} className="tag">{a}</span>
                    ))}
                  </div>
                  <div className="card-footer">
                    <div>
                      <span style={{ fontSize: 15, fontWeight: 700 }}>{f.hourlyRate.toLocaleString('ru-RU')} ₽ / час</span>
                      <span style={{ fontSize: 12, color: '#52525b', marginLeft: 8 }}>{f.address}</span>
                    </div>
                    <button
                      className="btn btn-primary"
                      onClick={() => {
                        setSelectedFacility(f);
                        setTab('detail');
                      }}
                    >
                      Выбрать слот
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'detail' && selectedFacility && (
          <FacilityDetailView
            facility={selectedFacility}
            token={token}
            user={user}
            onBack={() => setTab('catalog')}
            onNotify={(msg) => setBanner(msg)}
            onBooked={() => void loadCatalog()}
          />
        )}

        {tab === 'bookings' && token && (
          <MyBookingsView token={token} onNotify={(msg) => setBanner(msg)} />
        )}

        {tab === 'manager' && token && isStaff && (
          <ManagerPanelView
            token={token}
            facilities={facilities}
            stats={stats}
            onNotify={(msg) => setBanner(msg)}
            onRefreshGlobal={async () => {
              await loadCatalog();
            }}
          />
        )}
      </main>
    </div>
  );
};
