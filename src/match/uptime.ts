// A browser's steady clock stands still while an iPhone or a Mac sleeps. Players online would drift
// apart that way, so the time of day says how long the sleep was.

let asleep = 0;
let last = Date.now() - performance.now();

/** Seconds from a steady clock that goes on while the device sleeps. */
export function uptime(): number {
  const difference = Date.now() - performance.now();
  // Anything smaller is only the time of day being put right.
  if (difference - last > 1500) asleep += difference - last;
  last = difference;
  return (performance.now() + asleep) / 1000;
}
