// Refuses a save that would wipe training data, for example because a new page has a bug.
// Normal use must always pass: daily tasks, progress and the streak do reset.
const NUMBERS = ["totalPower", "totalHeart", "streak"];
const TOTALS = ["totalPower", "totalHeart"];
const MAX_DROP = 300; // undoing every task of a day takes off less than this from each total
const SIZE_CHECK_FROM = 3000; // characters, without the journals
const MIN_SIZE_SHARE = 0.3;

const kind = (v) => (Array.isArray(v) ? "array" : v !== null && typeof v === "object" ? "object" : "value");
const filled = (v) => (typeof v === "string" ? v.trim() !== "" : v !== null && v !== undefined);

// Returns what is wrong, or null if the save is fine. `before` is null for the first save.
export function findDataLoss(before, after) {
  if (kind(after) !== "object") return "not_an_object";
  if (before === null) return null;

  for (const [key, value] of Object.entries(before)) {
    if (!Object.hasOwn(after, key)) return `missing_field:${key}`;
    if (kind(value) !== "value" && kind(after[key]) !== kind(value)) return `changed_type:${key}`;
  }
  // A broken calculation gives NaN, which arrives here as null.
  for (const key of NUMBERS) {
    if (typeof before[key] === "number" && typeof after[key] !== "number") return `not_a_number:${key}`;
  }
  for (const key of TOTALS) {
    if (typeof before[key] === "number" && before[key] - after[key] > MAX_DROP) return `points_lost:${key}`;
  }
  // He may clear one journal entry at a time, but days never disappear.
  if (kind(before.journals) === "object") {
    let cleared = 0;
    for (const [day, text] of Object.entries(before.journals)) {
      if (!filled(text)) continue;
      if (!Object.hasOwn(after.journals, day)) return `journal_lost:${day}`;
      if (!filled(after.journals[day])) cleared++;
    }
    if (cleared > 1) return "journals_cleared";
  }
  const size = (data) => JSON.stringify({ ...data, journals: undefined }).length;
  if (size(before) > SIZE_CHECK_FROM && size(after) < size(before) * MIN_SIZE_SHARE) return "much_smaller";
  return null;
}
