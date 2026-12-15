import { EventEmitter } from 'events';
import childProcess from 'child_process';
import DatabaseStore from '../../src/flux/stores/database-store';

describe('DatabaseStore._query', () => {
  let wasOpen;

  beforeEach(() => {
    jasmine.unspy(DatabaseStore, '_query');
    wasOpen = DatabaseStore._open;
    DatabaseStore._open = true;
    // Specs reuse the same queries, so a cached result would mask the code path under test.
    DatabaseStore._queryResultCache.clear();
  });

  afterEach(() => {
    DatabaseStore._open = wasOpen;
    DatabaseStore._agent = null;
    DatabaseStore._agentSpawnFailed = false;
  });

  it('rejects when the query fails in this process', async () => {
    spyOn(DatabaseStore, '_executeLocally').andCallFake(async () => {
      throw new Error('no such column: foo');
    });
    let error = null;
    await DatabaseStore._query('SELECT foo FROM Thread').catch((e) => (error = e));
    expect(error.message).toContain('no such column');
  });

  const startAgent = () => {
    const agent: any = new EventEmitter();
    agent.send = jasmine.createSpy('send');
    agent.kill = () => {};
    spyOn(childProcess, 'fork').andReturn(agent);
    return agent;
  };

  it('runs a query in this process when the agent exits before answering it', async () => {
    const agent = startAgent();
    spyOn(DatabaseStore, '_executeLocally').andCallFake(async () => [{ id: 't1' }]);

    const pending = DatabaseStore._query('SELECT * FROM Thread', [], true);
    await Promise.resolve();
    expect(agent.send).toHaveBeenCalled();
    agent.emit('close', 0); // the agent's 5s idle exit, racing the query

    expect(await pending).toEqual([{ id: 't1' }]);
    expect(DatabaseStore._agent).toBe(null);
  });

  it('rejects that query if it fails in this process too', async () => {
    const agent = startAgent();
    spyOn(DatabaseStore, '_executeLocally').andCallFake(async () => {
      throw new Error('unable to open database file');
    });

    const pending = DatabaseStore._query('SELECT * FROM Thread', [], true);
    await Promise.resolve();
    agent.emit('close', 1);

    let error = null;
    await pending.catch((e) => (error = e));
    expect(error.message).toContain('unable to open database file');
  });
});

describe('DatabaseStore query result cache', () => {
  let wasOpen;

  beforeEach(() => {
    jasmine.unspy(DatabaseStore, '_query');
    wasOpen = DatabaseStore._open;
    DatabaseStore._open = true;
    DatabaseStore._queryResultCache.clear();
  });

  afterEach(() => {
    DatabaseStore._open = wasOpen;
    DatabaseStore._queryResultCache.clear();
  });

  it('serves a repeated SELECT from the cache, as a copy of the array', async () => {
    spyOn(DatabaseStore, '_executeLocally').andCallFake(async () => [{ id: 't1' }]);
    const first = await DatabaseStore._query('SELECT * FROM `Thread`');
    const second = await DatabaseStore._query('SELECT * FROM `Thread`');
    expect((DatabaseStore._executeLocally as any).callCount).toBe(1);
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });

  it('does not cache queries it cannot attribute to a table', async () => {
    spyOn(DatabaseStore, '_executeLocally').andCallFake(async () => [{ n: 1 }]);
    await DatabaseStore._query('SELECT 1');
    await DatabaseStore._query('SELECT 1');
    expect((DatabaseStore._executeLocally as any).callCount).toBe(2);
  });

  it('evicts tables derived from a changed model, such as ThreadCounts for Thread', async () => {
    spyOn(DatabaseStore, '_executeLocally').andCallFake(async () => [{ unread: 1 }]);
    await DatabaseStore._query('SELECT * FROM `ThreadCounts`');
    await DatabaseStore._query('SELECT * FROM `Contact`');
    DatabaseStore._invalidateQueryCache('Thread');
    await DatabaseStore._query('SELECT * FROM `ThreadCounts`');
    await DatabaseStore._query('SELECT * FROM `Contact`');
    expect((DatabaseStore._executeLocally as any).callCount).toBe(3);
  });

  it('does not cache rows read before a change that arrived mid-query', async () => {
    let finish;
    spyOn(DatabaseStore, '_executeLocally').andCallFake(
      () => new Promise((resolve) => (finish = resolve))
    );
    const pending = DatabaseStore._query('SELECT * FROM `Thread`');
    await Promise.resolve();
    DatabaseStore._invalidateQueryCache('Thread');
    finish([{ id: 'stale' }]);
    await pending;
    expect(DatabaseStore._queryResultCache.size).toBe(0);
  });
});
