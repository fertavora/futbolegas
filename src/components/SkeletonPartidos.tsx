import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function SkeletonPartidos() {
  return (
    <>
      <div className="flex flex-col items-center gap-2">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-8 w-40 rounded-full" />
      </div>
      <div className="space-y-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Card key={i}>
            <CardContent className="p-4">
              <Skeleton className="mx-auto mb-2 h-3 w-32" />
              <div className="flex items-center justify-center gap-3">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="size-5 rounded-full" />
                <Skeleton className="h-6 w-10" />
                <Skeleton className="size-5 rounded-full" />
                <Skeleton className="h-4 w-16" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
