import crypto from 'crypto';
import { CacheAsideClient } from '../../../shared/cache-aside';
import { HttpError, slugifyRu } from '../../../shared/http-utils';
import { CacheStats, FacilityDoc, FacilityStatus, JwtClaims, ScheduleRevisionDoc, SportTypeDoc } from '../../../shared/types';
import { FacilityModel } from '../models/facility.model';

export interface FacilityFilter {
  sportType?: string;
  surface?: string;
  search?: string;
  status?: FacilityStatus;
  maxRate?: number;
}

export class FacilityService {
  constructor(
    private readonly model: FacilityModel,
    private readonly cache: CacheAsideClient
  ) {}

  async init(): Promise<void> {
    await this.model.seedIfEmpty();
    await this.cache.init();
  }

  async listFacilities(filter: FacilityFilter): Promise<FacilityDoc[]> {
    const cacheKey = `facilities:list:${JSON.stringify({
      sportType: filter.sportType || '',
      surface: filter.surface || '',
      search: (filter.search || '').trim().toLowerCase(),
      status: filter.status || '',
      maxRate: filter.maxRate || 0,
    })}`;

    const cached = await this.cache.get<FacilityDoc[]>(cacheKey);
    if (cached) {
      return cached;
    }

    let items = await this.model.findAllFacilities();
    if (filter.status) {
      items = items.filter((f) => f.status === filter.status);
    }
    if (filter.sportType) {
      items = items.filter((f) => f.sportType.toLowerCase() === filter.sportType!.toLowerCase());
    }
    if (filter.surface) {
      items = items.filter((f) => f.surface.toLowerCase().includes(filter.surface!.toLowerCase()));
    }
    if (filter.maxRate && filter.maxRate > 0) {
      items = items.filter((f) => f.hourlyRate <= filter.maxRate!);
    }
    if (filter.search && filter.search.trim()) {
      const q = filter.search.trim().toLowerCase();
      items = items.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.description.toLowerCase().includes(q) ||
          f.address.toLowerCase().includes(q) ||
          f.sportType.toLowerCase().includes(q) ||
          f.surface.toLowerCase().includes(q)
      );
    }

