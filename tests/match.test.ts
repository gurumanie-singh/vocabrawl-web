// Whole matches, played in milliseconds with a clock of their own.

import { describe, expect, test } from 'vitest';
import { SeededRandom } from '../src/games/random.ts';
import { type Game, GAMES, isTurnBased, progress, TIME_LIMIT } from '../src/games/game.ts';
import { MARK_COLORS, people, withBots } from '../src/match/players.ts';
import { Room, type RoomOptions, type Round } from '../src/match/room.ts';
import { bank } from './bank.ts';

/** A room whose time only passes when it's told to. */
function table(options: Partial<RoomOptions> & Pick<RoomOptions, 'games'>, seed = 1) {
  let now = 100, seeds = seed;
  const finished: Round[] = [];
  const room = new Room({
    style: 'solo', seats: withBots(0, 2, 0.5), bank,
    clock: () => now, makeSeed: () => seeds++, onFinish: (round) => finished.push(round), ...options,
  }).start();
  const pass = (seconds: number) => {
    for (let step = 0; step < Math.round(seconds * 10); step++) {
      now += 0.1;
      room.tick();
    }
  };
  /** Lets time pass until something is true, and fails if it never is. */
  const until = (isDone: () => boolean, most = 2000) => {
    for (let step = 0; step < most * 10; step++) {
      if (isDone()) return;
      pass(0.1);
    }
    throw new Error(`Still waiting after ${most} seconds in ${room.round.game}, ${room.phase}`);
  };
  return { room, finished, pass, until, jump: (seconds: number) => (now += seconds) };
}

const done = (score: number) => progress({ score, steps: 1, isFinished: true, time: 5 });

describe('a race against bots', () => {
  test('counts down, then ends shortly after the player finishes', () => {
    const { room, finished, pass, until } = table({ games: ['crack'] });
    expect(room.phase).toBe('playing');
    expect(room.elapsed).toBeCloseTo(-Room.COUNTDOWN);
    pass(10);
    room.report(done(5000));
    pass(1);
    expect(room.phase).toBe('playing');
    until(() => room.phase === 'scores', 1);
    expect(finished).toHaveLength(1);
    expect(room.round.standings[0]).toMatchObject({ id: 'you', place: 1, points: 3 });
    // The bots are credited with the race they would have finished.
    for (const { id, progress: result } of room.round.standings.slice(1)) expect(result, id).toMatchObject({ isFinished: true });
  });

  test('ends by itself when time runs out', () => {
    const { room, until, pass } = table({ games: ['grid'] });
    pass(TIME_LIMIT.grid + Room.COUNTDOWN);
    expect(room.clockNow.left).toBeCloseTo(0);
    until(() => room.phase === 'scores', 1);
    expect(room.round.standings.at(-1)).toMatchObject({ id: 'you', progress: { score: 0 } });
  });

  test('can be played alone', () => {
    const { room, pass } = table({ games: ['blitz'], seats: withBots(3, 0, 0.5) });
    pass(5);
    room.report(done(900));
    pass(2);
    expect(room.phase).toBe('scores');
    expect(room.round.standings).toEqual([{ id: 'you', place: 1, points: 0, left: false, progress: done(900) }]);
  });

  test('a finished result can’t be changed', () => {
    const { room, pass } = table({ games: ['crack'] });
    pass(6);
    room.report(done(300));
    room.report(done(9999));
    expect(room.progressOf('you').score).toBe(300);
  });

  test('waits while the page is hidden', () => {
    const { room, pass, jump } = table({ games: ['scramble'] });
    pass(20);
    const before = room.elapsed;
    jump(600);
    room.tick();
    expect(room.elapsed).toBeCloseTo(before, 5);
    expect(room.phase).toBe('playing');
  });
});

describe('sharing a screen', () => {
  test('everyone has a turn at the same puzzle', () => {
    const { room, pass, until } = table({ style: 'pass', seats: people(['Ann', '', 'Cy']), games: ['crack'] });
    const order = room.round.players;
    expect([...order].sort()).toEqual(['player-1', 'player-2', 'player-3']);
    const { seed } = room.round;
    order.forEach((id, index) => {
      expect(room.phase).toBe('handoff');
      expect(room.playerHere).toBe(id);
      // Nothing starts until the next person says so.
      pass(30);
      expect(room.phase).toBe('handoff');
      room.takeScreen();
      expect(room.elapsed).toBeCloseTo(-Room.COUNTDOWN);
      pass(8);
      room.report(done(100 * (index + 1)));
      until(() => room.phase !== 'playing', 3);
      expect(room.round.seed).toBe(seed);
    });
    expect(room.phase).toBe('scores');
    expect(room.round.standings.map(({ id }) => id)).toEqual([...order].reverse());
    expect(room.seat('player-2').name).toBe('Player 2');
  });

  test('in a turn-based game nobody passes anything until it’s their turn', () => {
    const { room, until } = table({ style: 'pass', seats: people(['Ann', 'Ben']), games: ['duel'] });
    expect(room.phase).toBe('playing');
    until(() => room.elapsed > 0);
    const first = room.playerHere;
    expect(room.play('STARE')).toBeNull();
    expect(room.playerHere).not.toBe(first);
    expect(room.isMyTurn).toBe(true);
  });
});

