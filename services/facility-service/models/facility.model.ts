import { DocumentStore } from '../../../shared/document-store';
import { FacilityDoc, ScheduleRevisionDoc, SportTypeDoc } from '../../../shared/types';

export class FacilityModel {
  private readonly facilitiesStore = new DocumentStore<FacilityDoc>('sportbook_facilities', 'facilities');
  private readonly sportTypesStore = new DocumentStore<SportTypeDoc>('sportbook_facilities', 'sport_types');
  private readonly revisionsStore = new DocumentStore<ScheduleRevisionDoc>('sportbook_facilities', 'schedule_revisions');

  async seedIfEmpty(): Promise<void> {
    if ((await this.sportTypesStore.count()) === 0) {
      const sportTypes: SportTypeDoc[] = [
        { _id: 'st-football', slug: 'mini-football', name: 'Мини-футбол', description: 'Крытые манежи и поля с искусственным газоном' },
        { _id: 'st-basketball', slug: 'basketball', name: 'Баскетбол', description: 'Профессиональные паркетные залы 28×15 м' },
        { _id: 'st-tennis', slug: 'tennis', name: 'Большой теннис', description: 'Крытые корты с покрытием хард и грунт' },
        { _id: 'st-volleyball', slug: 'volleyball', name: 'Волейбол', description: 'Универсальные залы с сертифицированной разметкой' },
        { _id: 'st-fitness', slug: 'fitness', name: 'Функциональный зал', description: 'Залы для групповых тренировок и ОФП' },
      ];
      for (const st of sportTypes) {
        await this.sportTypesStore.insert(st);
      }
    }

    if ((await this.facilitiesStore.count()) === 0) {
      const facilities: FacilityDoc[] = [
        {
          _id: 'fac-101',
          slug: 'arena-yug-mini-football',
          name: 'Манеж «Арена Юг» (Мини-футбол 5×5)',
          sportType: 'Мини-футбол',
          surface: 'Искусственный газон 40 мм',
          address: 'пр-т Вернадского, д. 78, корп. 4',
          description: 'Отапливаемый крытый футбольный манеж с LED-освещением 600 лк, раздевалками, душевыми и электронным табло. Подходит для любительских матчей и корпоративных турниров.',
          capacity: 14,
          hourlyRate: 3800,
          openHour: 8,
          closeHour: 23,
          amenities: ['Раздевалки', 'Душевые', 'Парковка', 'Аренда мячей', 'Табло'],
          status: 'active',
          managerId: 'usr-manager-1',
          managerName: 'Елена Смирнова',
          currentRevision: 2,
          createdAt: '2026-11-10T09:00:00.000Z',
          updatedAt: '2026-11-24T11:30:00.000Z',
        },
        {
          _id: 'fac-102',
          slug: 'parket-olimp-basketball',
          name: 'Зал «Олимп Паркет» (Баскетбол)',
          sportType: 'Баскетбол',
          surface: 'Спортивный кленовый паркет',
          address: 'ул. Лобачевского, д. 92, стр. 2',
          description: 'Полноразмерный баскетбольный зал с сертифицированными щитами FIBA, амортизирующим кленовым паркетом, системой вентиляции и зоной разминки.',
          capacity: 16,
          hourlyRate: 4200,
          openHour: 8,
          closeHour: 22,
          amenities: ['Раздевалки', 'Душевые', 'Кондиционер', 'Табло 24 сек', 'Трибуна'],
          status: 'active',
          managerId: 'usr-manager-1',
          managerName: 'Елена Смирнова',
          currentRevision: 1,
          createdAt: '2026-11-12T10:00:00.000Z',
          updatedAt: '2026-11-12T10:00:00.000Z',
        },
        {
          _id: 'fac-103',
          slug: 'kort-pro-hard-tennis',
          name: 'Корт № 1 «ПроХард» (Большой теннис)',
          sportType: 'Большой теннис',
          surface: 'Хард (Acrylic Cushion)',
          address: 'Мичуринский пр-т, д. 36',
          description: 'Профессиональный крытый теннисный корт с многослойным покрытием Acrylic Cushion, мягкой амортизацией и ровным отскоком мяча. Доступна пушка для подачи.',
          capacity: 4,
          hourlyRate: 2900,
          openHour: 7,
          closeHour: 23,
          amenities: ['Раздевалки', 'Душевые', 'Прокат ракеток', 'Парковка'],
          status: 'active',
          managerId: 'usr-manager-1',
          managerName: 'Елена Смирнова',
          currentRevision: 1,
          createdAt: '2026-11-14T12:00:00.000Z',
          updatedAt: '2026-11-14T12:00:00.000Z',
        },
        {
          _id: 'fac-104',
          slug: 'zal-start-volleyball',
          name: 'Универсальный зал «Старт» (Волейбол)',
          sportType: 'Волейбол',
          surface: 'Спортивный ПВХ Taraflex',
          address: 'ул. Островитянова, д. 15, к. 1',
          description: 'Светлый зал с высотой потолков 10 метров, противоскользящим покрытием Taraflex и профессиональной волейбольной сеткой с регулировкой высоты.',
          capacity: 14,
          hourlyRate: 3200,
          openHour: 9,
          closeHour: 22,
          amenities: ['Раздевалки', 'Душевые', 'Судейская вышка', 'Аренда мячей'],
          status: 'active',
          managerId: 'usr-manager-1',
          managerName: 'Елена Смирнова',
          currentRevision: 1,
          createdAt: '2026-11-16T09:30:00.000Z',
          updatedAt: '2026-11-16T09:30:00.000Z',
        },
        {
          _id: 'fac-105',
          slug: 'studiya-tonus-fitness',
          name: 'Студия ОФП «Тонус» (Функциональный зал)',
          sportType: 'Функциональный зал',
          surface: 'Резиновое покрытие 12 мм',
          address: 'пр-т Вернадского, д. 86, стр. 1',
          description: 'Зал для групповых функциональных тренировок, растяжки и круговой ОФП. Оснащён зеркальной стеной, набором гантелей, медболами и ковриками.',
          capacity: 18,
          hourlyRate: 2400,
          openHour: 8,
          closeHour: 21,
          amenities: ['Раздевалки', 'Душевые', 'Инвентарь ОФП', 'Аудиосистема'],
          status: 'active',
          managerId: 'usr-manager-1',
          managerName: 'Елена Смирнова',
          currentRevision: 1,
          createdAt: '2026-11-18T14:00:00.000Z',
          updatedAt: '2026-11-18T14:00:00.000Z',
        },
      ];
      for (const fac of facilities) {
        await this.facilitiesStore.insert(fac);
      }

      const revisions: ScheduleRevisionDoc[] = [
        {
          _id: 'rev-101-1',
          facilityId: 'fac-101',
          version: 1,
          hourlyRate: 3500,
          openHour: 8,
          closeHour: 22,
          status: 'active',
          editorId: 'usr-manager-1',
          editorName: 'Елена Смирнова',
          changeNote: 'Первичная публикация площадки в каталоге',
          createdAt: '2026-11-10T09:00:00.000Z',
        },
        {
          _id: 'rev-101-2',
          facilityId: 'fac-101',
          version: 2,
          hourlyRate: 3800,
          openHour: 8,
          closeHour: 23,
          status: 'active',
          editorId: 'usr-manager-1',
          editorName: 'Елена Смирнова',
          changeNote: 'Продление вечернего графика до 23:00 и зимний тариф',
          createdAt: '2026-11-24T11:30:00.000Z',
        },
        {
          _id: 'rev-102-1',
          facilityId: 'fac-102',
          version: 1,
          hourlyRate: 4200,
          openHour: 8,
          closeHour: 22,
          status: 'active',
          editorId: 'usr-manager-1',
          editorName: 'Елена Смирнова',
          changeNote: 'Первичная публикация площадки',
          createdAt: '2026-11-12T10:00:00.000Z',
        },
        {
          _id: 'rev-103-1',
          facilityId: 'fac-103',
          version: 1,
          hourlyRate: 2900,
          openHour: 7,
          closeHour: 23,
          status: 'active',
          editorId: 'usr-manager-1',
          editorName: 'Елена Смирнова',
          changeNote: 'Первичная публикация корта',
          createdAt: '2026-11-14T12:00:00.000Z',
        },
      ];
      for (const rev of revisions) {
        await this.revisionsStore.insert(rev);
      }
    }
  }

  async findAllFacilities(): Promise<FacilityDoc[]> {
    return this.facilitiesStore.findAll();
  }

  async findFacilityByIdOrSlug(idOrSlug: string): Promise<FacilityDoc | null> {
    return this.facilitiesStore.findOne((f) => f._id === idOrSlug || f.slug === idOrSlug);
  }

  async createFacility(doc: FacilityDoc): Promise<FacilityDoc> {
    return this.facilitiesStore.insert(doc);
  }

  async updateFacility(id: string, patch: Partial<FacilityDoc>): Promise<FacilityDoc | null> {
    return this.facilitiesStore.updateById(id, patch);
  }

  async listSportTypes(): Promise<SportTypeDoc[]> {
    return this.sportTypesStore.findAll();
  }

  async addRevision(doc: ScheduleRevisionDoc): Promise<ScheduleRevisionDoc> {
    return this.revisionsStore.insert(doc);
  }

  async listRevisions(facilityId: string): Promise<ScheduleRevisionDoc[]> {
    const revs = await this.revisionsStore.filter((r) => r.facilityId === facilityId);
    return revs.sort((a, b) => b.version - a.version);
  }
}
