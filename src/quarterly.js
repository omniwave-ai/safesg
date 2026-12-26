const form = document.querySelector("#signup");
const statusBox = document.querySelector("#signup-status");
const button = form.querySelector("button");
const input = form.elements.email;
const privacy = document.querySelector("#privacy");

function revealPolicy() {
  if (location.hash === "#privacy") privacy.open = true;
}
revealPolicy();
window.addEventListener("hashchange", revealPolicy);
form.querySelector('a[href="#privacy"]').addEventListener("click", () => {
  privacy.open = true;
});

input.addEventListener("input", () => {
  input.setCustomValidity("");
  statusBox.textContent = "";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (button.hasAttribute("aria-disabled")) return;
  const body = new URLSearchParams(new FormData(form));
  button.setAttribute("aria-disabled", "true");
  button.textContent = "Saving…";
  input.readOnly = true;
  statusBox.textContent = "";
  try {
    const res = await fetch(form.action, {
      method: "POST",
      headers: { Accept: "application/json" },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    const result = await res.json();
    if (res.status === 422) {
      input.setCustomValidity(
        "Enter a complete email address, including the domain.",
      );
      input.readOnly = false;
      input.reportValidity();
      return;
    }
    if (!res.ok || result.status !== "received")
      throw new Error("Could not save");
    if (!body.get("website")) form.dispatchEvent(new Event("quarterly-received"));
    form.reset();
    statusBox.removeAttribute("data-error");
    statusBox.textContent =
      "Request received. We’ll ask you to confirm your address before sending an issue.";
  } catch {
    statusBox.setAttribute("data-error", "");
    statusBox.textContent =
      "We couldn’t confirm your request. Please try again in a few minutes.";
  } finally {
    button.removeAttribute("aria-disabled");
    button.textContent = "Subscribe free";
    input.readOnly = false;
    if (statusBox.textContent) statusBox.focus();
  }
});

const share = document.querySelector("#share");
const link = document.querySelector('link[rel="canonical"]').href + "#signup";
share.hidden = false;
share.addEventListener("click", async () => {
  const feedback = document.querySelector("#share-status");
  try {
    await navigator.clipboard.writeText(link);
    feedback.textContent = "Signup link copied.";
  } catch {
    feedback.textContent = link;
  }
});
