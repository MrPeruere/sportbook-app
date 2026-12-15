import { DocumentStore } from '../../../shared/document-store';
import { hashPassword } from '../../../shared/auth-crypto';
import { PublicUser, UserDoc } from '../../../shared/types';

export function toPublicUser(doc: UserDoc): PublicUser {
  return {
    id: doc._id,
    email: doc.email,
    fullName: doc.fullName,
    phone: doc.phone,
    role: doc.role,
    createdAt: doc.createdAt,
  };
}

export class UserModel {
  private readonly store = new DocumentStore<UserDoc>('sportbook_auth', 'users');

  async seedIfEmpty(): Promise<void> {
    const existing = await this.store.count();
    if (existing > 0) return;
    const now = '2026-11-15T09:00:00.000Z';
    const seedUsers: UserDoc[] = [
      {
        _id: 'usr-client-1',
        email: 'client@sportbook.ru',
        fullName: 'Алексей Морозов',
        phone: '+7 (916) 420-11-22',
        role: 'client',
        passwordHash: hashPassword('Sport123!'),
        createdAt: now,
      },
      {
        _id: 'usr-trainer-1',
        email: 'trainer@sportbook.ru',
        fullName: 'Дмитрий Соколов',
        phone: '+7 (916) 510-33-44',
        role: 'trainer',
        passwordHash: hashPassword('Sport123!'),
        createdAt: now,
      },
      {
        _id: 'usr-manager-1',
        email: 'manager@sportbook.ru',
        fullName: 'Елена Смирнова',
        phone: '+7 (916) 700-55-66',
        role: 'manager',
        passwordHash: hashPassword('Sport123!'),
        createdAt: now,
      },
      {
        _id: 'usr-admin-1',
        email: 'admin@sportbook.ru',
        fullName: 'Сергей Волков',
        phone: '+7 (916) 800-77-88',
        role: 'admin',
        passwordHash: hashPassword('Sport123!'),
        createdAt: now,
      },
    ];
    for (const user of seedUsers) {
      await this.store.insert(user);
    }
  }

  async findByEmail(email: string): Promise<UserDoc | null> {
    const normalized = email.trim().toLowerCase();
    return this.store.findOne((u) => u.email.toLowerCase() === normalized);
  }

  async findById(id: string): Promise<UserDoc | null> {
    return this.store.findById(id);
  }

  async findAll(): Promise<UserDoc[]> {
    return this.store.findAll();
  }

  async create(doc: UserDoc): Promise<UserDoc> {
    return this.store.insert(doc);
  }
}
