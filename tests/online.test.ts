// Friends in a room, each on a page of their own, with good connections and bad ones.

import { describe, expect, test } from 'vitest';
import { type Game, GAMES, isTurnBased } from '../src/games/game.ts';
import { SeededRandom } from '../src/games/random.ts';
import { decode, encode } from '../src/online/messages.ts';
import { OnlineRoom } from '../src/online/room.ts';
import type { Choice } from '../src/text.ts';
import { AWFUL, GOOD, type Page, POOR, PretendNetwork, type Quality } from './pretend.ts';

/** Opens a room and lets everyone in, one after the other. */
async function gather(count: number, choice: Choice, seed: number, quality: Quality = GOOD): Promise<PretendNetwork> {
  const network = new PretendNetwork(seed, quality);
  network.isOpened = true;
  await network.add({ opening: choice }, 0.5).enter();
  for (let index = 1; index < count; index++) {
    network.pass(network.random.unit() * 3);
    await network.add({}, 0.3 + 0.15 * index).enter();
  }
  expect(network.until(() => network.pages.every(({ room }) => room.seats.length === count && room.hostID === 'player1'), 20), 'not everyone got in').toBe(true);
  return network;
}

function agree(network: PretendNetwork, what = ''): void {
  // Something may be on its way, or someone may just have vanished.
  network.until(() => network.disagreements.length === 0, 40);
  expect(network.disagreements, what).toEqual([]);
}

const states = (network: PretendNetwork) => network.pages.map(({ id, room, isGone }) => `${id}: ${isGone ? 'gone' : room.ending ?? room.phase} ${room.round.game} ${room.round.index}`);

/** Runs until every page that's left shows the last scores. */
function finish(network: PretendNetwork, what = '', most = 2400): void {
  const isDone = network.until(() => network.open.length > 0 && network.open.every(({ room }) => room.phase === 'scores' && room.isLastRound), most);
  expect(isDone, `${what} never finished: ${states(network)}`).toBe(true);
}

async function started(count: number, choice: Choice, seed: number, quality: Quality = GOOD): Promise<PretendNetwork> {
  const network = await gather(count, choice, seed, quality);
  network.pages[0]!.room.start();
  expect(network.until(() => network.pages.every(({ room }) => room.phase === 'playing'), 20), `never started: ${states(network)}`).toBe(true);
  return network;
}

describe('two friends', () => {
  test.each(GAMES)('%s, start to finish, with the same result on both screens', async (game) => {
    const network = await started(2, game, 100);
    finish(network, game);
    agree(network, game);
    for (const { room, achieved, finished, id } of network.pages) {
      expect(room.round).toMatchObject({ game, index: 0 });
      expect(room.round.standings).toHaveLength(2);
      expect(finished).toBe(1);
      if (isTurnBased(game)) continue;
      const shown = room.round.standings.find((standing) => standing.id === id)!.progress;
      expect(shown).toMatchObject({ score: achieved.get(room.round.id)!.score, steps: achieved.get(room.round.id)!.steps });
    }
    expect(network.largest).toBeLessThan(16_000);
  });

  test('count down together', async () => {
    const network = await started(2, 'grid', 7, POOR);
    network.pass(8);
    const [mine, theirs] = network.pages.map(({ room }) => room.elapsed) as [number, number];
    expect(Math.abs(mine - theirs)).toBeLessThan(0.7);
  });
});

test.each([['good', GOOD], ['poor', POOR], ['awful', AWFUL]] as const)('three and four friends play a brawl on %s connections, then another', async (label, quality) => {
  for (const count of [3, 4]) {
    const network = await started(count, 'brawl', count * 10 + label.length, quality);
    const { games } = network.pages[0]!.room;
    const first = network.pages[0]!.room.round.id;
    finish(network, label);
    agree(network, label);
    for (const { room } of network.pages) {
      expect(room.games).toEqual(games);
      expect(room.seats).toHaveLength(count);
      expect(room.seats.reduce((sum, seat) => sum + seat.points, 0)).toBeGreaterThan(0);
    }
    for (const page of network.pages) page.wantsMore = true;
    expect(network.until(() => network.pages.every(({ room }) => room.phase === 'playing' && room.round.index === 0), 30)).toBe(true);
    agree(network, 'rematch');
    expect(network.pages[0]!.room.round.id).not.toBe(first);
    expect(network.pages[0]!.room.seats.every(({ points }) => points === 0)).toBe(true);
  }
});

