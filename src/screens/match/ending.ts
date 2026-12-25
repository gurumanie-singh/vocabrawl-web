import type { Ending } from '../../online/room.ts';
import { record } from '../../store/record.ts';
import { ENDING } from '../../text.ts';
import { h } from '../../ui/dom.ts';
import { message } from '../../ui/message.ts';

export interface EndingActions {
  /** Back to where this player came from. */
  leave: () => void;
  /** Into the same room again. */
  again: () => void;
  /** To type in a code. */
  retype: () => void;
}

/** Why this player isn't in the room, and what to do about it. */
export function endingMessage(ending: Ending, { leave, again, retype }: EndingActions): HTMLElement {
  const [name, action] = ({
    roomFull: ['Try again', again], connectionLost: ['Try again', again], openElsewhere: ['Play here', again],
    differentVersion: ['Reload', () => location.reload()], noSuchRoom: ['Type a code', retype],
  } satisfies Record<Ending, [string, () => void]>)[ending];
  return message({
    mark: record().mark, ...ENDING[ending], onClose: leave,
    actions: [
      h('button', { type: 'button', class: 'button main', onclick: action }, name),
      h('button', { type: 'button', class: 'quiet-button', onclick: leave }, 'Done'),
    ],
  });
}
