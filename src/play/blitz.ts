import { BlitzGame, type Question } from '../games/blitz.ts';
import type { Progress } from '../games/game.ts';
import type { Room, Round } from '../match/room.ts';
import { RacePlay } from './race.ts';

/** Answering questions in Blitz. */
export class BlitzPlay extends RacePlay {
  readonly game: BlitzGame;
  /** The question on screen after it has been answered, while it's being marked. */
  answered: { question: Question; chosen: number } | null = null;

  constructor(room: Room, round: Round) {
    super(room, round);
    this.game = BlitzGame.deal(round.seed, room.bank);
  }

  get question(): Question | undefined {
    return this.answered?.question ?? this.game.current;
  }

  choose(option: number): void {
    const question = this.game.current, word = question?.options[option];
    if (!this.canPlay || this.answered || !question || word === undefined || !this.allows(word)) return;
    this.answered = { question, chosen: option };
    const points = this.game.answer(option);
    if (points !== null) this.scored(points);
    this.later(points === null ? BlitzGame.WRONG_PAUSE : 0.3, () => {
      this.answered = null;
      if (this.game.isOver && !this.isFinished) this.finish();
    });
  }

  protected result(time: number): Progress {
    return this.game.progress(time);
  }
}
