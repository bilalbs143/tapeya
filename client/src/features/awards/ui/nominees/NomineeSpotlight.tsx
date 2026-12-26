import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import type { Swiper as SwiperInstance } from 'swiper';
import { Mousewheel } from 'swiper/modules';
import { Swiper, SwiperSlide } from 'swiper/react';

import { spotlightCardWidth } from '@/features/awards/lib/awardDisplay';
import type { AwardNominee } from '@/features/awards/model/schemas';

import { cn } from '@/shared/lib/cn';
import { Avatar } from '@/shared/ui/Avatar';
import { IconButton } from '@/shared/ui/IconButton';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, PinIcon, ShareIcon, TrophyIcon } from '@/shared/ui/icons';

import { NomineePortrait, type PortraitMark } from './NomineePortrait';

import 'swiper/css';

type Props = {
  label: string;
  nominees: AwardNominee[];
  activeId: number;
  onActiveChange: (nomineeId: number) => void;
  markOf: (nominee: AwardNominee) => PortraitMark;
  onShare: (nominee: AwardNominee) => void;
};

const SLIDE_MS = 300;

/** Scripted scrolling ignores the reduced-motion setting unless it is checked. */
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * One player at a time under the category's light, the neighbours peeking in: swipe or drag the cards, tap a
 * face in the line-up strip below, or use the arrow at either end of it. Swiper owns the position; every one
 * of those moves it, and it reports the centred nominee, which the page's Vote button acts on.
 */
