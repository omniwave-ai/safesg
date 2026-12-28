// A historical image is evidence for a specific incident. Never infer reuse.
export function markFor(library, name, id) {
  if (!Object.hasOwn(library, name)) return;
  const mark = library[name];
  if (!id || !mark.incident || mark.incident === id) return mark;
  return mark.variants?.find((variant) => variant.incident === id);
}