describe('a brawl', () => {
  test('adds up three games, and is mixed again for a rematch', () => {
    const games: Game[] = ['crack', 'grid', 'blitz'];
    const { room, finished, pass } = table({ games, isMix: true, seats: withBots(0, 3, 0) });
    for (const [index, game] of games.entries()) {
      expect(room.round).toMatchObject({ index, game });
      expect(room.isLastRound).toBe(index === 2);
      pass(5);
      room.report(done(1e6));
      pass(2);
      expect(room.phase).toBe('scores');
      expect(room.seat('you')).toMatchObject({ points: 4 * (index + 1), wins: index + 1 });
      room.next();
    }
    expect(finished).toHaveLength(3);
    expect(room.leaderboard.map(({ points, wins }) => [points, wins])).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
    expect(room.games).toHaveLength(3);
    expect(new Set(room.games).size).toBe(3);
  });

  test('gives every round a puzzle of its own', () => {
    const { room, pass } = table({ games: ['crack', 'scramble'] });
    const first = room.round.seed;
    pass(5);
    room.report(done(1));
    pass(2);
    room.next();
    expect(room.round.seed).not.toBe(first);
  });
});

test('matched bots keep up from one match to the next', () => {
  let skill = 0.3;
  const { room, pass } = table({ games: ['crack'], seats: withBots(0, 3, 0), skill: () => skill });
  const strengths = () => room.seats.flatMap((seat) => seat.skill ?? []).map((value) => Number(value.toFixed(2)));
  expect(strengths()).toEqual([0.3, 0.18, 0.38]);
  pass(5);
  room.report(done(1));
  pass(2);
  skill = 0.5;
  room.next();
  expect(strengths()).toEqual([0.5, 0.38, 0.58]);
});

test('matched bots stay close to the player during a race', () => {
  const seats = () => withBots(0, 1, 0.5, () => 0);
  const score = (mine: number, isMatched: boolean) => {
    const { room, pass } = table({ games: ['grid'], seats: seats(), isMatched }, 5);
    pass(Room.COUNTDOWN + 5);
    room.report(progress({ score: mine, steps: 1, time: 4 }));
    pass(60);
    return room.progressOf(room.round.players[1]!).score;
  };
  expect(score(0, true)).toBeLessThan(score(0, false));
  expect(score(9000, true)).toBeGreaterThan(score(9000, false));
});

test('nobody shares a colour with anyone else', () => {
  for (let mark = 0; mark < 8; mark++) {
    for (let count = 0; count < 4; count++) {
      const seats = withBots(mark, count, 0.5);
      expect(seats).toHaveLength(count + 1);
      expect(new Set(seats.map((seat) => seat.mark % MARK_COLORS)).size).toBe(count + 1);
    }
  }
});

test('names are kept short and never empty', () => {
  expect(people(['  Ann   Lee ', ' \n ', '👩‍🚀'.repeat(40)]).map((seat) => seat.name.length > 0 && !/^\s|\s\s|\s$/.test(seat.name))).toEqual([true, true, true]);
  expect(people(['x'.repeat(50), 'b'])[0]!.name).toHaveLength(18);
});

// Many matches with careless players: slow, wrong, or not there at all. None may get stuck.
describe.each(GAMES)('%s never gets stuck', (game) => {
  test('whoever is playing, and however badly', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const random = new SeededRandom(seed, game);
      const isPassed = random.chance(0.4);
      const seats = isPassed ? people(['A', 'B', 'C', 'D'].slice(0, 2 + random.int(3))) : withBots(random.int(8), 1 + random.int(3), random.unit(), () => random.unit());
      const { room, until, finished } = table({ style: isPassed ? 'pass' : 'solo', seats, games: [game] }, seed * 1000);
      const care = random.unit();
      until(() => {
        if (room.phase === 'handoff') room.takeScreen();
        if (room.phase !== 'playing' || room.elapsed < 0) return room.phase === 'scores';
        if (isTurnBased(game)) {
          if (room.isMyTurn && random.chance(0.05 * care)) {
            const words = room.fuse ? bank.fuse.get(1 + random.int(3))![0]!.examples : bank.answers(5);
            room.play(words[random.int(words.length)]!);
          }
        } else if (random.chance(0.02 * care)) {
          room.report(progress({ score: random.int(2000), steps: 1, isFinished: random.chance(0.3) }));
        }
        return false;
      }, 4000);
      expect(finished).toHaveLength(1);
      const { standings } = room.round;
      expect(standings.map(({ id }) => id).sort()).toEqual(seats.map(({ id }) => id).sort());
      expect(standings[0]!.place).toBe(1);
      for (const [index, { progress: { score } }] of standings.entries()) if (index > 0) expect(standings[index - 1]!.progress.score).toBeGreaterThanOrEqual(score);
    }
  });
});
