// DALIL learns from what you tell it (founder, 30 Nov 2026: "I want the app to keep updating the routes according to
// feedback, so when I say I'm here but the app is showing more steps it fixes itself").
//
// Two things can make the count run short or long, and they need different cures:
//  - your step length: the same error, in proportion, on every route, in every building;
//  - one place: its pin sits deeper in the room (or further along) than where you actually stop, the same few metres
//    every time, whatever the route.
// One "I'm here" cannot tell them apart, so each answer moves both a little: part of the error goes to your step length
// (more when you walked further), what is left over goes to that place. After a few walks, an error that follows you
// everywhere has gone into your step length, and one that only shows at one place has gone into that place.
// A DALIL sign scanned on the way is a clean measurement (a known spot, no place involved): it only teaches the step
// length, and the trip you are on uses it at once.

export const STRIDE_MIN = 0.45, STRIDE_MAX = 0.95, CUT_MAX = 15;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** You said you were at the place. L = the route's length to the place's pin (m); counted = how far the app had
 *  counted you along it (m, at your step length stride0); cut0 = what was learned before for this place (m short of
 *  the pin where you stop). Returns the new step length and cut, or null if the walk was too short to learn from. */
export function learnArrival({ L, counted, stride0, cut0 = 0, strideN = 0 }) {
  if (!(L >= 10) || !(counted >= 3) || !(stride0 > 0)) return null;
  const real = Math.max(1, L - cut0);                       // how far you really walked, with what this place taught before
  const sObs = clamp(stride0 * real / counted, STRIDE_MIN, STRIDE_MAX);
  // A 30 m walk moves the step length 60 % of the way at first; less as walks add up (strideN = walks it learned from),
  // never under 15 %, so a new pair of shoes still shows. What is left goes to the place.
  const a = Math.min(0.6, counted / 50) * Math.max(0.25, 1 / (1 + 0.5 * strideN));
  const stride = stride0 + a * (sObs - stride0);
  const cObs = L - counted * stride / stride0;              // where you stopped, counted with the new step length
  const cut = clamp(cut0 + 0.7 * (cObs - cut0), 0, CUT_MAX);
  return { stride: round3(stride), cut: round1(cut), sObs: round3(sObs), cObs: round1(cObs) };
}

/** A piece of the walk between two known spots (the start or a sign, and a sign): real metres vs counted metres. */
export function learnSegment({ real, counted, stride0 }) {
  if (!(real >= 8) || !(counted >= 3) || !(stride0 > 0)) return null;
  const sObs = clamp(stride0 * real / counted, STRIDE_MIN, STRIDE_MAX), a = Math.min(0.7, real / 30);
  return round3(stride0 + a * (sObs - stride0));
}

/** Learned places: { "<building>|<floor>|<place>": { cut, n, t } }. */
export const placeKey = (map, id) => `${map.building.id}|${map.floor.id}|${id}`;
export function cutFor(learn, map, id) { const p = learn?.places?.[placeKey(map, id)]; return p ? p.cut : 0; }
export function rememberCut(learn, map, id, cut) {
  learn.places ||= {};
  const k = placeKey(map, id), old = learn.places[k];
  if (cut < 0.5 && !old) return learn;                      // nothing worth keeping
  learn.places[k] = { cut, n: (old?.n || 0) + 1, t: Date.now() };
  return learn;
}
export function logEvent(learn, e) { learn.log = [{ ...e, t: Date.now() }, ...(learn.log || [])].slice(0, 20); return learn; }

/** "Walk 18 m (about 26 steps)" with your own step length (the router writes the counts; this is its own wording). */
export const stepsFor = (metres, stride) => Math.max(1, Math.round(metres / stride));

const round3 = v => Math.round(v * 1000) / 1000, round1 = v => Math.round(v * 10) / 10;
