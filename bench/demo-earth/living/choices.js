const $ = (id) => document.getElementById(id);
const titles = {fleet: 'Aircraft', landing: 'Landings', crash: 'Crashes'};
const roofs = ['01', 'clear', '02', '03', 'ordinary', 'live'];

export function choices({names, available, vertical, current, mapped, nearby, start, input, signal}) {
  const box = $('sorties'),
    fleet = $('fleet'),
    pace = $('pace');
  const controls = [...$('launches').children];
  const cap = $('capFlight');
  const sync = () => {
    cap.textContent = pace.checked ? '30 FPS · On' : '30 FPS · Off';
    cap.setAttribute('aria-pressed', String(pace.checked));
  };
  pace.addEventListener('change', sync, {signal});
  cap.onclick = () => pace.click();
  sync();
  let selected, mode;
  function paint() {
    const hover = vertical(selected);
    $('chooseWorld').hidden = mode !== 'fleet' || document.body.classList.contains('piloting') ||
      !Array.from($('air20').options).some(o => o.value === selected);
    $('chooseWorld').textContent = 'Fly World · ' + names[selected];
    $('flyLocal').hidden = !nearby();
    $('sortieTitle').textContent = titles[mode];
    $('liveNote').textContent = '';
    for (const node of fleet.children) node.setAttribute('aria-pressed', String(node.dataset.craft === selected));
    for (const node of box.querySelectorAll('[data-choose]'))
      node.setAttribute('aria-pressed', String(node.dataset.choose === mode));
    for (const b of controls) {
      const key = b.dataset.start;
      b.hidden =
        b.dataset.mode !== mode ||
        (roofs.includes(key) && !hover) ||
        (key === 'live' && !mapped()) ||
        (['runway', 'final'].includes(key) && hover) ||
        (key === 'rain' && selected !== 'cessna');
      if (key === 'bay') b.textContent = 'Fly ' + names[selected];
      if (key === 'wingStrike')
        b.textContent = hover ? (selected === 'ufo' ? 'Rim strike' : 'Rotor strike') : 'Wing strike';
    }
    $('sortieHelp').textContent =
      mode === 'fleet'
        ? $('chooseWorld').hidden
          ? 'Fly over Collioure or choose Landings or Crashes to practise a specific approach.'
          : 'Choose Fly World for a mapped departure or fly over Collioure for local practice.'
        : mode === 'crash'
          ? 'Start seconds before impact. Steer to recover, or watch the wreck settle and tap Retry.'
          : hover
            ? 'Choose a roof, then tap Land or lower lift gently below 50%. Choose Cessna or F-14 for the runway.'
            : 'Runway 36 starts on final approach. Move the stick to take control. Choose a helicopter, drone or UFO for roofs.';
  }
  for (const [id, title] of Object.entries(names)) {
    if (!available.includes(id)) continue;
    const b = document.createElement('button');
    b.dataset.craft = id;
    b.textContent = title;
    b.onclick = () => {
      selected = id;
      paint();
    };
    fleet.append(b);
  }
  function open(tab) {
    if (!box.open) {
      selected = current() || (tab === 'landing' && available.includes('helicopter') ? 'helicopter' : 'cessna');
      if ($('france').open) $('close18').click();
      $('hangar').hidden = true;
      input.reset();
      box.showModal();
    }
    mode = tab;
    paint();
    box.scrollTop = 0;
  }
  for (const b of document.querySelectorAll('[data-choose]')) b.onclick = () => open(b.dataset.choose);
  for (const b of controls)
    b.onclick = () => {
      if (start(b.dataset.start, selected) !== false) box.close();
    };
  $('chooseWorld').onclick = () => {
    $('air20').value = selected;
    $('air20').dispatchEvent(new Event('change'));
    box.close();
    $('franceStart').click();
  };
  $('flyLocal').onclick = () => {
    if (start('here', selected) !== false) box.close();
  };
  $('dismissFlight').onclick = () => box.close();
  box.addEventListener(
    'click',
    (e) => {
      if (e.target !== box) return;
      const r = box.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) box.close();
    },
    {signal},
  );
  return {
    open,
    move(active) {
      $(active ? 'quickBay' : 'quickHome').append($('quickFlight'));
    },
  };
}
