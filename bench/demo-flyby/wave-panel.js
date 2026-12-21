import {waveHeightControls} from '../ocean/sea-state.js';
// Adapter from the bench folder controls to native touch elements.
export function bindWavePanel(parent, sea) {
  const sync = [];
  waveHeightControls(
    {
      add(object, key, min, max, step) {
        const id = 'wave-' + key,
          input = document.createElement('input'),
          label = document.createElement('label');
        const output = document.createElement('output');
        const checkbox = typeof object[key] === 'boolean';
        input.id = id;
        label.htmlFor = id;
        const row = document.createElement('div');
        row.className = 'row';
        if (checkbox) {
          input.type = 'checkbox';
          parent.append(label);
        } else {
          Object.assign(input, {type: 'range', min, max, step, className: 'slider'});
          row.append(label, output);
          parent.append(row, input);
        }
        function read() {
          if (checkbox) input.checked = object[key];
          else {
            input.value = object[key];
            // Storm swells can exceed the bench's manual slider range.
            output.textContent = object[key].toFixed(2) + (object[key] > max ? ' ↑' : '');
          }
        }
        sync.push(read);
        return {
          name(title) {
            label.textContent = title;
            if (checkbox) label.append(input);
            return this;
          },
          onChange(change) {
            input.oninput = () => {
              object[key] = checkbox ? input.checked : +input.value;
              change(key);
              read();
            };
          },
        };
      },
    },
    sea.waves,
    (key) => {
      if (key !== 'aperiodic') sea.setMode('manual');
    },
  );
  return () => {
    for (const update of sync) update();
  };
}
