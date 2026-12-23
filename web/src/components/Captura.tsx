export function Captura({
  src,
  alt,
  testId,
}: {
  src: string;
  alt: string;
  testId: string;
}) {
  return (
    <figure
      data-testid={testId}
      className="mx-auto w-full max-w-[280px] overflow-hidden rounded-[1.75rem] border border-border bg-card shadow-lg"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="block h-auto w-full" />
    </figure>
  );
}
