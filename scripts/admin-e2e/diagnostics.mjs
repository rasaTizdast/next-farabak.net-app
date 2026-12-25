const FAILURE_LINE =
  /AssertionError|CypressError|TypeError:|ReferenceError:|SyntaxError:|Error:|Timed out retrying|expected .+ to (?:eq|equal|be|include|exist|have)/i;
const MAX_CONTEXT_LINES = 28;
const MAX_TAIL_LINES = 100;
const MAX_DIAGNOSTIC_CHARACTERS = 32_000;

export function extractCypressFailureDiagnostic(diagnostic) {
  const lines = String(diagnostic).split(/\r?\n/);
  const ranges = [];

  for (let index = 0; index < lines.length; index += 1) {
    if (!FAILURE_LINE.test(lines[index])) continue;

    const range = {
      start: Math.max(0, index - 3),
      end: Math.min(lines.length, index + MAX_CONTEXT_LINES),
    };
    const previous = ranges.at(-1);
    if (previous && range.start <= previous.end + 2) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      ranges.push(range);
    }
  }

  const failureDetails = ranges.map(({ start, end }, index) => {
    return `--- Cypress failure detail ${index + 1} ---\n${lines.slice(start, end).join("\n")}`;
  });
  const tail = lines.slice(-MAX_TAIL_LINES).join("\n");
  const sections = failureDetails.length
    ? [...failureDetails, `--- Cypress output tail ---\n${tail}`]
    : [tail];
  const result = sections.join("\n\n");

  if (result.length <= MAX_DIAGNOSTIC_CHARACTERS) return result;

  const reservedTail = Math.floor(MAX_DIAGNOSTIC_CHARACTERS / 4);
  const reservedFailures = MAX_DIAGNOSTIC_CHARACTERS - reservedTail;
  return `${result.slice(0, reservedFailures)}\n...[diagnostic truncated]...\n${result.slice(-reservedTail)}`;
}
