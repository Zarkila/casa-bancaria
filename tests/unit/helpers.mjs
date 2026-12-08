/** Roller roteirizado: devolve os totais na ordem dada; registra as fórmulas pedidas. */
export function scriptedRoller(totals) {
  const queue = [...totals];
  const calls = [];
  const roller = async (formula) => {
    calls.push(formula);
    if (queue.length === 0) throw new Error(`scriptedRoller sem valores para "${formula}"`);
    return { total: queue.shift() };
  };
  roller.calls = calls;
  roller.remaining = () => queue.length;
  return roller;
}
