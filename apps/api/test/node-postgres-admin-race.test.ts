/**
 * Real-PostgreSQL concurrency proof for the last-active-org_admin guard (CG-GOV §2.3).
 *
 * The guard in `changeUserRole`/`deactivateUser` is a check-then-act invariant: an
 * operation may remove admin privileges only while at least one OTHER active
 * org_admin remains. The previous implementation evaluated the active-admin count
 * OUTSIDE the mutation transaction, so two simultaneous operations could both
 * observe two active admins and both remove admin privileges — leaving the
 * instance with no active administrator (a lockout: the §1.5 bootstrap never
 * re-runs). The fix runs the target read, the count check, the mutation and the
 * audit append in ONE transaction that first takes a transaction-scoped advisory
 * lock (`lockOrgAdminGuard`), so the second operation blocks and re-reads the
 * count only after the first commits.
 *
 * This suite proves the invariant against a REAL PostgreSQL server over TCP (two
 * independent connection pools — genuine cross-connection concurrency), NOT against
 * PGlite (single-connection: it cannot reproduce a cross-connection race) and NOT
 * against mocks (the production service functions and the production Drizzle
 * repositories run unmodified). It is gated by COSTGENIUS_SMOKE_DATABASE_URL, like
 * the other real-server suites; without that variable it is SKIPPED and is not
 * reported as verification. Each scenario fires the two operations truly
 * concurrently (`Promise.allSettled` over two pools) and asserts the contract
 * outcome: exactly one winner, the loser rejected with the stable 409
 * `CANNOT_DEACTIVATE_LAST_ORG_ADMIN`, and at least one active org_admin persisted.
 * The same scenarios FAIL against the pre-fix shape (count checked outside the
 * transaction) — the race window spans several round trips, so concurrent starts
 * overlap deterministically.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb, createDbPool, migrateDatabase, type DbClient } from '@costgenius/db';
import type { Actor, User, UserStore } from '@costgenius/projects';
import { bindRepositories, transactOver } from '../src/composition.js';
import { hashPassword, type AuditedAuthDependencies } from '../src/auth.js';
import {
  changeUserRole,
  deactivateUser,
  UserManagementError,
  type PublicUser,
} from '../src/user-management.js';

const SMOKE_URL = process.env['COSTGENIUS_SMOKE_DATABASE_URL'];
const MIGRATIONS_FOLDER = new URL('../../../packages/db/migrations', import.meta.url).pathname;
const FIXED_INSTANT = '2026-01-01T00:00:00Z';
const ROUNDS = 8;

/** The production dependency set bound to one database handle (one pool). */
function depsFor(db: DbClient): AuditedAuthDependencies {
  const bound = bindRepositories(db);
  return {
    users: bound.users,
    sessions: bound.sessions,
    clock: () => FIXED_INSTANT,
    audit: bound.audit,
    transact: transactOver(db),
  };
}

/** Seeds one ACTIVE org_admin through the real store (the race scenarios' fixtures). */
async function seedAdmin(users: UserStore, passwordHash: string, username: string): Promise<User> {
  const user: User = {
    userId: randomUUID(),
    username,
    passwordHash,
    role: 'org_admin',
    isActive: true,
    createdAt: FIXED_INSTANT,
  };
  await users.save(user);
  return user;
}

function actorOf(user: User): Actor {
  return { userId: user.userId, username: user.username };
}

/** Asserts a settled operation is the contract 409 (never a driver/unknown error). */
function expectLastAdminRejection(result: PromiseSettledResult<PublicUser>): void {
  expect(result.status).toBe('rejected');
  if (result.status === 'rejected') {
    expect(result.reason).toBeInstanceOf(UserManagementError);
    expect((result.reason as UserManagementError).code).toBe('CANNOT_DEACTIVATE_LAST_ORG_ADMIN');
  }
}

/** Asserts a settled operation succeeded and returns its public profile. */
function expectSuccess(result: PromiseSettledResult<PublicUser>): PublicUser {
  expect(result.status).toBe('fulfilled');
  if (result.status !== 'fulfilled') throw new Error('expected the operation to succeed');
  return result.value;
}

