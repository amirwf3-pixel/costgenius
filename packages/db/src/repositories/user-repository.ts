/**
 * Drizzle/PostgreSQL implementation of the governance stores (P8-A S1,
 * CG-GOV-SPEC@0.1.0): `UserStore` over `users` and `SessionStore` over `sessions`.
 *
 * Plain, contract-faithful rows: no secrets are derived here (the scrypt/token logic
 * lives at the API boundary — `apps/api/src/auth.ts`), the stores only persist and
 * fetch. Sessions are the one governance family with delete paths (logout, password-
 * change revocation, deactivation revocation, lazy expiry cleanup); `users` rows are
 * never deleted — creation writes the whole row, and password/role/deactivation
 * updates touch exactly their own columns (P8-A S2, CG-GOV §2.3).
 */
import { and, eq, lt, ne, sql } from 'drizzle-orm';
import {
  USER_ROLES,
  type SessionRecord,
  type SessionStore,
  type User,
  type UserRole,
  type UserStore,
} from '@costgenius/projects';
import type { DbExecutor } from '../db-executor.js';
import { DbError } from '../errors.js';
import { sessions, users } from '../schema/index.js';

/** The row shape `select().from(users)` infers (camelCase property names). */
interface UserRow {
  readonly userId: string;
  readonly username: string;
  readonly passwordHash: string;
  readonly role: string;
  readonly isActive: boolean;
  readonly createdAt: string;
}

interface SessionRow {
  readonly sessionTokenHash: string;
  readonly userId: string;
  readonly createdAt: string;
  readonly expiresAt: string;
}

function userFromRow(row: UserRow): User {
  if (!USER_ROLES.includes(row.role as UserRole)) {
    // unreachable behind the users_role_check constraint — fail loudly, never guess
    throw new DbError('PERSISTENCE_CONFLICT', `user "${row.userId}" has an invalid role`);
  }
  return {
    userId: row.userId,
    username: row.username,
    passwordHash: row.passwordHash,
    role: row.role as UserRole,
    isActive: row.isActive,
    createdAt: row.createdAt,
  };
}

function sessionFromRow(row: SessionRow): SessionRecord {
  return {
    sessionTokenHash: row.sessionTokenHash,
    userId: row.userId,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
  };
}

/**
 * Fixed advisory-lock key for the last-active-org_admin guard. This is the ONLY
 * advisory lock in the system (no other code path takes one), so any fixed value
 * works; it is documented here and must stay constant across deployments.
 */
const ORG_ADMIN_GUARD_LOCK_KEY = 727001;

export class DrizzleUserRepository implements UserStore {
  readonly #db: DbExecutor;

  constructor(db: DbExecutor) {
    this.#db = db;
  }

  async findByUsername(username: string): Promise<User | undefined> {
    const row = (await this.#db.select().from(users).where(eq(users.username, username)))[0];
    return row === undefined ? undefined : userFromRow(row);
  }

  async findById(userId: string): Promise<User | undefined> {
    const row = (await this.#db.select().from(users).where(eq(users.userId, userId)))[0];
    return row === undefined ? undefined : userFromRow(row);
  }

  async count(): Promise<number> {
    const row = (await this.#db.select({ n: sql<number>`count(*)::int` }).from(users))[0];
    return row?.n ?? 0;
  }

  async save(user: User): Promise<void> {
    await this.#db.insert(users).values({
      userId: user.userId,
      username: user.username,
      passwordHash: user.passwordHash,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
    });
  }

  async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    await this.#db.update(users).set({ passwordHash }).where(eq(users.userId, userId));
  }

  /** P8-A S2 (CG-GOV §2.3): the org_admin listing — deterministic (createdAt, userId). */
  async list(): Promise<User[]> {
    const rows = await this.#db.select().from(users).orderBy(users.createdAt, users.userId);
    return rows.map((row) => userFromRow(row));
  }

  async updateRole(userId: string, role: UserRole): Promise<void> {
    await this.#db.update(users).set({ role }).where(eq(users.userId, userId));
  }

  async updateIsActive(userId: string, isActive: boolean): Promise<void> {
    await this.#db.update(users).set({ isActive }).where(eq(users.userId, userId));
  }

  /** The last-active-org_admin guard (CG-GOV §2.3) — the instance never locks itself out. */
  async countActiveByRole(role: UserRole): Promise<number> {
    const row = (
      await this.#db
        .select({ n: sql<number>`count(*)::int` })
        .from(users)
        .where(and(eq(users.role, role), eq(users.isActive, true)))
    )[0];
    return row?.n ?? 0;
  }

  /**
   * The organization-level guard lock (CG-GOV §2.3): a PostgreSQL transaction-scoped
   * advisory lock (`pg_advisory_xact_lock`) with a fixed key. The single-tenant
   * instance has exactly one organization, so one fixed key serializes every
   * last-active-admin check-and-mutate transaction; the lock is released
   * automatically at commit/rollback (never leaked on error). The key is arbitrary
   * but FIXED — it must never change while instances sharing the database run
   * different code, or mutual exclusion would silently break.
   */
  async lockOrgAdminGuard(): Promise<void> {
    await this.#db.execute(sql`SELECT pg_advisory_xact_lock(${ORG_ADMIN_GUARD_LOCK_KEY})`);
  }
}

export class DrizzleSessionRepository implements SessionStore {
  readonly #db: DbExecutor;

  constructor(db: DbExecutor) {
    this.#db = db;
  }

  async save(session: SessionRecord): Promise<void> {
    await this.#db.insert(sessions).values({
      sessionTokenHash: session.sessionTokenHash,
      userId: session.userId,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
    });
  }

  async findByTokenHash(sessionTokenHash: string): Promise<SessionRecord | undefined> {
    const row = (
      await this.#db.select().from(sessions).where(eq(sessions.sessionTokenHash, sessionTokenHash))
    )[0];
    return row === undefined ? undefined : sessionFromRow(row);
  }

  async deleteByTokenHash(sessionTokenHash: string): Promise<void> {
    await this.#db.delete(sessions).where(eq(sessions.sessionTokenHash, sessionTokenHash));
  }

  async deleteAllByUserExcept(userId: string, keepTokenHash: string): Promise<void> {
    await this.#db
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), ne(sessions.sessionTokenHash, keepTokenHash)));
  }

  /** P8-A S2: deactivation revokes EVERY session of the user (CG-GOV §2.3). */
  async deleteAllByUser(userId: string): Promise<void> {
    await this.#db.delete(sessions).where(eq(sessions.userId, userId));
  }

  async deleteExpiredBefore(instant: string): Promise<void> {
    await this.#db.delete(sessions).where(lt(sessions.expiresAt, instant));
  }
}
