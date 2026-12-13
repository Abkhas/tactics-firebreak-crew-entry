// The ledger: every fire-spread attempt of every round, kept as spread, held
// or blocked with the hex it came from, plus the round totals the HUD and the
// report read from, and the audit that proves the book balances exactly.
export function emptyLedger() {
  return { rounds: [], spread: 0, held: 0, blocked: 0, attempts: 0 };
}

export function recordRound(ledger, round, attempts, windShift, end) {
  const spread = attempts.filter((a) => a.outcome === 'spread').length;
  const held = attempts.filter((a) => a.outcome === 'held').length;
  const blocked = attempts.filter((a) => a.outcome === 'blocked').length;
  ledger.rounds.push({ round, attempts, spread, held, blocked, windShift, end });
  ledger.spread += spread;
  ledger.held += held;
  ledger.blocked += blocked;
  ledger.attempts += attempts.length;
  return ledger;
}

export function ledgerSummary(ledger) {
  return `${ledger.spread} spread · ${ledger.held} held · ${ledger.blocked} blocked`;
}

export function lastRound(ledger) {
  return ledger.rounds[ledger.rounds.length - 1] ?? null;
}

export function lastAttempts(ledger, n) {
  const all = ledger.rounds.flatMap((r) => r.attempts.map((a) => ({ ...a, round: r.round })));
  return all.slice(-n);
}

// The exact proof: every attempt is one row with a source hex, every row is
// spread, held or blocked, the round sums equal the running totals, and the
// tiles that ever burned equal the initial edge plus the spread rows.
// Returns the lines of the proof and whether every one of them holds.
export function auditLedger(state) {
  const ledger = state.ledger;
  const rows = ledger.rounds.flatMap((r) => r.attempts.map((a) => ({ ...a, round: r.round })));
  const lines = [];

  const noSource = rows.filter((a) => !a.from || typeof a.from.c !== 'number' || typeof a.from.r !== 'number');
  // A source burns two rounds, so it may retry the same neighbour: identity is round + from + to.
  const keyed = new Set(rows.map((a) => `${a.round}:${a.from.c},${a.from.r}>${a.c},${a.r}`));
  lines.push({
    label: 'rows',
    text: `${rows.length} rows, ${keyed.size} distinct round·from→to, ${noSource.length} without a source`,
    ok: noSource.length === 0 && keyed.size === rows.length,
  });

  const tally = { spread: 0, held: 0, blocked: 0 };
  for (const a of rows) tally[a.outcome] += 1;
  lines.push({
    label: 'books',
    text: `books ${ledger.attempts} = ${ledger.spread} spread + ${ledger.held} held + ${ledger.blocked} blocked`,
    ok: ledger.attempts === rows.length &&
      ledger.spread === tally.spread && ledger.held === tally.held && ledger.blocked === tally.blocked &&
      ledger.attempts === ledger.spread + ledger.held + ledger.blocked,
  });

  let runSum = 0;
  let firstBad = null;
  for (const r of ledger.rounds) {
    runSum += r.attempts.length;
    const parts = r.attempts.reduce((acc, a) => ((acc[a.outcome] += 1), acc), { spread: 0, held: 0, blocked: 0 });
    if (!firstBad && (parts.spread !== r.spread || parts.held !== r.held || parts.blocked !== r.blocked)) firstBad = r.round;
  }
  const sumOfRounds = ledger.rounds.reduce((s, r) => s + r.spread + r.held + r.blocked, 0);
  lines.push({
    label: 'rounds',
    text: `${ledger.rounds.length} rounds, ${sumOfRounds} rows summed${firstBad ? `, round ${firstBad} totals disagree` : ', each round total agrees'}`,
    ok: runSum === ledger.attempts && sumOfRounds === ledger.attempts && firstBad === null,
  });

  const everTouched = state.burned.size + state.burning.length;
  lines.push({
    label: 'ground',
    text: `ground ${everTouched} = ${state.initialIgnitions} ignition + ${ledger.spread} spread`,
    ok: everTouched === state.initialIgnitions + ledger.spread && state.ignited === everTouched,
  });

  return { ok: lines.every((l) => l.ok), lines };
}

export function auditSummary(state) {
  const audit = auditLedger(state);
  const l = state.ledger;
  if (!audit.ok) return `LEDGER UNPROVED: ${audit.lines.filter((x) => !x.ok).map((x) => x.label).join(', ')}`;
  return `LEDGER PROVED: ${l.attempts} rows = ${l.spread}+${l.held}+${l.blocked} · ground ${state.ignited} = ${state.initialIgnitions}+${l.spread}`;
}
