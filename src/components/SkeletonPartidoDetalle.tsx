import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function SkeletonPartidoDetalle() {
  return (
    <Card>
      <CardHeader className="items-center pb-2">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-5 w-40" />
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="rounded-lg bg-muted/60 px-3 py-2.5">
          <Skeleton className="mx-auto mb-2 h-3 w-32" />
          <div className="flex items-center justify-center gap-3">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="size-5 rounded-full" />
            <Skeleton className="h-6 w-12" />
            <Skeleton className="size-5 rounded-full" />
            <Skeleton className="h-4 w-16" />
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Skeleton className="size-4 rounded-full" />
          <Skeleton className="h-3 w-16" />
        </div>

        {/* Field placeholder */}
        <div className="relative aspect-[7/11] w-full space-y-8 rounded-lg bg-emerald-800/40 p-2">
          <div className="flex justify-center"><Skeleton className="size-9 rounded-full" /></div>
          <div className="flex justify-center gap-4">
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="size-9 rounded-full" />
          </div>
          <div className="flex justify-center gap-4">
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="size-9 rounded-full" />
          </div>
          <div className="flex justify-center gap-4">
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="size-9 rounded-full" />
          </div>
          <div className="flex justify-center gap-4">
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="size-9 rounded-full" />
          </div>
          <div className="flex justify-center"><Skeleton className="size-9 rounded-full" /></div>
        </div>

        <div className="flex items-center justify-end gap-1.5">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="size-4 rounded-full" />
        </div>
      </CardContent>
    </Card>
  );
}
