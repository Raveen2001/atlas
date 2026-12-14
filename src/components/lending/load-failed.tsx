import { Button } from "@/components/ui/button"

/**
 * Shown in place of a Lending screen when its data could not be loaded.
 * Showing the screen without the data would read as "no lendings" or
 * "nothing paid", and neither is known.
 */
export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="max-w-2xl py-12 text-center" role="alert">
      <p className="text-sm font-medium">Could not load your lendings.</p>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">
        Nothing is lost. Check your connection and try again.
      </p>
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}
