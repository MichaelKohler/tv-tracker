export default function InlineSpinner() {
  return (
    <output
      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-t-current border-gray-300/50"
      aria-label="Loading"
      data-testid="spinner"
    />
  );
}
