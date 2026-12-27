// Keep drafts editable. Never include visitor input or browsing history.
export function contactDraft(subject, ...paragraphs) {
  const body = ["Hi SafeSG team,", ...paragraphs, "Thanks,\r\n[Your name]"]
    .filter(Boolean)
    .join("\r\n\r\n");
  return (
    "mailto:hello@01-digital.com?subject=" +
    encodeURIComponent("SafeSG " + subject) +
    "&body=" +
    encodeURIComponent(body)
  );
}
