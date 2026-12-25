// Small helpers for building the page. Text is always added as text, never as HTML.

type Listener = (event: any) => void;
export type Attributes = Record<string, string | number | boolean | null | undefined | Listener>;
type Child = Node | string | null | undefined | false;

function fill<E extends Element>(element: E, attributes: Attributes, children: Child[]): E {
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === 'function') element.addEventListener(name.slice(2), value);
    else if (value === true) element.setAttribute(name, '');
    else if (value !== false && value !== null && value !== undefined) element.setAttribute(name, String(value));
  }
  element.append(...children.filter((child): child is Node | string => child !== null && child !== undefined && child !== false));
  return element;
}

/** Makes an element. Names that start with "on" are listeners. */
export const h = <K extends keyof HTMLElementTagNameMap>(name: K, attributes: Attributes = {}, ...children: Child[]): HTMLElementTagNameMap[K] =>
  fill(document.createElement(name), attributes, children);

/** Makes a part of a drawing. */
export const svg = <K extends keyof SVGElementTagNameMap>(name: K, attributes: Attributes = {}, ...children: Child[]): SVGElementTagNameMap[K] =>
  fill(document.createElementNS('http://www.w3.org/2000/svg', name), attributes, children);

let lastTouch = -Infinity;
for (const name of ['pointerdown', 'pointerup', 'pointercancel'] as const) {
  addEventListener(name, (event) => (lastTouch = event.timeStamp), { capture: true, passive: true });
}

/**
 * Acts the moment something is touched, and not when it's let go. Clicks from a screen reader or a
 * key don't start with a touch, so those count as well.
 */
export const onPress = (action: () => void): Attributes => ({
  onpointerdown: (event: PointerEvent) => {
    event.preventDefault();
    if (event.button <= 0) action();
  },
  onclick: (event: MouseEvent) => {
    if (!isEndOfTouch(event)) action();
  },
});

/** True for the click that comes after a touch or a press of the mouse. */
export const isEndOfTouch = (event: MouseEvent): boolean => event.timeStamp - lastTouch < 400;

/** Changes the text, if it's any different. */
export function setText(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** Sets values for the style sheet to use. */
export function setVars(element: HTMLElement | SVGElement, values: Record<string, string | number>): void {
  for (const [name, value] of Object.entries(values)) element.style.setProperty(name, String(value));
}