test('people who look the same are told apart, the same way on every screen', async () => {
  const network = new PretendNetwork(71);
  network.isOpened = true;
  await network.add({ opening: 'crack', name: 'Sam', mark: 3 }).enter();
  await network.add({ name: 'sam', mark: 3 }).enter();
  await network.add({ name: 'Sam', mark: 3 }).enter();
  network.pass(3);
  agree(network);
  const { seats } = network.pages[2]!.room;
  expect(seats.map(({ name }) => name)).toEqual(['Sam', 'sam 2', 'Sam 3']);
  expect(new Set(seats.map(({ mark }) => mark % 4)).size).toBe(3);
});

describe('coming in', () => {
  test('a wrong code, or no connection', async () => {
    const network = new PretendNetwork(1);
    expect((await network.add().enter()).room.ending).toBe('noSuchRoom');
    network.isOpened = true;
    const offline = network.add();
    offline.isOffline = true;
    expect((await offline.enter()).room.ending).toBe('connectionLost');
  });

  test('whoever opened the room picks the game, and nobody else can', async () => {
    const network = await gather(2, 'crack', 5);
    const [host, guest] = network.pages.map(({ room }) => room) as [OnlineRoom, OnlineRoom];
    expect(host.canStart).toBe(true);
    expect(guest.canStart).toBe(false);
    guest.choose('grid');
    guest.start();
    network.pass(3);
    expect([host.choice, guest.choice, host.phase]).toEqual(['crack', 'crack', 'gathering']);
    host.choose('brawl');
    network.pass(1);
    expect([guest.choice, guest.games]).toEqual(['brawl', host.games]);
    host.choose('ladder');
    network.pass(1);
    expect([guest.choice, guest.round.game]).toEqual(['ladder', 'ladder']);
  });

  test('nobody can start alone', async () => {
    const network = await gather(1, 'blitz', 5);
    expect(network.pages[0]!.room.canStart).toBe(false);
    network.pass(600);
    expect(network.pages[0]!.room).toMatchObject({ phase: 'gathering', ending: null });
  });

  test('five people, four chairs', async () => {
    const network = await gather(4, 'grid', 900);
    const fifth = await network.add().enter();
    network.pass(3);
    expect(fifth.room.ending).toBe('roomFull');
    // Once someone leaves, there's room.
    network.pages[2]!.leave();
    network.pass(2);
    const sixth = await network.add().enter();
    network.pass(3);
    expect(sixth.room.ending).toBeNull();
    expect(sixth.room.seats).toHaveLength(4);
    agree(network);
  });

  test('in the middle of a game, and playing from the next round', async () => {
    const network = await started(2, 'brawl', 901);
    network.pass(6);
    const late = await network.add().enter();
    network.pass(2);
    expect(late.room).toMatchObject({ phase: 'playing', isPlaying: false });
    expect(late.room.seats).toHaveLength(3);
    expect(network.until(() => late.room.round.index === 1 && late.room.isPlaying, 600)).toBe(true);
    finish(network);
    agree(network);
    expect(late.room.round.standings).toHaveLength(3);
  });

  test('another version of the game', async () => {
    const network = await gather(1, 'crack', 902);
    const other = network.add();
    const compose = other.wire.compose;
    other.wire.compose = () => compose().replace(/"content":"[^"]*"/, '"content":"1.other"');
    await other.enter();
    network.pass(3);
    expect(other.room.ending).toBe('differentVersion');
    expect(network.pages[0]!.room.seats).toHaveLength(1);
    // One that talks differently altogether.
    network.entries.set('player1', { ...network.entries.get('player1')!, says: '{"version":2,"from":"player1","news":[]}' });
    network.pages[0]!.isAsleep = true;
    expect((await network.add().enter()).room.ending).toBe('differentVersion');
  });
});

