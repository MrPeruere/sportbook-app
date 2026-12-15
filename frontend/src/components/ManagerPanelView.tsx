import React, { useEffect, useState } from 'react';
import { graphqlRequest } from '../api/graphql';
import { Booking, Facility, PlatformStats, Review, ScheduleRevision } from '../types';

interface Props {
  token: string;
  facilities: Facility[];
  stats: PlatformStats | null;
  onNotify: (msg: string) => void;
  onRefreshGlobal: () => Promise<void>;
}

export const ManagerPanelView: React.FC<Props> = ({
  token,
  facilities,
  stats,
  onNotify,
  onRefreshGlobal,
}) => {
  const [pendingBookings, setPendingBookings] = useState<Booking[]>([]);
  const [confirmedBookings, setConfirmedBookings] = useState<Booking[]>([]);
  const [pendingReviews, setPendingReviews] = useState<Review[]>([]);
  const [selectedFacId, setSelectedFacId] = useState<string>(facilities[0]?.id || 'fac-101');
  const [revisions, setRevisions] = useState<ScheduleRevision[]>([]);
  const [newRate, setNewRate] = useState<number>(facilities[0]?.hourlyRate || 3800);
  const [changeNote, setChangeNote] = useState('Корректировка вечернего тарифа');

  const loadQueue = async () => {
    const data = await graphqlRequest<{
      pending: Booking[];
      confirmed: Booking[];
      reviews: Review[];
      revs: ScheduleRevision[];
    }>(
      `query($fid: ID!) {
        pending: bookings(status: pending) { id facilityName userName date startHour endHour participants totalPrice status }
        confirmed: bookings(status: confirmed) { id facilityName userName date startHour endHour totalPrice status }
        reviews(status: pending) { id facilityId userName rating comment }
        revs: facilityRevisions(facilityId: $fid) { id version hourlyRate openHour closeHour editorName changeNote createdAt }
      }`,
      { fid: selectedFacId },
      token
    );
    setPendingBookings(data.pending);
    setConfirmedBookings(data.confirmed);
    setPendingReviews(data.reviews);
    setRevisions(data.revs);
  };

  useEffect(() => {
    void loadQueue();
    const found = facilities.find((f) => f.id === selectedFacId);
    if (found) setNewRate(found.hourlyRate);
  }, [selectedFacId, token]);

  const handleBookingTransition = async (id: string, status: 'confirmed' | 'cancelled' | 'completed') => {
    try {
      await graphqlRequest(
        `mutation($id: ID!, $status: BookingStatus!) { transitionBookingStatus(id: $id, status: $status) { id status } }`,
        { id, status },
        token
      );
      onNotify(`Статус бронирования ${id} переведён в «${status}»`);
      await loadQueue();
      await onRefreshGlobal();
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleReviewModeration = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await graphqlRequest(
        `mutation($id: ID!, $status: ReviewStatus!) { moderateReview(id: $id, status: $status) { id status } }`,
        { id, status },
        token
      );
      onNotify(`Отзыв ${id} обработан (${status})`);
      await loadQueue();
      await onRefreshGlobal();
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleUpdateRate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await graphqlRequest(
        `mutation($id: ID!, $rate: Int!, $note: String!) {
          updateFacility(id: $id, hourlyRate: $rate, changeNote: $note) { id currentRevision hourlyRate }
        }`,
        { id: selectedFacId, rate: newRate, note: changeNote },
        token
      );
      onNotify('Тариф площадки обновлён, сохранена новая ревизия и сброшен кэш Redis');
      await loadQueue();
      await onRefreshGlobal();
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  return (
    <div>
      <div className="section-header">
        <h2 className="section-title">Панель менеджера: заявки, тарифы и аналитика</h2>
        <div className="telemetry-pill">Управление расписанием и контроль загрузки комплекса</div>
      </div>

      {stats && (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{stats.activeFacilities} / {stats.totalFacilities}</div>
            <div className="stat-label">Активных спортивных площадок</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.pendingBookings}</div>
            <div className="stat-label">Заявок ожидают подтверждения</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.confirmedBookings + stats.completedBookings}</div>
            <div className="stat-label">Подтверждённых и завершённых сеансов</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.totalRevenue.toLocaleString('ru-RU')} ₽</div>
            <div className="stat-label">Выручка подтверждённых броней</div>
          </div>
        </div>
      )}

      <div className="card" style={{ marginBottom: 14 }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Очередь заявок на подтверждение ({pendingBookings.length})</h3>
        <table className="data-table">
          <thead>
            <tr>
              <th>Площадка</th>
              <th>Клиент / Тренер</th>
              <th>Дата и слот</th>
              <th>Сумма</th>
              <th>Решение менеджера</th>
            </tr>
          </thead>
          <tbody>
            {pendingBookings.map((b) => (
              <tr key={b.id}>
                <td><strong>{b.facilityName}</strong></td>
                <td>{b.userName} ({b.participants} чел.)</td>
                <td>{b.date} · {String(b.startHour).padStart(2, '0')}:00–{String(b.endHour).padStart(2, '0')}:00</td>
                <td>{b.totalPrice.toLocaleString('ru-RU')} ₽</td>
                <td style={{ display: 'flex', gap: 6 }}>
                  <button className="btn btn-primary btn-sm" onClick={() => void handleBookingTransition(b.id, 'confirmed')}>
                    Подтвердить
                  </button>
                  <button className="btn btn-sm" onClick={() => void handleBookingTransition(b.id, 'cancelled')}>
                    Отклонить
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="detail-layout">
        <div className="card">
          <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Управление тарифом и ревизии расписания</h3>
          <form onSubmit={handleUpdateRate} className="form-row" style={{ marginBottom: 12 }}>
            <select value={selectedFacId} onChange={(e) => setSelectedFacId(e.target.value)}>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: 8 }}>
              <input type="number" value={newRate} onChange={(e) => setNewRate(Number(e.target.value))} style={{ width: 110 }} />
              <input type="text" value={changeNote} onChange={(e) => setChangeNote(e.target.value)} style={{ flex: 1 }} />
              <button type="submit" className="btn btn-primary btn-sm">Сохранить</button>
            </div>
          </form>
          <table className="data-table">
            <thead>
              <tr>
                <th>Версия</th>
                <th>Тариф и часы</th>
                <th>Примечание</th>
              </tr>
            </thead>
            <tbody>
              {revisions.map((r) => (
                <tr key={r.id}>
                  <td><strong>v{r.version}</strong></td>
                  <td>{r.hourlyRate} ₽/ч ({r.openHour}:00–{r.closeHour}:00)</td>
                  <td>{r.changeNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card">
          <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Модерация отзывов и завершение сеансов</h3>
          {pendingReviews.map((rv) => (
            <div key={rv.id} style={{ paddingBottom: 10, marginBottom: 10, borderBottom: '1px solid #eceef1' }}>
              <div style={{ fontSize: 12, fontWeight: 600 }}>{rv.userName} · {rv.facilityId} · Оценка {rv.rating}/5</div>
              <div style={{ fontSize: 13, margin: '4px 0 8px' }}>{rv.comment}</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn btn-primary btn-sm" onClick={() => void handleReviewModeration(rv.id, 'approved')}>Одобрить</button>
                <button className="btn btn-sm" onClick={() => void handleReviewModeration(rv.id, 'rejected')}>Отклонить</button>
              </div>
            </div>
          ))}
          {confirmedBookings.slice(0, 1).map((cb) => (
            <div key={cb.id} style={{ fontSize: 12.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Активный сеанс: {cb.facilityName} ({cb.date}, {cb.startHour}:00)</span>
              <button className="btn btn-sm" onClick={() => void handleBookingTransition(cb.id, 'completed')}>Завершить</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
