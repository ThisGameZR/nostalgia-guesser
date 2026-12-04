"use client";

import { useCallback, useRef, useState } from "react";
import { MAX_YEAR, MIN_YEAR } from "@/lib/game/constants";
import { rangeWidth, scoreForWidth } from "@/lib/game/scoring";

type Props = {
  startYear: number;
  endYear: number;
  onChange: (startYear: number, endYear: number) => void;
  maxWidth?: number;
  disabled?: boolean;
  /** Revealed after a guess so the answer can be marked on the track. */
  targetYear?: number | null;
};

type Thumb = "start" | "end";

const DECADES = [1970, 1980, 1990, 2000, 2010, 2020];

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function percentFor(year: number) {
  return ((year - MIN_YEAR) / (MAX_YEAR - MIN_YEAR)) * 100;
}

export function ConfidenceSlider({
  startYear,
  endYear,
  onChange,
  maxWidth,
  disabled = false,
  targetYear = null,
}: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<Thumb | null>(null);

  const width = rangeWidth(startYear, endYear);
  const potential = scoreForWidth(width);
  const limit = maxWidth ?? MAX_YEAR - MIN_YEAR + 1;

  const yearFromPointer = useCallback((clientX: number) => {
    const track = trackRef.current;
    if (!track) return MIN_YEAR;
    const rect = track.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    return Math.round(MIN_YEAR + ratio * (MAX_YEAR - MIN_YEAR));
  }, []);

  const moveThumb = useCallback(
    (thumb: Thumb, year: number) => {
      const value = clamp(year, MIN_YEAR, MAX_YEAR);

      if (thumb === "start") {
        const nextStart = Math.min(value, endYear);
        // Dragging one edge past the width limit drags the other along rather
        // than refusing to move, which feels far better than a hard stop.
        const nextEnd = Math.min(endYear, nextStart + limit - 1);
        onChange(nextStart, nextEnd);
      } else {
        const nextEnd = Math.max(value, startYear);
        const nextStart = Math.max(startYear, nextEnd - limit + 1);
        onChange(nextStart, nextEnd);
      }
    },
    [endYear, startYear, limit, onChange],
  );

  function handlePointerDown(thumb: Thumb) {
    return (event: React.PointerEvent<HTMLButtonElement>) => {
      if (disabled) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(thumb);
    };
  }

  function handlePointerMove(thumb: Thumb) {
    return (event: React.PointerEvent<HTMLButtonElement>) => {
      if (disabled || dragging !== thumb) return;
      moveThumb(thumb, yearFromPointer(event.clientX));
    };
  }

  function handlePointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(null);
  }

  function handleKeyDown(thumb: Thumb) {
    return (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (disabled) return;
      const current = thumb === "start" ? startYear : endYear;
      const step = event.shiftKey ? 5 : 1;

      const moves: Record<string, number | undefined> = {
        ArrowLeft: current - step,
        ArrowDown: current - step,
        ArrowRight: current + step,
        ArrowUp: current + step,
        Home: MIN_YEAR,
        End: MAX_YEAR,
        PageDown: current - 10,
        PageUp: current + 10,
      };

      const next = moves[event.key];
      if (next === undefined) return;
      event.preventDefault();
      moveThumb(thumb, next);
    };
  }

  function handleTrackPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    const year = yearFromPointer(event.clientX);
    const nearest =
      Math.abs(year - startYear) <= Math.abs(year - endYear) ? "start" : "end";
    moveThumb(nearest, year);
  }

  const startPercent = percentFor(startYear);
  const endPercent = percentFor(endYear);

  return (
    <div className="select-none">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <div className="font-display text-4xl font-semibold tabular-nums">
            {startYear}
            <span className="mx-2 text-muted">&ndash;</span>
            {endYear}
          </div>
          <p className="text-xs text-muted">
            {width === 1 ? "Single year: all or nothing" : `${width} year window`}
          </p>
        </div>
        <div className="text-right">
          <div
            key={potential}
            className="tabular animate-pop-in text-2xl font-semibold text-amber"
          >
            {potential.toLocaleString()}
          </div>
          <p className="text-xs text-muted">points if correct</p>
        </div>
      </div>

      <div
        ref={trackRef}
        onPointerDown={handleTrackPointerDown}
        className={`relative mx-4 h-20 touch-none ${disabled ? "opacity-70" : "cursor-pointer"}`}
      >
        {/* The year ruler: a tick per year, longer at decades. */}
        <div className="absolute inset-x-0 top-9 h-4" aria-hidden>
          {Array.from({ length: MAX_YEAR - MIN_YEAR + 1 }, (_, i) => MIN_YEAR + i).map((year) => {
            const inWindow = year >= startYear && year <= endYear;
            const decade = year % 10 === 0;
            return (
              <span
                key={year}
                className={`absolute top-0 w-px -translate-x-1/2 ${decade ? "h-4" : year % 5 === 0 ? "h-3" : "h-2"} ${
                  inWindow ? "bg-amber" : "bg-muted/50"
                }`}
                style={{ left: `${percentFor(year)}%` }}
              />
            );
          })}
        </div>

        {/* The chosen window, like a highlighted strip of film. */}
        <div
          className="absolute top-6 h-8 rounded-sm border border-amber/70 bg-amber/20 transition-[left,right] duration-75"
          style={{ left: `${startPercent}%`, right: `${100 - endPercent}%` }}
          aria-hidden
        />

        {targetYear !== null && (
          <div
            className="animate-scale-in absolute top-3 h-14 w-0.5 -translate-x-1/2 bg-brand"
            style={{ left: `${percentFor(targetYear)}%` }}
            aria-hidden
          />
        )}

        {(["start", "end"] as const).map((thumb) => {
          const value = thumb === "start" ? startYear : endYear;
          return (
            <button
              key={thumb}
              type="button"
              role="slider"
              aria-label={thumb === "start" ? "Earliest year" : "Latest year"}
              aria-orientation="horizontal"
              aria-valuemin={thumb === "start" ? MIN_YEAR : startYear}
              aria-valuemax={thumb === "start" ? endYear : MAX_YEAR}
              aria-valuenow={value}
              aria-valuetext={`${thumb === "start" ? "Earliest" : "Latest"} year ${value}`}
              aria-disabled={disabled}
              disabled={disabled}
              onPointerDown={handlePointerDown(thumb)}
              onPointerMove={handlePointerMove(thumb)}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onKeyDown={handleKeyDown(thumb)}
              className={`absolute top-4 flex h-12 w-6 -translate-x-1/2 touch-none items-center justify-center rounded-[3px] border border-ink/60 bg-paper text-paper-ink shadow-[0_3px_8px_rgb(0_0_0/0.55)] transition-transform duration-150 ${
                dragging === thumb ? "scale-110" : "hover:scale-105"
              }`}
              style={{ left: `${percentFor(value)}%` }}
            >
              <span className="flex gap-0.5" aria-hidden>
                <span className="h-5 w-px bg-paper-ink/60" />
                <span className="h-5 w-px bg-paper-ink/60" />
                <span className="h-5 w-px bg-paper-ink/60" />
              </span>
            </button>
          );
        })}
      </div>

      <div className="relative mx-4 mt-1 h-5 text-xs text-muted">
        {DECADES.map((decade) => (
          <span
            key={decade}
            className="tabular absolute -translate-x-1/2"
            style={{ left: `${percentFor(decade)}%` }}
          >
            {decade}
          </span>
        ))}
      </div>

      <p className="mt-3 text-center text-xs text-muted">
        Drag the tabs, or focus one and use the arrow keys. Shift or Page Up/Down moves faster.
      </p>

      {maxWidth !== undefined && (
        <p className="mt-2 text-center text-xs text-amber">
          Maximum window this round: {maxWidth} {maxWidth === 1 ? "year" : "years"}
        </p>
      )}
    </div>
  );
}
