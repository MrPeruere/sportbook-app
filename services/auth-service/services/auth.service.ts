import crypto from 'crypto';
import { hashPassword, signJwt, verifyPassword } from '../../../shared/auth-crypto';
import { HttpError } from '../../../shared/http-utils';
import { PublicUser, UserRole } from '../../../shared/types';
import { toPublicUser, UserModel } from '../models/user.model';

export interface AuthPayload {
  accessToken: string;
  user: PublicUser;
}

const VALID_ROLES: Set<UserRole> = new Set(['client', 'trainer', 'manager', 'admin']);

export class AuthService {
  constructor(private readonly userModel: UserModel) {}

  async init(): Promise<void> {
    await this.userModel.seedIfEmpty();
  }

  async register(input: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    role?: UserRole;
  }): Promise<AuthPayload> {
    const email = (input.email || '').trim().toLowerCase();
    const fullName = (input.fullName || '').trim();
    const password = input.password || '';
    const role: UserRole = input.role && VALID_ROLES.has(input.role) ? input.role : 'client';

    if (!email.includes('@')) {
      throw new HttpError(400, 'Некорректный адрес электронной почты');
    }
    if (password.length < 6) {
      throw new HttpError(400, 'Пароль должен содержать не менее 6 символов');
    }
    if (fullName.length < 2) {
      throw new HttpError(400, 'Укажите имя и фамилию пользователя');
    }

    const existing = await this.userModel.findByEmail(email);
    if (existing) {
      throw new HttpError(409, 'Пользователь с таким email уже зарегистрирован');
    }

    const doc = await this.userModel.create({
      _id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      email,
      fullName,
      phone: (input.phone || '+7 (900) 000-00-00').trim(),
      role,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    });

    const user = toPublicUser(doc);
    const accessToken = signJwt({
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    });
    return { accessToken, user };
  }

  async login(email: string, password: string): Promise<AuthPayload> {
    const normalized = (email || '').trim().toLowerCase();
    const doc = await this.userModel.findByEmail(normalized);
    if (!doc || !verifyPassword(password || '', doc.passwordHash)) {
      throw new HttpError(401, 'Неверный email или пароль');
    }
    const user = toPublicUser(doc);
    const accessToken = signJwt({
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    });
    return { accessToken, user };
  }

  async getProfile(userId: string): Promise<PublicUser> {
    const doc = await this.userModel.findById(userId);
    if (!doc) {
      throw new HttpError(404, 'Пользователь не найден');
    }
    return toPublicUser(doc);
  }

  async listUsers(): Promise<PublicUser[]> {
    const docs = await this.userModel.findAll();
    return docs.map(toPublicUser);
  }
}