describe('when someone leaves', () => {
  test.each(GAMES)('%s: the other one wins, and can wait for them to come back', async (game) => {
    for (const victim of [0, 1]) {
      for (const how of ['leaves', 'closes', 'crashes']) {
        const network = await started(2, game, 500 + victim);
        network.pass(8);
        const page = network.pages[victim]!, { room } = network.pages[1 - victim]!;
        if (room.phase !== 'playing') continue;
        if (how === 'leaves') page.leave();
        else page.vanish(how === 'closes');
        finish(network, `${game}, player ${victim + 1} ${how}`, 400);
        expect(room.isHost).toBe(true);
        expect(room.round.standings[0]).toMatchObject({ id: room.me, place: 1 });
        expect(room.round.standings[1]).toMatchObject({ left: true, points: 0 });
        // They'd like another game, so they wait where friends come in.
        network.pages[1 - victim]!.wantsMore = true;
        expect(network.until(() => room.phase === 'gathering', 10)).toBe(true);
        expect(room.seats.map(({ id }) => id)).toEqual([room.me]);
        const back = await network.add().enter();
        network.pass(3);
        room.start();
        network.pass(2);
        expect(back.room.phase).toBe('playing');
      }
    }
  });

  test('whoever runs the room vanishes, and the others carry on', async () => {
    for (const [index, game] of (['crack', 'duel', 'grid', 'fuse', 'brawl'] as const).entries()) {
      for (const how of ['leaves', 'closes', 'crashes']) {
        const network = await started(3 + (index % 2), game, 300 + index);
        network.pass(12);
        if (how === 'leaves') network.pages[0]!.leave();
        else network.pages[0]!.vanish(how === 'closes');
        finish(network, `${game}, host ${how}`);
        agree(network, `${game}, host ${how}`);
        for (const { room } of network.open) expect(room.seats.find(({ id }) => id === 'player1')?.presence ?? 'gone').toBe('gone');
      }
    }
  });

  test('saying goodbye is noticed at once', async () => {
    const network = await started(3, 'crack', 77);
    network.pass(5);
    network.pages[1]!.leave();
    network.pass(1);
    for (const { room } of network.open) expect(room.seat('player2').presence).toBe('gone');
  });

  test('before the match, a chair is taken away', async () => {
    const network = await gather(3, 'crack', 78);
    network.pages[2]!.leave();
    network.pass(1);
    expect(network.pages[1]!.room.seats).toHaveLength(2);
    network.pages[0]!.leave();
    network.pass(2);
    expect(network.pages[1]!.room).toMatchObject({ isHost: true, choice: 'crack', phase: 'gathering' });
    expect(network.pages[1]!.room.seats).toHaveLength(1);
  });
});

