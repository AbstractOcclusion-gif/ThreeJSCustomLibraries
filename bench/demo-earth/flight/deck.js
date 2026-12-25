// The sheet owns open/closed state and route shortcuts. Route callbacks
// remain on their original buttons, including synthetic Lab launches.
const $ = id => document.getElementById(id);
export function bindDeck(state, press, on, refreshTravel) {
  let panel = '';
  const panes = [
    ['departures', 'flyPane', 'FLIGHT DECK'],
    ['views', 'viewPane', 'EXPLORE EARTH'],
    ['labBtn', 'labPane', 'EXPERIMENTS'],
    ['weatherBtn', 'weatherPane', 'WEATHER · UTC'],
    ['clock', 'timePane', 'UTC CLOCK'],
    ['travel', 'travelPane', 'FAST TRAVEL'],
    ['settings', 'setupPane', 'SETTINGS'],
  ];
  function show(id = '') {
    if (id && state.year) $('yearExit').click();
    panel = id === panel ? '' : id;
    $('panel').hidden = !panel;
    $('panel').scrollTop = 0;
    $('flights').setAttribute('aria-expanded', String(Boolean(panel)));
    if (panel === 'travelPane') refreshTravel();
    for (const [button, pane, name] of panes) {
      $(button).classList.toggle('active', panel === pane);
      $(button).setAttribute('aria-pressed', String(panel === pane));
      $(pane).hidden = panel !== pane;
      if (panel === pane) $('name').textContent = name;
    }
  }
  for (const [id, pane] of panes) press(id, () => show(pane));
  press('flights', () => show('flyPane'));
  for (const button of document.querySelectorAll('[data-route]'))
    button.onclick = () => $(button.dataset.route).click();
  // Close the sheet before the local HUD takes over Android touch input.
  for (const id of ['coastStart', 'harbourStart', 'weatherLabOpen'])
    on($(id), 'click', () => show());
  press('close', () => show());
  press('clean', () => {
    show();
    document.body.classList.add('clean');
  });
  return {show, get open() { return Boolean(panel); }};
}
