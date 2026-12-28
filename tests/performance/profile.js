import React, { useEffect, useState } from 'react';
import * as SQLite from 'expo-sqlite';
import { MatchRepository } from './src/storage/repository.ts';
import { emptyDraft } from './src/storage/model.ts';
import { playerPerformance } from './src/reports/playerPerformance.ts';
import { presets } from './src/domain/presets.ts';
import { notebookDependencies } from './src/platform/notebookDependencies.ts';

const sizes = [10, 100, 250];
const clock = () => performance.now();
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
let latest, start;
const log = value => console.warn('TNPROFILE ' + JSON.stringify(value));

async function seed(size) {
  const db = await SQLite.openDatabaseAsync('profiling-' + size + '.db');
  const repo = new MatchRepository(db);
  await repo.initialize();
  const date = '2026-11-04', stamp = date + 'T12:00:00.000Z';
  // Alternating winners keep the game at deuce throughout the tap samples.
  const events = Array.from({ length: 150 }, (_, i) => ({
    id: 'p' + i, type: 'point', input: { type: 'ending', ending: 'winner', actor: i % 2, stroke: 'forehand',
      observations: { ...emptyDraft().observations, firstServe: 'in', returnResult: 'in' } },
  }));
  const players = [{ id: 'p', name: 'A' }, { id: null, name: 'B' }];
  const match = { schemaVersion: 1, revision: 1, createdAt: stamp, updatedAt: stamp, date, players,
    format: presets['normal-best-of-three'], firstServer: 0, draft: emptyDraft(), mode: 'score', events,
    group: 'Practice', venue: '', round: '', surface: '', conditions: '' };
  await db.withTransactionAsync(async () => {
    await db.runAsync('INSERT OR REPLACE INTO players VALUES (?,?,?)', 'p', 'A', stamp);
    for (let i = 0; i < size; i++) {
      const id = 'm' + i;
      await db.runAsync('INSERT OR REPLACE INTO matches VALUES (?,?,?,?,?)', id, 1, stamp, 'p', JSON.stringify({ ...match, id }));
    }
    await repo.setResumeId('m0');
  });
  notebookDependencies.openRepository = async () => repo;
  const writes = [];
  const save = repo.saveMatch.bind(repo);
  repo.saveMatch = async (...args) => {
    const saved = await save(...args);
    writes.push(clock() - start);
    return saved;
  };
  return writes;
}

export function useProfile(state) {
  useEffect(() => { latest = state; });
  return state;
}

async function settled(check) {
  const until = clock() + 30000;
  while (!latest || latest.busy || !check(latest)) {
    if (latest?.error || clock() > until) throw new Error(latest?.error || 'Timed out');
    await frame();
  }
  await frame();
  await frame();
  return clock() - start;
}

async function run(mount) {
  for (const size of sizes) {
    const writes = await seed(size);
    latest = null;
    start = clock();
    mount(size);
    const launch = await settled(s => s.screen === 'match');
    if (latest.matches.length !== size || latest.projection.points.length !== 150) throw new Error('Unexpected data');
    for (let i = 0; i < 8; i++) {
      await wait(80);
      start = clock();
      await latest.choosePointWinner(i % 2);
      await settled(s => s.projection.points.length === 151 + i);
    }
    const points = writes.splice(0);
    for (let i = 0; i < 8; i++) {
      await wait(80);
      start = clock();
      const winner = i % 2 === 0 ? 0 : null;
      await latest.selectPointDetail(winner === null ? null : { winner });
      await settled(s => (s.record.draft.pending?.winner ?? null) === winner);
    }
    await wait(1500);
    start = clock();
    (latest.selectTab ?? latest.setTab)('report');
    const report = await settled(s => s.tab === 'report');
    start = clock();
    await latest.home();
    const library = await settled(s => s.screen === 'home');
    // Time a full season and repeated opens separately from the cost of rendering.
    const totals = [];
    for (let sample = 0; sample < 3; sample++) {
      await wait(150);
      const before = clock();
      const aggregate = playerPerformance(latest.matches, 'A', 'All dates');
      totals.push(clock() - before);
      if (aggregate.pointCount !== size * 150 + 8) throw new Error('Wrong season point count');
    }
    start = clock();
    latest.showPlayerReport(null);
    const performanceScreen = await settled(s => s.screen === 'player-report');
    log({ size, launch, report, library, points, drafts: writes, totals, performanceScreen });
    mount(0);
    await wait(300);
  }
  log('done');
}

export function Benchmark() {
  const [size, mount] = useState(0);
  useEffect(() => { run(mount).catch(error => log(String(error))); }, []);
  return size ? React.createElement(require('./App.tsx').default, { key: size }) : null;
}