describe('phones', () => {
  test('going to send the link to someone doesn’t cost anyone the room', async () => {
    const network = await gather(1, 'duel', 3);
    const [host] = network.pages as [Page];
    host.sleep(50);
    network.pass(20);
    const friend = await network.add().enter();
    network.pass(10);
    expect(friend.room).toMatchObject({ hostID: 'player1', choice: 'duel', phase: 'gathering' });
    expect(friend.room.host?.presence).toBe('away');
    network.pass(30);
    agree(network);
    expect(host.room).toMatchObject({ isHost: true, canStart: true });
    expect(friend.room.host?.presence).toBe('here');
  });

  test('if they’re away for longer, the friend takes over, and they come back as a guest', async () => {
    const network = await gather(1, 'duel', 4);
    const [host] = network.pages as [Page];
    host.sleep(200);
    network.pass(20);
    const friend = await network.add().enter();
    expect(network.until(() => friend.room.isHost, 70)).toBe(true);
    expect(friend.room.choice).toBe('duel');
    network.pass(130);
    agree(network);
    expect(host.room.isHost).toBe(false);
    expect(friend.room.canStart).toBe(true);
  });

  test.each([1, 4, 9])('a dropout of %i seconds is forgiven, and nobody loses their score', async (seconds) => {
    for (const victim of [0, 1, 2]) {
      const network = await started(3, 'grid', 600 + seconds);
      network.pass(20);
      network.pages[victim]!.goOffline(seconds);
      finish(network);
      agree(network);
      const { room, achieved, id } = network.pages[victim]!;
      expect(room.round.left.size).toBe(0);
      expect(network.pages.find((page) => page.room.isHost)!.room.round.standings.find((standing) => standing.id === id)!.progress.score).toBe(achieved.get(room.round.id)!.score);
    }
  });

  test('someone who sleeps through a turn catches up', async () => {
    for (const [index, game] of (['duel', 'scramble', 'fuse'] as Game[]).entries()) {
      for (const victim of [0, 1]) {
        const network = await started(2, game, 700 + index);
        network.pass(8);
        network.pages[victim]!.sleep(9);
        network.pass(12);
        expect(network.pages.map(({ room }) => room.ending)).toEqual([null, null]);
        finish(network);
        agree(network);
      }
    }
  });

  test('when everyone is cut off at once, nobody is blamed', async () => {
    for (const [index, game] of (['duel', 'grid', 'fuse', 'crack'] as Game[]).entries()) {
      for (const count of [2, 3]) {
        for (const seconds of [5, 9, 13, 25]) {
          const network = await started(count, game, 720 + index);
          network.pass(7);
          const { round } = network.pages[0]!.room;
          for (const page of network.pages) page.goOffline(seconds + network.random.unit() * 2);
          const seen = new Set<string>();
          for (let time = 0; time < seconds + 12; time += 0.5) {
            network.pass(0.5);
            for (const { room } of network.pages) for (const { presence } of room.seats) seen.add(presence);
          }
          const what = `${count} at ${game}, ${seconds} seconds`;
          expect(network.pages.map(({ room }) => room.ending), what).toEqual(network.pages.map(() => null));
          // Too short to know whose problem it was, or long enough to be sure.
          if (seconds < OnlineRoom.DEAF_AFTER) expect(seen.has('gone'), what).toBe(false);
          else expect([...seen], what).toEqual(['here']);
          expect(network.pages.map(({ room }) => room.round.id), what).toEqual(network.pages.map(() => round.id));
          finish(network);
          agree(network, what);
          expect(network.pages[0]!.room.round.standings.some(({ left }) => left), what).toBe(false);
        }
      }
    }
  });

  test('a word played while cut off still counts', async () => {
    for (const player of [0, 1]) {
      const network = await started(2, 'duel', 760);
      const [host, guest] = network.pages as [Page, Page];
      for (const page of network.pages) page.isPlaying = false;
      const { room } = [host, guest][player]!;
      network.pass(5);
      if (!room.isMyTurn) {
        const other = [host, guest][1 - player]!.room;
        other.play('SLATE');
        network.pass(2);
      }
      const { length } = room.round.moves;
      host.goOffline(12);
      guest.goOffline(13);
      network.pass(2);
      expect(room.isMyTurn).toBe(true);
      room.play('CRONY');
      network.pass(20);
      expect(network.pages.map((page) => page.room.round.moves[length]?.word)).toEqual(['CRONY', 'CRONY']);
    }
  });

  test('no connection for a long time says so', async () => {
    const network = await started(2, 'crack', 750);
    network.pages[1]!.goOffline(300);
    network.pass(60);
    expect(network.pages[1]!.room.ending).toBe('connectionLost');
    expect(network.pages[0]!.room.ending).toBeNull();
  });
});

