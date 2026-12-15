import React, { useEffect, useState } from 'react';
import { graphqlRequest } from '../api/graphql';
import { Facility, Review, TimeSlot, User } from '../types';

interface Props {
  facility: Facility;
  token: string | null;
  user: User | null;
  initialDate?: string;
  onBack: () => void;
  onNotify: (msg: string) => void;
  onBooked: () => void;
}

export const FacilityDetailView: React.FC<Props> = ({
  facility,
  token,
  user,
  initialDate = '2026-12-03',
  onBack,
  onNotify,
  onBooked,
}) => {
  const [date, setDate] = useState(initialDate);
  const [slots, setSlots] = useState<TimeSlot[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [startHour, setStartHour] = useState(14);
  const [duration, setDuration] = useState(2);
  const [participants, setParticipants] = useState(Math.min(10, facility.capacity));
  const [equipmentNote, setEquipmentNote] = useState('2 мяча, манишки');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewRating, setReviewRating] = useState(5);

  const loadDetailData = async (targetDate: string) => {
    const data = await graphqlRequest<{ availability: TimeSlot[]; reviews: Review[] }>(
      `query($fid: ID!, $date: String!) {
        availability(facilityId: $fid, date: $date) { hour label available status }
        reviews(facilityId: $fid, status: approved) { id userName rating comment createdAt }
      }`,
      { fid: facility.id, date: targetDate },
      token
    );
    setSlots(data.availability);
    setReviews(data.reviews);
  };

  useEffect(() => {
    void loadDetailData(date);
  }, [facility.id, date]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onNotify('Войдите в аккаунт для оформления бронирования');
      return;
    }
    try {
      await graphqlRequest(
        `mutation($fid: ID!, $date: String!, $sh: Int!, $eh: Int!, $p: Int, $note: String) {
          createBooking(facilityId: $fid, date: $date, startHour: $sh, endHour: $eh, participants: $p, equipmentNote: $note) {
            id status totalPrice
          }
        }`,
        {
          fid: facility.id,
          date,
          sh: startHour,
          eh: startHour + duration,
          p: participants,
          note: equipmentNote,
        },
        token
      );
      onNotify(`Заявка на бронирование (${date}, ${startHour}:00–${startHour + duration}:00) создана`);
      await loadDetailData(date);
      onBooked();
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      await graphqlRequest(
        `mutation($fid: ID!, $rating: Int!, $comment: String!) {
          addReview(facilityId: $fid, rating: $rating, comment: $comment) { id status }
        }`,
        { fid: facility.id, rating: reviewRating, comment: reviewComment },
        token
      );
      setReviewComment('');
      onNotify('Отзыв отправлен в очередь модерации менеджера');
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  return (
    <div>
      <div className="section-header">
        <button className="btn" onClick={onBack}>Назад к каталогу площадок</button>
        <div className="telemetry-pill">
          Ревизия тарифа: v{facility.currentRevision} · Рейтинг: {facility.averageRating.toFixed(1)} / 5.0 · Броней: {facility.totalBookings}
        </div>
      </div>

      <div className="detail-layout">
        <div className="card">
          <div className="card-meta">
            <span>{facility.sportType} · {facility.surface}</span>
            <span>Режим работы: {String(facility.openHour).padStart(2, '0')}:00–{String(facility.closeHour).padStart(2, '0')}:00</span>
          </div>
          <h2 style={{ margin: '4px 0 8px', fontSize: 22 }}>{facility.name}</h2>
          <div style={{ fontSize: 13, color: '#52525b', marginBottom: 10 }}>
            Адрес: {facility.address} · Вместимость: до {facility.capacity} чел. · Менеджер: {facility.managerName}
          </div>
          <div className="tags">
            {facility.amenities.map((a) => (
              <span key={a} className="tag">{a}</span>
            ))}
          </div>
          <p style={{ margin: '10px 0 16px', lineHeight: 1.55 }}>{facility.description}</p>

          <div style={{ borderTop: '1px solid #eceef1', paddingTop: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>Сетка почасовой доступности слотов</strong>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="slots-grid">
              {slots.map((s) => {
                const isSelected = s.available && s.hour >= startHour && s.hour < startHour + duration;
                return (
                  <div
                    key={s.hour}
                    onClick={() => s.available && setStartHour(s.hour)}
                    className={`slot-item ${!s.available ? 'busy' : ''} ${isSelected ? 'selected' : ''}`}
                  >
                    <div>{s.label}</div>
                    <div style={{ fontSize: 11, opacity: 0.85 }}>
                      {s.available ? 'Свободно' : 'Занято'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div style={{ borderTop: '1px solid #eceef1', paddingTop: 14 }}>
            <strong>Отзывы спортсменов ({reviews.length})</strong>
            {reviews.map((r) => (
              <div key={r.id} style={{ padding: '8px 0', borderBottom: '1px solid #f1f3f5', fontSize: 13 }}>
                <div style={{ fontWeight: 600 }}>{r.userName} · Оценка: {r.rating}/5</div>
                <div style={{ color: '#3f3f46', marginTop: 2 }}>{r.comment}</div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <form className="card" onSubmit={handleBook} style={{ marginBottom: 14 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Оформление бронирования</h3>
            <div className="form-row">
              <div className="form-group">
                <label>Час начала</label>
                <select value={startHour} onChange={(e) => setStartHour(Number(e.target.value))} style={{ width: '100%' }}>
                  {Array.from({ length: facility.closeHour - facility.openHour }, (_, i) => facility.openHour + i).map((h) => (
                    <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Длительность (ч)</label>
                <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} style={{ width: '100%' }}>
                  {[1, 2, 3].map((d) => (
                    <option key={d} value={d}>{d} ч ({d * facility.hourlyRate} ₽)</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-group">
              <label>Количество участников (макс. {facility.capacity})</label>
              <input
                type="number"
                min={1}
                max={facility.capacity}
                value={participants}
                onChange={(e) => setParticipants(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>
            <div className="form-group">
              <label>Комментарий и дополнительный инвентарь</label>
              <input
                type="text"
                value={equipmentNote}
                onChange={(e) => setEquipmentNote(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
            <div style={{ background: '#f6f7f8', padding: '10px 12px', borderRadius: 6, marginBottom: 12, fontSize: 13 }}>
              <div>Интервал: <strong>{date}, {String(startHour).padStart(2, '0')}:00–{String(startHour + duration).padStart(2, '0')}:00</strong></div>
              <div>Итоговая стоимость: <strong>{(duration * facility.hourlyRate).toLocaleString('ru-RU')} ₽</strong> ({facility.hourlyRate} ₽/час)</div>
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              {user ? 'Забронировать временной слот' : 'Войдите для бронирования'}
            </button>
          </form>

          <form className="card" onSubmit={handleReview}>
            <h4 style={{ margin: '0 0 8px', fontSize: 14 }}>Оставить отзыв о площадке</h4>
            <div className="form-group">
              <select value={reviewRating} onChange={(e) => setReviewRating(Number(e.target.value))} style={{ width: '100%' }}>
                {[5, 4, 3].map((v) => <option key={v} value={v}>Оценка: {v} из 5</option>)}
              </select>
            </div>
            <div className="form-group">
              <textarea
                rows={2}
                placeholder="Оцените покрытие, освещение и раздевалки..."
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
            <button type="submit" className="btn" style={{ width: '100%' }}>Отправить на модерацию</button>
          </form>
        </div>
      </div>
    </div>
  );
};
