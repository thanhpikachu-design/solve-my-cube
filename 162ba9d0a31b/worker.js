// Bộ giải chạy ở đây để trang không bị đứng hình trong lúc tính.
import * as cube from './cube.mjs';

onmessage = ({ data }) => {
  const { id, type, puzzle, state, method, goal, budget, turns } = data;
  try {
    if (type === 'prepare') cube.prepare(puzzle);
    if (type === 'solve') cube.solve(state, method, goal || '', budget, (kind, value, json) => postMessage({ id, kind, value, json }));
    if (type === 'scramble') {
      const done = (text, end) => postMessage({ id, kind: 'scramble', text, state: end });
      turns === undefined ? cube.scramble(puzzle, done) : cube.mix(puzzle, turns, done);
    }
  } catch (error) {
    postMessage({ id, kind: 'failed', json: 'ERROR', message: String(error) });
  }
};
postMessage({ kind: 'ready' });