describe.skipIf(SMOKE_URL === undefined)(
  'last-active-org_admin guard under real cross-connection concurrency',
  () => {
    let poolA: ReturnType<typeof createDbPool>;
    let poolB: ReturnType<typeof createDbPool>;
    let depsA: AuditedAuthDependencies;
    let depsB: AuditedAuthDependencies;
    let passwordHash: string;

    beforeAll(async () => {
      // The smoke URL is a disposable, dedicated database shared sequentially by the
      // real-server suites. Use the same clean-slate prologue as those suites so a
      // predecessor's tables, migration journal or trigger functions cannot leak in.
      const setup = createDbPool(SMOKE_URL as string);
      try {
        await setup.query(
          'DROP TABLE IF EXISTS takeoff_lines, takeoff_sheets, finalized_takeoffs, takeoff_documents, boq_lines, finalized_estimates, estimate_versions, pricebook_editions, estimates, sessions, audit_events, users, projects CASCADE',
        );
        await setup.query('DROP SCHEMA IF EXISTS drizzle CASCADE');
        await setup.query(
          'DROP FUNCTION IF EXISTS pricebook_editions_guard_immutable_columns(), pricebook_editions_forbid_delete(), estimate_versions_guard_edition_binding(), estimate_versions_stamp_active_edition() CASCADE',
        );
      } finally {
        await setup.end();
      }

      // Two INDEPENDENT pools: the racing operations run on separate connections,
      // so their transactions genuinely interleave at the server.
      poolA = createDbPool(SMOKE_URL as string);
      poolB = createDbPool(SMOKE_URL as string);
      const dbA = createDb(poolA);
      await migrateDatabase(dbA, MIGRATIONS_FOLDER);
      depsA = depsFor(dbA);
      depsB = depsFor(createDb(poolB));
      passwordHash = await hashPassword('race-fixture-password-123');
    }, 120_000);

    afterAll(async () => {
      await poolA.end();
      await poolB.end();
    });

    /** Each round is an independent two-admin instance; no prior fixture may mask the guard. */
    async function resetGovernance(): Promise<void> {
      // The smoke database is disposable. CASCADE removes audit/session rows and any
      // other governance references before the users rows, keeping every round at two admins.
      await poolA.query('TRUNCATE TABLE users CASCADE');
    }

    beforeEach(async () => {
      await resetGovernance();
    });

    it('concurrent demote vs demote: exactly one winner, the instance keeps an active admin', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        await resetGovernance();
        const tag = `demote-${String(round)}`;
        const adminA = await seedAdmin(depsA.users, passwordHash, `${tag}-a`);
        const adminB = await seedAdmin(depsB.users, passwordHash, `${tag}-b`);

        const results = await Promise.allSettled([
          changeUserRole(depsA, actorOf(adminA), adminB.userId, 'viewer'),
          changeUserRole(depsB, actorOf(adminB), adminA.userId, 'viewer'),
        ]);

        const fulfilled = results.filter((r) => r.status === 'fulfilled');
        const rejected = results.filter((r) => r.status === 'rejected');
        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expectLastAdminRejection(rejected[0] as PromiseSettledResult<PublicUser>);

        // THE invariant, read back on a fresh connection: at least one active admin.
        expect(await depsA.users.countActiveByRole('org_admin')).toBeGreaterThanOrEqual(1);
        // The winner's demotion really persisted; the loser changed nothing.
        const winner = expectSuccess(fulfilled[0] as PromiseSettledResult<PublicUser>);
        const loserId = winner.userId === adminA.userId ? adminB.userId : adminA.userId;
        const loser = await depsA.users.findById(loserId);
        expect(loser?.role).toBe('org_admin');
        expect(loser?.isActive).toBe(true);
      }
    });

    it('concurrent deactivate vs deactivate: exactly one winner, the instance keeps an active admin', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        await resetGovernance();
        const tag = `deactivate-${String(round)}`;
        const adminA = await seedAdmin(depsA.users, passwordHash, `${tag}-a`);
        const adminB = await seedAdmin(depsB.users, passwordHash, `${tag}-b`);

        const results = await Promise.allSettled([
          deactivateUser(depsA, actorOf(adminA), adminB.userId),
          deactivateUser(depsB, actorOf(adminB), adminA.userId),
        ]);

        const fulfilled = results.filter((r) => r.status === 'fulfilled');
        const rejected = results.filter((r) => r.status === 'rejected');
        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expectLastAdminRejection(rejected[0] as PromiseSettledResult<PublicUser>);

        expect(await depsA.users.countActiveByRole('org_admin')).toBeGreaterThanOrEqual(1);
        const winner = expectSuccess(fulfilled[0] as PromiseSettledResult<PublicUser>);
        expect(winner.isActive).toBe(false);
        const loserId = winner.userId === adminA.userId ? adminB.userId : adminA.userId;
        const loser = await depsA.users.findById(loserId);
        expect(loser?.role).toBe('org_admin');
        expect(loser?.isActive).toBe(true);
      }
    });

    it('concurrent demote vs deactivate: exactly one winner, the instance keeps an active admin', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        await resetGovernance();
        const tag = `mixed-${String(round)}`;
        const adminA = await seedAdmin(depsA.users, passwordHash, `${tag}-a`);
        const adminB = await seedAdmin(depsB.users, passwordHash, `${tag}-b`);

        const results = await Promise.allSettled([
          changeUserRole(depsA, actorOf(adminA), adminB.userId, 'estimator'),
          deactivateUser(depsB, actorOf(adminB), adminA.userId),
        ]);

        const fulfilled = results.filter((r) => r.status === 'fulfilled');
        const rejected = results.filter((r) => r.status === 'rejected');
        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expectLastAdminRejection(rejected[0] as PromiseSettledResult<PublicUser>);

        expect(await depsA.users.countActiveByRole('org_admin')).toBeGreaterThanOrEqual(1);
        // Exactly one of the two targets lost admin privileges; the other is untouched.
        const aAfter = await depsA.users.findById(adminA.userId);
        const bAfter = await depsA.users.findById(adminB.userId);
        const stillAdmin = [aAfter, bAfter].filter(
          (u) => u?.role === 'org_admin' && u.isActive,
        ).length;
        expect(stillAdmin).toBe(1);
      }
    });

    it('liveness: with THREE active admins, two concurrent demotions both succeed (no false 409)', async () => {
      const adminA = await seedAdmin(depsA.users, passwordHash, 'liveness-a');
      const adminB = await seedAdmin(depsB.users, passwordHash, 'liveness-b');
      await seedAdmin(depsA.users, passwordHash, 'liveness-c');

      const results = await Promise.allSettled([
        changeUserRole(depsA, actorOf(adminA), adminB.userId, 'viewer'),
        changeUserRole(depsB, actorOf(adminB), adminA.userId, 'viewer'),
      ]);

      // The guard must not over-serialize: removing two of three admins is legal.
      expectSuccess(results[0]);
      expectSuccess(results[1]);
      expect(await depsA.users.countActiveByRole('org_admin')).toBe(1);
    });

    it('sequential guard still holds: after one demotion, demoting the last admin is 409', async () => {
      const adminA = await seedAdmin(depsA.users, passwordHash, 'sequential-a');
      const adminB = await seedAdmin(depsB.users, passwordHash, 'sequential-b');

      const first = await changeUserRole(depsA, actorOf(adminA), adminB.userId, 'viewer');
      expect(first.role).toBe('viewer');

      await expect(
        changeUserRole(depsB, actorOf(adminB), adminA.userId, 'viewer'),
      ).rejects.toMatchObject({
        name: 'UserManagementError',
        code: 'CANNOT_DEACTIVATE_LAST_ORG_ADMIN',
      });
      expect(await depsA.users.countActiveByRole('org_admin')).toBe(1);
    });

    it('the losing transaction rolls back completely: exactly one audit event per race', async () => {
      const adminA = await seedAdmin(depsA.users, passwordHash, 'audit-a');
      const adminB = await seedAdmin(depsB.users, passwordHash, 'audit-b');

      const before = await poolA.query<{ n: string }>(
        'SELECT count(*)::text AS n FROM audit_events',
      );
      const results = await Promise.allSettled([
        changeUserRole(depsA, actorOf(adminA), adminB.userId, 'viewer'),
        changeUserRole(depsB, actorOf(adminB), adminA.userId, 'viewer'),
      ]);
      const after = await poolA.query<{ n: string }>(
        'SELECT count(*)::text AS n FROM audit_events',
      );

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      // The winner's mutation + its audit event committed together; the loser's
      // transaction left no event behind (no partial state survives a 409).
      expect(Number(after.rows[0]?.n ?? '0') - Number(before.rows[0]?.n ?? '0')).toBe(1);
    });
  },
);
