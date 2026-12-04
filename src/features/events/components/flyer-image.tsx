import Image from "next/image";

/**
 * A flyer from a 5-minute signed URL (FR-13, ADR-006). `unoptimized`: the browser loads
 * the signed URL directly — the image optimizer would fetch and cache it server-side,
 * outliving the URL's 5 minutes. Shown only as an image, never as a link (D-025).
 * Alt text = event title + "flyer" (ui-design §7).
 */
export function FlyerImage({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return (
    <Image src={src} alt={alt} width={480} height={360} unoptimized
      className={`h-auto max-h-48 w-auto max-w-full rounded-lg border object-contain ${className}`} />
  );
}
