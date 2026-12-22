export interface BatchJobFailure {
  label: string;
  error: string;
}

const toErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export async function processEach<T>(
  items: readonly T[],
  describeItem: (item: T) => string,
  processItem: (item: T) => Promise<void>
): Promise<BatchJobFailure[]> {
  const failures: BatchJobFailure[] = [];

  for (const item of items) {
    const label = describeItem(item);
    console.log("-----------------------");
    console.log(`Triggering update of ${label}`);

    try {
      await processItem(item);
      console.log(`Finished update of ${label}`);
    } catch (error) {
      const message = toErrorMessage(error);
      console.error(`Failed update of ${label}: ${message}`);
      failures.push({ label, error: message });
    }
  }

  return failures;
}

export function reportFailures(
  failures: readonly BatchJobFailure[],
  total: number
): boolean {
  if (failures.length === 0) {
    console.log(`All ${total} item(s) processed successfully`);
    return false;
  }

  console.error(`\n${failures.length} of ${total} item(s) failed:`);
  for (const { label, error } of failures) {
    console.error(`  - ${label}: ${error}`);
  }
  console.error("\nThe job is marked as FAILED due to the above errors.");
  return true;
}