export function NomineeSpotlight({ label, nominees, activeId, onActiveChange, markOf, onShare }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const cardWidth = useCardWidth(box);
  const swiper = useRef<SwiperInstance | null>(null);
  const index = Math.max(
    0,
    nominees.findIndex((n) => n.id === activeId)
  );
  const goTo = (i: number) => swiper.current?.slideTo(i, prefersReducedMotion() ? 0 : SLIDE_MS);

  // Swiper counts slides, so keep the same player centred when the cards resize, or when a nominee
  // opts out while the page is open and the rest move up. Every other move starts in Swiper.
  const lineUp = nominees.map((n) => n.id).join();
  useLayoutEffect(() => {
    swiper.current?.update();
    swiper.current?.slideTo(index, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- not on `index`: it would cut Swiper's own slide short
  }, [lineUp, cardWidth]);

  return (
    // The card takes the height it is given (3:4, never wider than the screen allows), so the
    // spotlight fills a tall phone instead of leaving a gap under the stage. `min-h-80` keeps the
    // card ~200px wide on short phones, which scroll a little rather than shrink it further.
    <div className="relative flex min-h-80 flex-1 flex-col gap-3">
      <span aria-hidden className="bg-award-glow pointer-events-none absolute inset-x-0 inset-y-4" />
      {/* The cards are sized from this box, so it must not size itself from them: hence `absolute`. */}
      <div ref={box} className="relative min-h-0 flex-1">
        <Swiper
          role="region"
          aria-roledescription="carousel"
          aria-label={label}
          modules={[Mousewheel]}
          mousewheel={{ forceToAxis: true }}
          slidesPerView="auto"
          centeredSlides
          spaceBetween={12}
          initialSlide={index}
          // A shaky tap must not change who the Vote button is for; a short, slow drag should still turn a card.
          threshold={15}
          longSwipesRatio={0.1}
          grabCursor={nominees.length > 1}
          onSwiper={(instance) => (swiper.current = instance)}
          onSlideChange={({ activeIndex }) => {
            const nominee = nominees[activeIndex];
            if (nominee) onActiveChange(nominee.id);
          }}
          className="absolute! inset-0 select-none [&>.swiper-wrapper]:items-center"
        >
          {nominees.map((nominee, i) => {
            const active = nominee.id === activeId;
            const mark = markOf(nominee);
            return (
              <SwiperSlide
                key={nominee.id}
                style={{ width: cardWidth }}
                role="group"
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${nominees.length}: ${nominee.displayName}`}
                aria-current={active ? 'true' : undefined}
                // `!`: Swiper's own stylesheet is unlayered and stretches slides to the full height.
                className="h-auto!"
              >
                <div
                  className={cn(
                    'transition-[transform,opacity] duration-240 ease-standard motion-reduce:transition-none',
                    active ? 'scale-100 opacity-100' : 'scale-92 opacity-55'
                  )}
                >
                  <NomineePortrait
                    nominee={nominee}
                    mark={mark}
                    priority={Math.abs(i - index) <= 1}
                    className={cn(active && !mark && 'ring-2 ring-white/35')}
                    caption={
                      <>
                        <span className="text-title font-bold tracking-tight">{nominee.displayName}</span>
                        <PlayerFacts nominee={nominee} />
                      </>
                    }
                  >
                    {mark ? (
                      <span
                        className={cn(
                          'absolute top-3 left-3 inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-3xs font-bold',
                          mark === 'winner' ? 'bg-award-gold text-media-ink' : 'bg-brand text-white'
                        )}
                      >
                        {mark === 'winner' ? <TrophyIcon size="4xs" /> : <CheckIcon size="4xs" />}
                        {mark === 'winner' ? 'Winner' : 'Your Vote'}
                      </span>
                    ) : (
                      <span
                        aria-hidden
                        className="type-stat bg-media-ink/60 absolute top-3 left-3 inline-flex h-7 items-center rounded-full px-2.5 text-3xs text-white"
                      >
                        {i + 1}/{nominees.length}
                      </span>
                    )}
                    {active ? (
                      <IconButton
                        label={`Share ${nominee.displayName}`}
                        variant="media"
                        size="sm"
                        className="absolute top-2.5 right-2.5 rounded-full"
                        onClick={() => onShare(nominee)}
                      >
                        <ShareIcon size="xs" />
                      </IconButton>
                    ) : null}
                  </NomineePortrait>
                </div>
              </SwiperSlide>
            );
          })}
        </Swiper>
      </div>

      <p aria-live="polite" className="sr-only">
        {index + 1} of {nominees.length}: {nominees[index]?.displayName}
      </p>
      {nominees.length > 1 ? (
        <div className="flex items-center justify-center gap-1 px-6">
          <LineupArrow side="previous" disabled={index === 0} onStep={() => goTo(index - 1)} />
          <LineupStrip nominees={nominees} activeId={activeId} onPick={goTo} markOf={markOf} />
          <LineupArrow side="next" disabled={index === nominees.length - 1} onStep={() => goTo(index + 1)} />
        </div>
      ) : null}
    </div>
  );
}

/** Steps one player along. At either end it dims but stays focusable, so keyboard users don't lose their place. */
function LineupArrow({ side, disabled, onStep }: { side: 'previous' | 'next'; disabled: boolean; onStep: () => void }) {
  const Chevron = side === 'previous' ? ChevronLeftIcon : ChevronRightIcon;
  return (
    <IconButton
      label={side === 'previous' ? 'Previous Nominee' : 'Next Nominee'}
      variant="subtle"
      size="sm"
      round
      aria-disabled={disabled}
      onClick={disabled ? undefined : onStep}
      // The `before` box keeps the smaller circle a full 44px to tap.
      className="relative before:absolute before:-inset-1 aria-disabled:hover:text-body aria-disabled:cursor-default aria-disabled:opacity-35"
    >
      <Chevron size="sm" />
    </IconButton>
  );
}

/** Role and city from the player's public profile. */
function PlayerFacts({ nominee }: { nominee: AwardNominee }) {
  if (!nominee.playingRole && !nominee.city) return null;
  return (
    <span className="type-meta flex flex-wrap items-center gap-x-3 gap-y-0.5 text-white/85">
      {nominee.playingRole ? <span>{nominee.playingRole}</span> : null}
      {nominee.city ? (
        <span className="inline-flex min-w-0 items-center gap-1">
          <PinIcon size="3xs" className="shrink-0" />
          <span className="truncate">{nominee.city}</span>
        </span>
      ) : null}
    </span>
  );
}

/** Everyone on the ballot at a glance; a tap brings that player to the spotlight. */
function LineupStrip({
  nominees,
  activeId,
  onPick,
  markOf,
}: {
  nominees: AwardNominee[];
  activeId: number;
  onPick: (index: number) => void;
  markOf: (nominee: AwardNominee) => PortraitMark;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);

  // Follow the spotlight when the line-up is longer than the screen.
  useLayoutEffect(() => {
    const el = strip.current;
    const face = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    // jsdom has no scrollTo.
    if (el && face && typeof el.scrollTo === 'function') {
      const smooth = mounted.current && !prefersReducedMotion();
      // Offsets are relative to the strip: it is `relative`, so it is the faces' offsetParent.
      const left = face.offsetLeft - (el.clientWidth - face.clientWidth) / 2;
      el.scrollTo({ left, behavior: smooth ? 'smooth' : 'instant' });
    }
    mounted.current = true;
  }, [activeId]);

  return (
    <div
      ref={strip}
      role="group"
      aria-label="Line-Up"
      // Only as wide as the faces, so the arrows sit next to them; a long line-up scrolls and fades at the edges.
      className="no-scrollbar relative min-w-0 overflow-x-auto mask-[linear-gradient(to_right,transparent,black_0.75rem,black_calc(100%-0.75rem),transparent)] py-1"
    >
      <div className="flex w-max gap-1.5 px-3">
        {nominees.map((nominee, i) => {
          const active = nominee.id === activeId;
          return (
            <button
              key={nominee.id}
              type="button"
              aria-pressed={active}
              aria-label={nominee.displayName}
              onClick={() => onPick(i)}
              className={cn(
                'focus-visible:outline-brand relative h-11 w-11 shrink-0 rounded-full border-2 p-0.5 transition-[transform,opacity] duration-180 ease-standard focus-visible:outline-2',
                active ? 'border-award-accent scale-105' : 'border-transparent opacity-60 hover:opacity-100'
              )}
            >
              <Avatar
                src={nominee.avatarUrl ?? undefined}
                name={nominee.displayName}
                className="h-full w-full"
                aria-hidden
              />
              {markOf(nominee) === 'yours' ? (
                <span className="bg-brand absolute -right-0.5 -bottom-0.5 grid h-4.5 w-4.5 place-items-center rounded-full text-white">
                  <CheckIcon size="4xs" />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Before the first measure (and in tests, which have no layout). */
const CARD_WIDTH_DEFAULT = 240;
/** `spotlightCardWidth` for the box the cards sit in, kept current through resizes and rotation. */
function useCardWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(CARD_WIDTH_DEFAULT);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const fit = spotlightCardWidth(el.clientWidth, el.clientHeight);
      if (fit != null) setWidth(fit);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
