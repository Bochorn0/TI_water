/** Weighted average cost after a receipt. onHand is quantity before the receipt. */
export function nextAverageCost(onHand, avgCost, incomingQty, unitCost) {
  const held = Number(onHand);
  const avg = Number(avgCost);
  const incoming = Number(incomingQty);
  const cost = Number(unitCost);
  const totalQty = held + incoming;
  if (!(incoming > 0) || !Number.isFinite(cost) || cost < 0) {
    return round4(avg);
  }
  if (!(totalQty > 0)) return round4(cost);
  return round4((held * avg + incoming * cost) / totalQty);
}

export function roundTo(value, decimals) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const factor = 10 ** decimals;
  return Math.round((n + Number.EPSILON) * factor) / factor;
}

export function round3(value) {
  return roundTo(value, 3);
}

export function round4(value) {
  return roundTo(value, 4);
}

export function round2(value) {
  return roundTo(value, 2);
}
