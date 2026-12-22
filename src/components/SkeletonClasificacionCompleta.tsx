import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function SkeletonClasificacionCompleta() {
  return (
    <>
      <div className="flex flex-col items-center gap-2">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-8 w-40 rounded-full" />
      </div>
      <Card>
        <CardContent className="space-y-3 p-4">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="size-6 shrink-0 rounded-full" />
              <Skeleton className="size-7 shrink-0 rounded-full" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-6" />
              <Skeleton className="h-4 w-4" />
              <Skeleton className="h-4 w-4" />
              <Skeleton className="h-4 w-4" />
              <Skeleton className="h-4 w-4" />
              <Skeleton className="h-4 w-4" />
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