describe('reloading the page', () => {
  /** The same player, on a fresh page. */
  async function reload(network: PretendNetwork, index: number, seconds = 1): Promise<Page> {
    const old = network.pages[index]!;
    old.vanish();
    network.pass(seconds);
    const page = network.add();
    Object.assign(page, { id: old.id });
    network.pages.splice(index, 1, network.pages.pop()!);
    Object.assign(page.room, { newcomer: { ...page.room['newcomer'], id: old.id }, rank: { ...page.room['rank'], id: old.id } });
    return page.enter();
  }

  test('a guest gets their chair back', async () => {
    const network = await started(3, 'duel', 21);
    network.pass(10);
    const page = await reload(network, 1);
    network.pass(2);
    agree(network);
    expect(page.room).toMatchObject({ isPlaying: true, isHost: false });
    expect(page.room.seat('player2').presence).toBe('here');
    finish(network);
    agree(network);
    expect(page.room.round.left.size).toBe(0);
  });

  test('whoever runs the room still does', async () => {
    for (const game of ['duel', 'grid', 'brawl'] as const) {
      const network = await started(3, game, 22);
      network.pass(10);
      const { round } = network.pages[1]!.room;
      const page = await reload(network, 0);
      network.pass(2);
      agree(network);
      expect(page.room.isHost).toBe(true);
      expect(page.room.round.id).toBe(round.id);
      expect(Math.abs(page.room.elapsed - network.pages[1]!.room.elapsed)).toBeLessThan(0.5);
      finish(network);
      agree(network);
    }
  });

  test('alone, before anyone has come in', async () => {
    const network = await gather(1, 'ladder', 23);
    const page = await reload(network, 0, 120);
    network.pass(2);
    expect(page.room).toMatchObject({ isHost: true, choice: 'ladder', phase: 'gathering' });
    expect(page.room.seats).toHaveLength(1);
    const friend = await network.add().enter();
    network.pass(2);
    expect(friend.room.seats).toHaveLength(2);
    expect(page.room.canStart).toBe(true);
  });
});

test('the link still works after everyone has gone', async () => {
  const network = await started(2, 'fuse', 31);
  network.pass(20);
  network.pages[1]!.leave();
  network.pass(2);
  network.pages[0]!.leave();
  network.pass(3000);
  const late = await network.add().enter();
  network.pass(8);
  expect(late.room).toMatchObject({ isHost: true, choice: 'fuse', phase: 'gathering', ending: null });
  expect(late.room.seats).toHaveLength(1);
  const friend = await network.add().enter();
  network.pass(2);
  late.room.start();
  network.pass(2);
  expect(friend.room.phase).toBe('playing');
});

test('the same player in two tabs: the newest one plays', async () => {
  const network = await gather(2, 'crack', 32);
  network.pages[1]!.room['hear']({ from: 'player2', says: '{}', age: 0, hasClosed: false });
  expect(network.pages[1]!.room.ending).toBe('openElsewhere');
});

test('slow readers don’t hold up a brawl, and the host can pick another game after it', async () => {
  const network = await started(2, 'brawl', 950);
  network.pages[1]!.readsFor = null;
  expect(network.until(() => network.pages[1]!.room.phase === 'scores', 600)).toBe(true);
  expect(network.pages[1]!.room.startsIn).toBeGreaterThan(10);
  expect(network.until(() => network.pages.every(({ room }) => room.round.index === 1 && room.phase === 'playing'), 16)).toBe(true);
  Object.assign(network.pages[1]!, { readsFor: 1, wantsMore: true });
  network.until(() => network.pages[0]!.room.round.index === 2 && network.pages[0]!.room.phase === 'scores', 900);
  network.pass(5);
  const [host, guest] = network.pages.map(({ room }) => room) as [OnlineRoom, OnlineRoom];
  expect(guest.isReady).toBe(true);
  expect(host.waitingFor.map(({ id }) => id)).toEqual(['player1']);
  host.backToLobby();
  host.choose('blitz');
  network.pass(2);
  agree(network);
  expect(guest).toMatchObject({ phase: 'gathering', choice: 'blitz', isReady: false });
});

