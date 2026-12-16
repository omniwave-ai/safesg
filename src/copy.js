export async function copy(value, result, success) {
  try {
    await navigator.clipboard.writeText(value);
    result.textContent = success;
  } catch {
    const field = document.createElement("input");
    field.readOnly = true;
    field.value = value;
    field.setAttribute("aria-label", "Copy text");
    result.replaceChildren(field);
    field.select();
  }
}
