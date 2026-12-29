import { compactName, providerNames, serviceNames } from "./model.js";

// Use the same names for suggestions and matching, including reviewed aliases
// and suppliers. Never infer a relationship from a word in an article.
export function nameIndex(records) {
  const names = new Map();
  for (const r of records) {
    for (const name of [
      r.organisation,
      ...r.related,
      ...providerNames(r),
      ...serviceNames(r),
    ]) {
      const key = compactName(name);
      if (key && !names.has(key)) names.set(key, name);
    }
  }
  return names;
}

export function suggestions(names, query) {
  const key = compactName(query);
  if (key.length < 2) return [];
  const rank = (name) => (name === key ? 0 : name.startsWith(key) ? 1 : 2);
  return [...names.keys()]
    .filter((name) => name.includes(key))
    .sort(
      (a, b) => rank(a) - rank(b) || a.length - b.length || a.localeCompare(b),
    )
    .slice(0, 4)
    .map((name) => names.get(name));
}

export function bindSuggestions(input, names, choose) {
  const list = document.createElement("div");
  list.id = "name-options";
  list.hidden = true;
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Organisations and services");
  input.closest(".search-field").append(list);
  input.placeholder = "Search organisations or incidents";
  input.autocomplete = "off";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-label", "Search organisations, incidents or IDs");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  let active;
  function close() {
    list.hidden = true;
    active = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function show() {
    close();
    const matches = suggestions(names, input.value);
    if (!matches.length) return;
    list.replaceChildren();
    for (const name of [...matches, null]) {
      const option = document.createElement("div");
      option.id = "name-option-" + list.childElementCount;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", "false");
      option.textContent =
        name ?? "Search all reports for “" + input.value.trim() + "”";
      option.onclick = () => {
        close();
        choose(name);
      };
      list.append(option);
    }
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }
  // Keep keyboard focus on the input while choosing a suggestion.
  list.onmousedown = (event) => event.preventDefault();
  input.addEventListener("focusout", close);
  input.addEventListener("input", show);
  input.addEventListener("click", show);
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (list.hidden) show();
      if (list.hidden) return;
      event.preventDefault();
      list.children[active]?.setAttribute("aria-selected", "false");
      active =
        event.key === "ArrowDown"
          ? (active + 1) % list.childElementCount
          : active <= 0
            ? list.childElementCount - 1
            : active - 1;
      const selected = list.children[active];
      selected.setAttribute("aria-selected", "true");
      input.setAttribute("aria-activedescendant", selected.id);
      selected.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Escape" && !list.hidden) {
      event.preventDefault();
      close();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active >= 0) list.children[active].click();
      else {
        close();
        if (matchMedia("(pointer: coarse)").matches) input.blur();
      }
    }
  });
  close();
}
