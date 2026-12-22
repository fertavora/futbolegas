import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function SkeletonUltimoPartido() {
  return (
    <Card>
      <CardHeader className="pb-1">
        <Skeleton className="mx-auto h-5 w-32" />
      </CardHeader>
      <CardContent>
        <Skeleton className="mx-auto mb-2 h-3 w-40" />
        <Skeleton className="h-12 w-full rounded-lg" />
      </CardContent>
    </Card>
  );
}
