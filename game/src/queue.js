// A tiny FIFO for the fire round's attempts, so the ledger fills in one
// attempt at a time instead of all at once. Headless shots drain it at once.
export function makeQueue(items = []) {
  return { items: [...items] };
}

export function push(queue, item) {
  queue.items.push(item);
}

export function drain(queue) {
  const all = queue.items;
  queue.items = [];
  return all;
}

export function take(queue, n = 1) {
  return queue.items.splice(0, n);
}

export function size(queue) {
  return queue.items.length;
}
