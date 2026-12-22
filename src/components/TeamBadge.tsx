import CamisetaEquipo from '@/components/CamisetaEquipo';
import { cn } from '@/lib/utils';

export default function TeamBadge({
  nombre,
  color,
  camiseta,
  size = 22,
  className,
}: {
  nombre: string;
  color?: string | null;
  camiseta?: string | null;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn('flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <CamisetaEquipo nombre={nombre} color={color} camiseta={camiseta} size={size} />
    </span>
  );
}
