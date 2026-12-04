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

/**
 * The item is a mounted print: cream border, caption strip underneath. Revealing
 * the answer "develops" the photo (it washes in from a dark, soft state) and the
 * caption gets written in; the unrevealed caption is deliberately blank paper.
 */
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
    <figure className="animate-pop-in mx-auto w-full max-w-xl">
      <div className="print -rotate-[0.6deg] pb-4 transition-transform duration-500">
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#1a1510] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.5),inset_0_0_40px_rgb(0_0_0/0.45)]">
          <Image
            key={imagePath}
            src={itemImageUrl(imagePath)}
            alt={revealed ? name : "Mystery nostalgia item"}
            fill
            priority={priority}
            sizes="(max-width: 768px) 100vw, 576px"
            className={`object-contain p-3 ${revealed ? "animate-develop" : ""}`}
          />
        </div>

        <figcaption className="min-h-[4.25rem] pt-3 text-center">
          {revealed ? (
            <>
              <h2 className="animate-rise-in font-display text-2xl font-semibold leading-tight">
                {name}
              </h2>
              {blurb && (
                <p
                  className="animate-rise-in mt-0.5 font-display text-sm italic text-paper-ink/75"
                  style={{ animationDelay: "80ms" }}
                >
                  {blurb}
                </p>
              )}
            </>
          ) : (
            <p className="pt-1.5 font-display text-lg italic text-paper-ink/70">
              What year was this?
            </p>
          )}
        </figcaption>
      </div>

      {attribution && (
        <p className="mt-3 text-center text-[11px] text-muted">
          Photo:{" "}
          {sourceUrl ? (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-text"
            >
              {attribution}
            </a>
          ) : (
            attribution
          )}
        </p>
      )}
    </figure>
  );
}