    items.sort((a, b) => a.hourlyRate - b.hourlyRate);
    await this.cache.set(cacheKey, items, 60);
    return items;
  }

  async getFacility(idOrSlug: string): Promise<FacilityDoc> {
    const doc = await this.model.findFacilityByIdOrSlug(idOrSlug);
    if (!doc) {
      throw new HttpError(404, 'Спортивная площадка не найдена');
    }
    return doc;
  }

  async createFacility(
    actor: JwtClaims,
    input: {
      name: string;
      sportType: string;
      surface: string;
      address: string;
      description: string;
      capacity: number;
      hourlyRate: number;
      openHour?: number;
      closeHour?: number;
      amenities?: string[];
    }
  ): Promise<FacilityDoc> {
    if (!['manager', 'admin'].includes(actor.role)) {
      throw new HttpError(403, 'Создание площадок доступно только менеджеру или администратору');
    }
    if (!input.name || input.name.trim().length < 3) {
      throw new HttpError(400, 'Название площадки должно содержать не менее 3 символов');
    }
    if (!input.hourlyRate || input.hourlyRate <= 0) {
      throw new HttpError(400, 'Почасовой тариф должен быть положительным числом');
    }

    const openHour = input.openHour ?? 8;
    const closeHour = input.closeHour ?? 22;
    if (openHour < 0 || closeHour > 24 || openHour >= closeHour) {
      throw new HttpError(400, 'Некорректные часы работы площадки');
    }

    const baseSlug = slugifyRu(input.name) || `facility-${Date.now()}`;
    const existingSlug = await this.model.findFacilityByIdOrSlug(baseSlug);
    const slug = existingSlug ? `${baseSlug}-${crypto.randomUUID().slice(0, 4)}` : baseSlug;

    const now = new Date().toISOString();
    const id = `fac-${crypto.randomUUID().slice(0, 8)}`;

    const doc = await this.model.createFacility({
      _id: id,
      slug,
      name: input.name.trim(),
      sportType: input.sportType.trim(),
      surface: input.surface.trim(),
      address: input.address.trim(),
      description: input.description.trim(),
      capacity: Math.max(1, Number(input.capacity) || 10),
      hourlyRate: Number(input.hourlyRate),
      openHour,
      closeHour,
      amenities: input.amenities && input.amenities.length > 0 ? input.amenities : ['Раздевалки', 'Душевые'],
      status: 'active',
      managerId: actor.sub,
      managerName: actor.fullName,
      currentRevision: 1,
      createdAt: now,
      updatedAt: now,
    });

    await this.model.addRevision({
      _id: `rev-${crypto.randomUUID().slice(0, 8)}`,
      facilityId: doc._id,
      version: 1,
      hourlyRate: doc.hourlyRate,
      openHour: doc.openHour,
      closeHour: doc.closeHour,
      status: doc.status,
      editorId: actor.sub,
      editorName: actor.fullName,
      changeNote: 'Первичная регистрация площадки в каталоге',
      createdAt: now,
    });

    await this.cache.invalidatePrefix('facilities:');
    return doc;
  }

  async updateFacility(
    actor: JwtClaims,
    id: string,
    input: {
      name?: string;
      hourlyRate?: number;
      openHour?: number;
      closeHour?: number;
      status?: FacilityStatus;
      description?: string;
      changeNote?: string;
    }
  ): Promise<FacilityDoc> {
    if (!['manager', 'admin'].includes(actor.role)) {
      throw new HttpError(403, 'Изменение параметров площадки доступно только менеджеру или администратору');
    }
    const existing = await this.model.findFacilityByIdOrSlug(id);
    if (!existing) {
      throw new HttpError(404, 'Спортивная площадка не найдена');
    }

    const nextOpen = input.openHour ?? existing.openHour;
    const nextClose = input.closeHour ?? existing.closeHour;
    if (nextOpen < 0 || nextClose > 24 || nextOpen >= nextClose) {
      throw new HttpError(400, 'Некорректный диапазон часов работы');
    }

    const nextRate = input.hourlyRate ?? existing.hourlyRate;
    if (nextRate <= 0) {
      throw new HttpError(400, 'Почасовой тариф должен быть больше нуля');
    }

    const nextRevision = existing.currentRevision + 1;
    const now = new Date().toISOString();

    const updated = await this.model.updateFacility(existing._id, {
      name: input.name ? input.name.trim() : existing.name,
      hourlyRate: nextRate,
      openHour: nextOpen,
      closeHour: nextClose,
      status: input.status ?? existing.status,
      description: input.description ? input.description.trim() : existing.description,
      currentRevision: nextRevision,
      updatedAt: now,
    });

    if (!updated) {
      throw new HttpError(500, 'Не удалось обновить карточку площадки');
    }

    await this.model.addRevision({
      _id: `rev-${crypto.randomUUID().slice(0, 8)}`,
      facilityId: updated._id,
      version: nextRevision,
      hourlyRate: updated.hourlyRate,
      openHour: updated.openHour,
      closeHour: updated.closeHour,
      status: updated.status,
      editorId: actor.sub,
      editorName: actor.fullName,
      changeNote: input.changeNote?.trim() || 'Обновление тарифа и параметров расписания',
      createdAt: now,
    });

    await this.cache.invalidatePrefix('facilities:');
    return updated;
  }

  async listRevisions(facilityId: string): Promise<ScheduleRevisionDoc[]> {
    return this.model.listRevisions(facilityId);
  }

  async listSportTypes(): Promise<SportTypeDoc[]> {
    return this.model.listSportTypes();
  }

  getCacheStats(): CacheStats {
    return this.cache.getStats();
  }
}
