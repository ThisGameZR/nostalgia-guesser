import Image from "next/image";
import { itemImageUrl } from "@/lib/game/images";

type Props = {
  name: string;
  blurb?: string | null;
  imagePath: string;
  attribution?: string | null;
  sourceUrl?: string | null;
  priority?: boolean;
  /** Name and blurb stay hidden until the guess is locked in. */
  revealed?: boolean;
};

export function RoundStage({
  name,
  blurb,
  imagePath,
  attribution,
  sourceUrl,
  priority = false,
  revealed = false,
}: Props) {
  return (
    <figure className="animate-pop-in">
      <div
        className={`scanlines relative aspect-[4/3] w-full overflow-hidden rounded-2xl border bg-raised transition-all duration-500 ${
          revealed
            ? "border-brand/50 shadow-[0_0_0_1px_var(--color-brand),0_20px_60px_-24px_var(--color-brand)]"
            : "border-line"
        }`}
      >
        <Image
          key={imagePath}
          src={itemImageUrl(imagePath)}
          alt={revealed ? name : "Mystery nostalgia item"}
          fill
          priority={priority}
          sizes="(max-width: 768px) 100vw, 640px"
          className="object-contain p-4 transition-transform duration-700 ease-out"
        />
        <div className="scanlines-overlay pointer-events-none absolute inset-0" />
        {!revealed && (
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/40 via-transparent to-transparent"
            aria-hidden
          />
        )}
        {revealed && (
          <div
            className="animate-flare pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,color-mix(in_oklab,var(--color-brand)_35%,transparent),transparent_70%)]"
            aria-hidden
          />
        )}
      </div>

      <figcaption className="mt-4 text-center">
        {revealed ? (
          <>
            <h2 className="animate-rise-in text-2xl font-semibold">{name}</h2>
            {blurb && <p className="animate-rise-in mt-1 text-sm text-muted" style={{ animationDelay: "80ms" }}>{blurb}</p>}
          </>
        ) : (
          <p className="text-sm text-muted">
            <span className="mr-1 inline-block animate-glow-pulse text-brand">&#9679;</span>
            What year did this land?
          </p>
        )}
        {attribution && (
          <p className="mt-2 text-[11px] text-muted/70">
            Image:{" "}
            {sourceUrl ? (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2 hover:text-muted"
              >
                {attribution}
              </a>
            ) : (
              attribution
            )}
          </p>
        )}
      </figcaption>
    </figure>
  );
}
