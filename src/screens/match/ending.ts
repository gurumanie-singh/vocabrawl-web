import type { Ending, OnlineRoom } from '../../online/room.ts';
import { record } from '../../store/record.ts';
import { deserted, ENDING } from '../../text.ts';
import { h } from '../../ui/dom.ts';
import { message } from '../../ui/message.ts';

export interface EndingActions {
  /** Back to where this player came from. */
  leave: () => void;
  home: () => void;
  /** Into the same room again. */
  again: () => void;
  /** To type in a code. */
  retype: () => void;
}

/** Why this player isn't in the room, and what to do about it. */
export function endingMessage(ending: Exclude<Ending, 'everyoneLeft'>, { leave, home, again, retype }: EndingActions): HTMLElement {
  const [name, action] = ({
    roomFull: ['Try again', again], connectionLost: ['Try again', again], openElsewhere: ['Play here', again],
    differentVersion: ['Reload', () => location.reload()], noSuchRoom: ['Type a code', retype], expired: ['Pick a game', home],
  } satisfies Record<typeof ending, [string, () => void]>)[ending];
  return message({
    mark: record().mark, ...ENDING[ending], onClose: leave,
    actions: [
      h('button', { type: 'button', class: 'button main', onclick: action }, name),
      ending !== 'expired' && h('button', { type: 'button', class: 'quiet-button', onclick: leave }, 'Done'),
    ],
  });
}

/** For the last one in the room. */
export const desertedMessage = ({ others, myMark, phase }: OnlineRoom, home: () => void): HTMLElement =>
  message({
    mark: myMark, gone: others.map(({ mark }) => mark), ...deserted(others.map(({ name }) => name), phase !== 'gathering'), onClose: home,
    actions: [h('button', { type: 'button', class: 'button main', onclick: home }, 'Back to home')],
  });
