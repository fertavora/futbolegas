import { Skeleton } from "@/components/ui/skeleton";

export default function SkeletonProximoPartido() {
  return (
    <div
      className="flex items-center gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 dark:border-primary/30 dark:bg-primary/10"
      aria-hidden="true"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <Skeleton className="h-4 w-[40%] bg-muted-foreground/20" />
        <Skeleton className="h-6 w-[75%] bg-muted-foreground/20" />
        <Skeleton className="h-6 w-[35%] rounded-full bg-muted-foreground/20" />
      </div>
      <span className="size-5 shrink-0" />
    </div>
  );
}
