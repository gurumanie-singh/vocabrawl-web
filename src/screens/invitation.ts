import { cleanName } from '../match/players.ts';
import { type Invitation, isBackIn, join, look } from '../online/enter.ts';
import type { OnlineRoom } from '../online/room.ts';
import { NoSuchRoom } from '../online/wire.ts';
import { record, update } from '../store/record.ts';
import { type Choice, detail, listed } from '../text.ts';
import { banner } from '../ui/banner.ts';
import { nameField, startRow } from '../ui/controls.ts';
import { h, setText } from '../ui/dom.ts';
import { message } from '../ui/message.ts';
import { arrive } from '../ui/motion.ts';
import { avatar } from '../ui/players.ts';
import { endingMessage } from './match/ending.ts';
import type { Screen } from './screen.ts';

export interface InvitationActions {
  close: () => void;
  /** To type in another code. */
  retype: () => void;
  enter: (room: OnlineRoom) => void;
  /** Something else is showing. */
  onView: () => void;
  teach: (choice: Choice) => void;
}

/** What a friend's link opens: whose room it is, what they're playing, and the way in. */
export class InvitationScreen implements Screen {
  readonly el = h('main', { class: 'invitation' });
  top: Element = this.el;
  private isClosed = false;
  private name = record().name;
  private go: HTMLButtonElement | null = null;

  constructor(private readonly code: string, private readonly actions: InvitationActions) {
    // This page was in the room before it was reloaded, so there's nothing to ask.
    if (isBackIn(code)) this.wait('Going back in', () => this.join());
    else this.wait('Looking for the room', async () => this.invite(await look(code)));
  }

  private wait(title: string, action: () => Promise<void>): void {
    this.draw(message({ mark: record().mark, title, text: 'This takes a few seconds.', isBusy: true, onClose: this.actions.close }));
    action().catch((problem: unknown) => {
      if (this.isClosed) return;
      const again = () => this.wait(title, action);
      this.draw(endingMessage(problem instanceof NoSuchRoom ? 'noSuchRoom' : 'connectionLost', { leave: this.actions.close, retype: this.actions.retype, again }));
    });
  }

  private invite({ choice, host, present, isPlaying }: Invitation): void {
    if (this.isClosed) return;
    const top = banner(choice, detail(choice), this.actions.close);
    const who = present.length === 0 ? `${host} isn’t here right now. Go in, and they’ll find you there.`
      : isPlaying ? `${listed(present)} ${present.length === 1 ? 'is' : 'are'} in the middle of a game. You’ll join in at the next round.`
      : `${listed(present)} ${present.length === 1 ? 'is' : 'are'} waiting for you.`;
    const problem = h('p', { class: 'problem', role: 'status' });
    this.go = h('button', { type: 'button', class: 'button main', onclick: async () => {
      this.go!.disabled = true;
      setText(problem, '');
      update({ name: cleanName(this.name, '') });
      try {
        await this.join();
      } catch {
        setText(problem, 'That didn’t work. Check your connection and try again.');
        this.go!.disabled = false;
      }
    } }, 'Join');
    this.draw(h('div', { class: 'setup' }, top,
      h('div', { class: 'options' },
        h('header', {}, h('h2', { class: 'display' }, `${host}’s room`), h('p', {}, who)),
        h('div', { class: 'names' }, h('label', {}, avatar(record().mark), nameField({ value: this.name, label: 'Your name', onInput: (name) => (this.name = name) }))),
        h('div', { class: 'go' }, problem, startRow(this.go, () => this.actions.teach(choice))))), top);
  }

  private async join(): Promise<void> {
    const room = await join(this.code);
    if (this.isClosed) room.leave();
    else this.actions.enter(room);
  }

  private draw(content: HTMLElement, top: Element = this.el): void {
    const isFirst = this.el.childElementCount === 0;
    this.el.replaceChildren(content);
    this.top = top;
    if (isFirst) return;
    arrive(content);
    this.actions.onView();
  }

  key(key: string): boolean {
    if (key === 'Enter' && this.go?.isConnected && !this.go.disabled) this.go.click();
    else if (key === 'Escape') this.actions.close();
    else return false;
    return true;
  }

  close(): void {
    this.isClosed = true;
  }
}
