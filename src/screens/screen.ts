/** One page of the site. */
export interface Screen {
  readonly el: HTMLElement;
  /** The part at the top, whose colour the browser takes on. */
  readonly top: Element;
  /** A key pressed anywhere on the page. Returns false to leave it to the browser. */
  key?(key: string): boolean;
  /** Called once it can be seen. */
  shown?(): void;
  close?(): void;
}
