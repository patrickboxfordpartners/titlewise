/**
 * Wrap untrusted text in a named XML-style tag for a model prompt. Any opening or
 * closing copy of the same tag inside the content is removed so the data cannot
 * end the block early and smuggle text into the instruction section.
 */
export function wrapUntrusted(tag: string, content: string): string {
  if (!/^[a-z][a-z0-9_]*$/.test(tag)) throw new Error(`Invalid tag name: ${tag}`)
  const spoof = new RegExp(`<\\s*/?\\s*${tag}\\b[^>]*>`, "gi")
  return `<${tag}>\n${content.replace(spoof, "")}\n</${tag}>`
}

/** Collapse a user-supplied field to one line so it cannot fake extra prompt sections. */
export function oneLine(value: string | null | undefined, fallback = ""): string {
  const collapsed = (value ?? "").replace(/\s+/g, " ").trim()
  return collapsed || fallback
}
