import React, { useEffect, useState } from 'react';
import { graphqlRequest } from '../api/graphql';
import { Booking, BookingStatus } from '../types';

const STATUS_LABELS: Record<BookingStatus, string> = {
  pending: 'Ожидает подтверждения',
  confirmed: 'Подтверждено',
  completed: 'Завершено',
  cancelled: 'Отменено',
};

interface Props {
  token: string;
  onNotify: (msg: string) => void;
}

export const MyBookingsView: React.FC<Props> = ({ token, onNotify }) => {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const loadBookings = async () => {
    const data = await graphqlRequest<{ bookings: Booking[] }>(
      `query {
        bookings(mineOnly: true) {
          id facilityId facilityName date startHour endHour participants equipmentNote totalPrice status createdAt
        }
      }`,
      undefined,
      token
    );
    setBookings(data.bookings);
  };

  useEffect(() => {
    void loadBookings();
  }, [token]);

  const handleCancel = async (id: string) => {
    try {
      await graphqlRequest(
        `mutation($id: ID!) { transitionBookingStatus(id: $id, status: cancelled) { id status } }`,
        { id },
        token
      );
      onNotify(`Бронирование ${id} отменено, временной слот освобождён`);
      await loadBookings();
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const filtered = statusFilter === 'all' ? bookings : bookings.filter((b) => b.status === statusFilter);
  const activeSum = bookings
    .filter((b) => b.status !== 'cancelled')
    .reduce((acc, b) => acc + b.totalPrice, 0);

  return (
    <div>
      <div className="section-header">
        <h2 className="section-title">Мои бронирования и история аренды</h2>
        <div className="telemetry-pill">
          Всего заявок: {bookings.length} · Сумма активных и завершённых броней: {activeSum.toLocaleString('ru-RU')} ₽
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 13, color: '#52525b' }}>
          Конечный автомат статусов заявки: <strong>Ожидает подтверждения → Подтверждено → Завершено</strong> (либо Отменено)
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">Все статусы ({bookings.length})</option>
          <option value="pending">Ожидает подтверждения</option>
          <option value="confirmed">Подтверждено</option>
          <option value="completed">Завершено</option>
          <option value="cancelled">Отменено</option>
        </select>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Код</th>
              <th>Спортивный зал / площадка</th>
              <th>Дата и интервал</th>
              <th>Участники и инвентарь</th>
              <th>Стоимость</th>
              <th>Статус</th>
              <th>Действие</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((b) => (
              <tr key={b.id}>
                <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{b.id}</td>
                <td><strong>{b.facilityName}</strong></td>
                <td>
                  {b.date} · {String(b.startHour).padStart(2, '0')}:00–{String(b.endHour).padStart(2, '0')}:00
                </td>
                <td style={{ color: '#52525b' }}>{b.participants} чел. · {b.equipmentNote}</td>
                <td><strong>{b.totalPrice.toLocaleString('ru-RU')} ₽</strong></td>
                <td>
                  <span className={`badge-status ${b.status === 'confirmed' ? 'badge-dark' : ''}`}>
                    {STATUS_LABELS[b.status]}
                  </span>
                </td>
                <td>
                  {(b.status === 'pending' || b.status === 'confirmed') ? (
                    <button className="btn btn-sm" onClick={() => void handleCancel(b.id)}>
                      Отменить бронь
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: '#71717a' }}>Зафиксировано</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
