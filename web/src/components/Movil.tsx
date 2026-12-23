export function Movil({
  src,
  alt,
  testId,
  className = '',
}: {
  src: string;
  alt: string;
  testId: string;
  className?: string;
}) {
  return (
    <figure
      data-testid={testId}
      className={`mx-auto w-full max-w-[260px] overflow-hidden rounded-[1.85rem] border-[6px] border-[#0A2E1C] bg-white shadow-xl ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="block h-auto w-full" />
    </figure>
  );
}
