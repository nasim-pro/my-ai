/**
 * One shared abort controller for whichever run is streaming (chat or deep
 * research). Only one generation runs at a time, so a single stop button
 * cancels both.
 */
let controller: AbortController | null = null;

export function beginRun(): AbortController {
  controller?.abort();
  controller = new AbortController();
  return controller;
}

export function abortRun() {
  controller?.abort();
}

export function endRun(c: AbortController) {
  if (controller === c) controller = null;
}
