import fs from 'fs';
import path from 'path';
import type { Collection, Db, MongoClient } from 'mongodb';

export interface StoredDocument {
  _id: string;
}

export class DuplicateKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DuplicateKeyError';
  }
}

export interface DocumentStoreOptions {
  uniqueIndexes?: string[][];
}

/**
 * Паттерн Repository: унифицированное документное хранилище, поддерживающее
 * MongoDB 7 (в контейнерной среде) и прозрачный fallback на локальное JSON-хранилище.
 */
export class DocumentStore<T extends StoredDocument> {
  private readonly dbName: string;
  private readonly collectionName: string;
  private readonly fallbackFile: string;
  private readonly uniqueIndexes: string[][];
  private mongoClient: MongoClient | null = null;
  private mongoCollection: Collection<T> | null = null;
  private memoryDocs: T[] = [];
  private initialized = false;
  private initPromise: Promise<void> | null = null;

  constructor(dbName: string, collectionName: string, options?: DocumentStoreOptions) {
    this.dbName = dbName;
    this.collectionName = collectionName;
    this.uniqueIndexes = options?.uniqueIndexes || [];
    const dataDir = process.env.LOCAL_DATA_DIR || path.resolve(process.cwd(), '.data');
    this.fallbackFile = path.join(dataDir, `${dbName}_${collectionName}.json`);
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const mongoUri = process.env.MONGODB_URI;
      if (mongoUri) {
        try {
          const mongodb = await import('mongodb');
          this.mongoClient = new mongodb.MongoClient(mongoUri, {
            serverSelectionTimeoutMS: 2500,
          });
          await this.mongoClient.connect();
          const db: Db = this.mongoClient.db(this.dbName);
          this.mongoCollection = db.collection<T>(this.collectionName);
          for (const fields of this.uniqueIndexes) {
            const spec: Record<string, 1> = {};
            for (const f of fields) spec[f] = 1;
            await this.mongoCollection.createIndex(spec, { unique: true });
          }
          this.initialized = true;
          return;
        } catch (err) {
          console.warn(
            `[DocumentStore:${this.dbName}.${this.collectionName}] MongoDB недоступна, переход на JSON-fallback:`,
            (err as Error).message
          );
        }
      }

      const dir = path.dirname(this.fallbackFile);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      if (fs.existsSync(this.fallbackFile)) {
        try {
          const raw = fs.readFileSync(this.fallbackFile, 'utf8');
          this.memoryDocs = JSON.parse(raw) as T[];
        } catch {
          this.memoryDocs = [];
        }
      }
      this.initialized = true;
    })();

    return this.initPromise;
  }

  private persistLocal(): void {
    const dir = path.dirname(this.fallbackFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.fallbackFile, JSON.stringify(this.memoryDocs, null, 2), 'utf8');
  }

  async findAll(): Promise<T[]> {
    await this.init();
    if (this.mongoCollection) {
      return (await this.mongoCollection.find({}).toArray()) as unknown as T[];
    }
    return this.memoryDocs.map((d) => ({ ...d }));
  }

  async findById(id: string): Promise<T | null> {
    await this.init();
    if (this.mongoCollection) {
      const doc = await this.mongoCollection.findOne({ _id: id } as never);
      return (doc as unknown as T) || null;
    }
    const found = this.memoryDocs.find((d) => d._id === id);
    return found ? { ...found } : null;
  }

  async findOne(predicate: (doc: T) => boolean): Promise<T | null> {
    const all = await this.findAll();
    return all.find(predicate) || null;
  }

  async filter(predicate: (doc: T) => boolean): Promise<T[]> {
    const all = await this.findAll();
    return all.filter(predicate);
  }

  async insert(doc: T): Promise<T> {
    await this.init();
    if (this.mongoCollection) {
      await this.mongoCollection.insertOne(doc as never);
      return { ...doc };
    }
    this.memoryDocs.push({ ...doc });
    this.persistLocal();
    return { ...doc };
  }

  private matchesUniqueKey(a: T, b: T): boolean {
    if (a._id === b._id) return true;
    const recA = a as unknown as Record<string, unknown>;
    const recB = b as unknown as Record<string, unknown>;
    for (const fields of this.uniqueIndexes) {
      if (fields.every((f) => recA[f] !== undefined && recA[f] === recB[f])) {
        return true;
      }
    }
    return false;
  }

  /**
   * Атомарная пакетная вставка документов с проверкой уникальных индексов.
   * При конфликте уникальности (E11000 / дубликат ключа) выбрасывает DuplicateKeyError.
   */
  async insertManyAtomic(docs: T[]): Promise<T[]> {
    await this.init();
    if (docs.length === 0) return [];

    if (this.mongoCollection) {
      try {
        await this.mongoCollection.insertMany(docs as never[], { ordered: true });
        return docs.map((d) => ({ ...d }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const code = (err as { code?: number })?.code;
        if (code === 11000 || msg.includes('E11000')) {
          throw new DuplicateKeyError(msg);
        }
        throw err;
      }
    }

    // Синхронная проверка и запись без await между ними исключают гонку в Event Loop
    for (let i = 0; i < docs.length; i += 1) {
      const candidate = docs[i];
      if (this.memoryDocs.some((existing) => this.matchesUniqueKey(existing, candidate))) {
        throw new DuplicateKeyError(`Конфликт уникального ключа: ${candidate._id}`);
      }
      for (let j = i + 1; j < docs.length; j += 1) {
        if (this.matchesUniqueKey(candidate, docs[j])) {
          throw new DuplicateKeyError(`Дубликат ключа внутри пакета: ${candidate._id}`);
        }
      }
    }

    const copies = docs.map((d) => ({ ...d }));
    this.memoryDocs.push(...copies);
    this.persistLocal();
    return copies.map((d) => ({ ...d }));
  }

  async deleteWhere<K extends keyof T>(field: K, value: T[K]): Promise<number> {
    await this.init();
    if (this.mongoCollection) {
      const res = await this.mongoCollection.deleteMany({ [field]: value } as never);
      return res.deletedCount || 0;
    }
    const before = this.memoryDocs.length;
    this.memoryDocs = this.memoryDocs.filter((d) => d[field] !== value);
    const deleted = before - this.memoryDocs.length;
    if (deleted > 0) {
      this.persistLocal();
    }
    return deleted;
  }

  async updateById(id: string, patch: Partial<T>): Promise<T | null> {
    await this.init();
    if (this.mongoCollection) {
      await this.mongoCollection.updateOne({ _id: id } as never, { $set: patch } as never);
      return this.findById(id);
    }
    const idx = this.memoryDocs.findIndex((d) => d._id === id);
    if (idx === -1) return null;
    this.memoryDocs[idx] = { ...this.memoryDocs[idx], ...patch };
    this.persistLocal();
    return { ...this.memoryDocs[idx] };
  }

  async deleteById(id: string): Promise<boolean> {
    await this.init();
    if (this.mongoCollection) {
      const res = await this.mongoCollection.deleteOne({ _id: id } as never);
      return res.deletedCount > 0;
    }
    const before = this.memoryDocs.length;
    this.memoryDocs = this.memoryDocs.filter((d) => d._id !== id);
    if (this.memoryDocs.length !== before) {
      this.persistLocal();
      return true;
    }
    return false;
  }

  async count(): Promise<number> {
    const all = await this.findAll();
    return all.length;
  }
}
