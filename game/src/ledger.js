// The ledger: every fire-spread attempt of every round, kept as spread, held
// or blocked, plus the round totals the HUD and the report read from.
export function emptyLedger() {
  return { rounds: [], spread: 0, held: 0, blocked: 0, attempts: 0 };
}

export function recordRound(ledger, round, attempts, windShift) {
  const spread = attempts.filter((a) => a.outcome === 'spread').length;
  const held = attempts.filter((a) => a.outcome === 'held').length;
  const blocked = attempts.filter((a) => a.outcome === 'blocked').length;
  ledger.rounds.push({ round, attempts, spread, held, blocked, windShift });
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
