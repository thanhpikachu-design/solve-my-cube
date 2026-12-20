

import { instantiate } from './cube.uninstantiated.mjs';


const exports = (await instantiate({

})).exports;

export const {
    puzzles,
    solvedState,
    isSolved,
    apply,
    inverse,
    degrees,
    faceLayout,
    validate,
    solve,
    prepare,
    scramble,
    mix,
    levelTurns,
    levelAfter,
    lessons,
    patterns,
    algorithms,
    statistics,
    faceAngle,
    homeAngle,
    draw,
    pick,
    swipe,
    scanReset,
    scanRead,
    scanKeep,
    scanFinish,
    memory,
    _initialize,
    startUnitTests
} = exports;

