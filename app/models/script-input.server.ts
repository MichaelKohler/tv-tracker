const WHOLE_NUMBER_PATTERN = /^\d+$/;

export function parseWholeNumber(
  name: string,
  rawValue: string,
  minimum: number
): number {
  const trimmedValue = rawValue.trim();
  const value = Number(trimmedValue);

  if (!WHOLE_NUMBER_PATTERN.test(trimmedValue) || value < minimum) {
    throw new Error(
      `${name} "${rawValue}" must be a whole number of at least ${minimum}`
    );
  }

  return value;
}
