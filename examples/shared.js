// SPDX-FileCopyrightText: 2026 Maik-0000FF
// SPDX-License-Identifier: MIT

// Parts that more than one of the examples needs

// What a user can do about the most common errors
const HELP = {
  NotAllowedError: 'Access to the camera was denied. Allow it in the browser and try again.',
  NotFoundError: 'No camera was found.',
  NotReadableError: 'Another program is using the camera.',
  NotSupportedError: 'The browser gives no access to the camera. The page needs https or localhost.',
  RangeError: 'The diagonal and the radius do not fit together. Check both values.',
};
export const helpFor = e => HELP[e.name] || `The camera could not be started (${e.name}).`;
export const GONE = 'The camera is gone. Plug it in and start again.';
const NO_IMAGE = 'The camera delivers no image. Check its cover or privacy switch and close other programs that use it.';

// Starts the pointer. As long as no image comes, the element note says so
export async function start(pointer, note) {
  // While start() waits, 'none' means that no image has come yet. Later it also means that the marks are not detected
  const off = pointer.on('state', state => state === 'none' && (note.textContent = NO_IMAGE));
  try {
    await pointer.start();
    // Otherwise the page has already said why it ended
    if (pointer.state !== 'off') note.textContent = '';
  } finally {
    off();
  }
}

// Shows the field for the radius only for a curved screen. Returns a function that gives the radius for the library: 0 for flat, null when it should be estimated
export function curveChoice(form) {
  const radius = document.getElementById('radius'),
    show = () => (radius.hidden = form.curve.disabled = form.shape.value !== 'curved');
  form.shape.addEventListener('change', show);
  show();
  return () => ({ flat: 0, curved: Number(form.curve.value), unknown: null })[form.shape.value];
}
