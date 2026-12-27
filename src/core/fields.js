// Settings tables: {name: {label, min, max, step}}. Panels are built from the same table the values are checked with.
export function checkFields(fields, values, owner) {
  for (const [name, value] of Object.entries(values)) {
    const field = fields[name];
    if (!field) throw Error(`Unknown ${owner} setting: ${name}`);
    if (!Number.isFinite(value) || value < field.min || value > field.max) throw new RangeError(`Invalid ${owner} ${name}: ${field.min} to ${field.max}`);
  }
}