describe('nonsense', () => {
  const update = { card: { id: 'x', name: 'X', avatar: 1 }, rank: { created: false, roll: 5, id: 'x' }, wants: { games: ['crack'] as Game[], isMix: false }, content: 'c', isReady: false };

  test('is never believed', async () => {
    expect(decode(encode('x', { update }), 'x')).toMatchObject({ update });
    const read = (change: object) => decode(encode('x', { update: { ...update, ...change } as typeof update }), 'x');
    const good = { score: 10, steps: 1, isSolved: false, isFinished: false, time: 3, marks: '012' };
    expect(read({ progress: good })).toMatchObject({ update: { progress: good } });
    for (const change of [
      { card: { id: 'y', name: 'Y', avatar: 1 } }, { card: { id: 'x', name: 'X', avatar: 99 } }, { rank: { created: true, roll: -1, id: 'x' } },
      { wants: { games: [], isMix: false } }, { wants: { games: ['chess'], isMix: false } }, { isReady: 'yes' }, { move: { roundID: 'a', index: -1, word: 'A' } },
      { progress: { ...good, score: 9_999_999 } }, { progress: { ...good, marks: 'ABC' } }, { progress: { ...good, time: null } }, { progress: [] },
    ]) expect(read(change), JSON.stringify(change)).toBe('nonsense');
    for (const text of ['', '{}', 'null', '[]', '7', '{"version":1,"from":"x","body":{}}', '{"version":1,"from":"x","body":{"update":{}}}', '{"version":1,"from":"x","body":{"snapshot":{"_0":{}}}}']) {
      expect(decode(text, 'x'), text).toBe('nonsense');
    }
    expect(decode(encode('x', { update }), 'z')).toBe('nonsense');
  });

  test('a picture has to add up', async () => {
    const network = await started(2, 'duel', 40);
    network.pass(20);
    const picture = network.entries.get('player1')!.says;
    expect(decode(picture, 'player1')).toHaveProperty('snapshot.round.moves');
    const change = (go: (snapshot: any) => void) => {
      const message = JSON.parse(picture);
      go(message.body.snapshot._0);
      return decode(JSON.stringify(message), 'player1');
    };
    expect(change(() => {})).toHaveProperty('snapshot');
    const wrong: ((snapshot: any) => void)[] = [
      (s) => s.seats.pop(), (s) => s.seats.push(s.seats[0]), (s) => (s.round.players = []), (s) => s.round.players.push('ghost'), (s) => (s.round.moves[0].player = 'ghost'),
      (s) => delete s.round, (s) => (s.phase = 'scores'), (s) => (s.phase = 'handoff'), (s) => (s.host.id = 'player2'), (s) => (s.round.left = ['ghost']),
      (s) => (s.round.progress.ghost = Object.values(s.round.progress)[0]), (s) => (s.round.seed = 1.5), (s) => (s.setup.games = Array(9).fill('crack')), (s) => (s.round.elapsed = 'now'),
    ];
    for (const go of wrong) expect(change(go), String(go)).toBe('nonsense');
    // Extra things are left behind, and long names are cut.
    expect(change((s) => Object.assign(s, { extra: 1, seats: s.seats.map((seat: any) => ({ ...seat, card: { ...seat.card, name: ' A  very long name indeed ' } })) })))
      .toMatchObject({ snapshot: { seats: [{ card: { name: 'A very long name i' } }, {}] } });
  });
});

// Many matches where things go wrong at random. Everyone has to reach an end of some kind.
test('random trouble never leaves anyone stuck', async () => {
  for (let seed = 1; seed <= 40; seed++) {
    const random = new SeededRandom(seed, 'trouble');
    const count = 2 + random.int(3);
    const network = await started(count, random.pick(['brawl', ...GAMES] as const)!, 5000 + seed, random.pick([GOOD, POOR, AWFUL])!);
    for (let trouble = random.int(4); trouble > 0; trouble--) {
      network.pass(1 + random.unit() * 40);
      const page = network.pages[random.int(count)]!;
      if (page.isGone) continue;
      const kind = random.int(6);
      if (kind === 0) page.vanish(random.chance(0.5));
      else if (kind === 1) page.leave();
      else if (kind === 2) page.sleep(1 + random.unit() * 25);
      else if (kind === 3) page.goOffline(1 + random.unit() * 25);
      else if (kind === 4) network.pages.forEach((each) => each.isGone || each.goOffline(1 + random.unit() * 25));
      else page.readsFor = random.chance(0.5) ? null : 0.1;
    }
    // Now they're left alone.
    for (const page of network.pages) page.readsFor ??= 1;
    const isSettled = network.until(() => network.open.length === 0
      || network.open.every(({ room }) => room.phase === 'scores' && room.isLastRound)
      // Back in the lobby, alone or together, where someone can start again.
      || (network.open.every(({ room }) => room.phase === 'gathering') && network.disagreements.length === 0), 2400);
    expect(isSettled, `match ${seed} got stuck: ${states(network)}`).toBe(true);
    if (network.open.length > 1) agree(network, `match ${seed}`);
  }
});
