import type { ReactNode, SVGProps } from 'react';

/*
  Hand-drawn pencil icons. Lines bow slightly and corners don't quite meet, like a sketch
  in a yardage book. They use currentColor, so they take the text colour around them.
*/

type IconProps = SVGProps<SVGSVGElement> & { title?: string };

function Svg({ title, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false"
      {...rest}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

/** A closed yardage book with its elastic band. */
export const IconBook = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.5 3.2c4.4-.3 8.9-.2 13.3.2.3 5.8.2 11.6-.2 17.4-4.4.3-8.8.3-13.2 0-.3-5.9-.2-11.7.1-17.6z" />
    <path d="M8.4 3.4c.2 5.7.1 11.5-.1 17.3" />
    <path d="M15.7 3.5c.1 5.8.1 11.6-.1 17.3" strokeWidth={2.4} />
  </Svg>
);

export const IconScorecard = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 6.2c5.6-.4 11.3-.4 17-.1.2 3.9.2 7.8-.1 11.7-5.6.3-11.2.3-16.8 0-.3-3.9-.3-7.8-.1-11.6z" />
    <path d="M3.7 10.1c5.5.2 11 .1 16.6-.1M3.7 13.9c5.5-.1 11-.1 16.6.1" />
    <path d="M8.2 6.3c.1 3.8.1 7.6 0 11.4M12.6 6.2c-.1 3.9 0 7.7.1 11.5M16.6 6.2c.1 3.8 0 7.7-.1 11.5" />
  </Svg>
);

export const IconFlag = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 20.5c-.2-5.6-.1-11.2.2-16.8" />
    <path d="M8.2 3.8c2.7 1.4 5.3-.5 9.3.9-1.1 1.5-1.2 3-.1 4.6-3.6-1.2-6.3.7-9.1-.5" />
    <path d="M4.4 20.6c2.4-.5 4.8-.5 7.2 0" />
    <path d="M14.6 19.2a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 1 0-2.8 0" />
  </Svg>
);

/** An iron, with a dotted swing arc. */
export const IconClub = (p: IconProps) => (
  <Svg {...p}>
    <path d="M17.8 3.2c-3 5.4-5.9 10.8-8.8 16.2" />
    <path d="M9 19.4c-1.6.4-3.4.5-5.1.3-.6-.8-.3-1.8.5-2.2 1.6-.4 3.1-.9 4.6-1.6" />
    <path d="M16.6 5.4l1.6.9" strokeWidth={2.6} />
    <path d="M4.6 10.4c2-4.3 6.3-6.9 11-6.6" strokeDasharray="1.2 2.4" />
  </Svg>
);

export const IconLadder = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7.3 3c-.4 6-.5 12-.2 18M16.5 3c.3 6 .3 12 .1 18" />
    <path d="M7.2 7c3.1-.2 6.2-.1 9.3 0M7.1 11.1c3.1.1 6.2 0 9.4-.1M7.1 15.2c3.1-.1 6.2 0 9.4.1M7.2 19.2c3.1.1 6.2 0 9.3-.1" />
  </Svg>
);

export const IconGear = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.1 12.2c-.2-3.4 2.4-6.2 5.8-6.2 3.3-.1 6.1 2.6 6.1 5.9.1 3.4-2.6 6.1-6 6.1-3.2.1-5.8-2.5-5.9-5.8z" />
    <path d="M9.3 12a2.7 2.7 0 1 0 5.4 0 2.7 2.7 0 1 0-5.4 0" />
    <path
      d="M18.1 12h2.1M16.3 16.3l1.5 1.5M12 18.1v2.1M7.7 16.3l-1.5 1.5M5.9 12H3.8M7.7 7.7 6.2 6.2M12 5.9V3.8M16.3 7.7l1.5-1.5"
      strokeWidth={2.6}
    />
  </Svg>
);

/** A golf bag with three clubs showing. */
export const IconBag = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 7.6c2.6-.4 5.3-.4 8 0 .4 4.4.4 8.8 0 13.1-2.7.4-5.3.4-8 0-.4-4.4-.4-8.7 0-13.1z" />
    <path d="M10 12.5c1.4-.2 2.7-.2 4 0" />
    <path d="M16.1 9.2c2.2 1.6 2.5 5.1.4 7.6" />
    <path d="M9.6 7.4c-.3-1.4-.2-2.8.4-4.1l1.3.3M12.3 7.3c0-1.7.1-3.4.4-5l1.4.5M14.6 7.4c.4-1.3.9-2.5 1.6-3.6l1.1.6" />
  </Svg>
);

export const IconTick = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.8 12.9c1.7 1.2 3.2 2.7 4.4 4.5 2.6-4.9 6-9 10.1-12.2" strokeWidth={2.2} />
  </Svg>
);

export const IconCross = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.5 6.8c3.6 3.3 7.3 6.8 11 10.6M17.4 6.6c-3.8 3.5-7.4 7.1-10.9 10.9" strokeWidth={2.2} />
  </Svg>
);

export const IconChevronRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9.5 5.5c2.4 2.1 4.6 4.3 6.5 6.6-1.9 2.3-4.1 4.5-6.5 6.4" />
  </Svg>
);

export const IconChevronLeft = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14.5 5.5c-2.4 2.1-4.6 4.3-6.5 6.6 1.9 2.3 4.1 4.5 6.5 6.4" />
  </Svg>
);

export const IconArrowRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 12.2c4.8-.3 9.7-.3 14.6 0" />
    <path d="M14.2 7.4c1.8 1.6 3.4 3.2 4.9 4.8-1.5 1.6-3.1 3.2-4.9 4.8" />
  </Svg>
);

export const IconArrowLeft = (p: IconProps) => (
  <Svg {...p}>
    <path d="M19.5 12.2c-4.8-.3-9.7-.3-14.6 0" />
    <path d="M9.8 7.4C8 9 6.4 10.6 4.9 12.2c1.5 1.6 3.1 3.2 4.9 4.8" />
  </Svg>
);

/** Back to the start (video). */
export const IconRestart = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6.5 6c-.2 4-.2 8 0 12" />
    <path d="M18 6.3c-3.1 1.9-6.1 3.8-9 5.8 2.9 1.9 5.9 3.8 9 5.7.3-3.8.3-7.7 0-11.5z" />
  </Svg>
);

export const IconPencil = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15.3 4.6c1.4 1.2 2.8 2.6 4 4-3.6 3.7-7.2 7.3-10.9 10.9l-4.6 1 1-4.6c3.5-3.8 7-7.5 10.5-11.3z" />
    <path d="M13.2 6.8c1.5 1.2 2.8 2.6 4 4" />
  </Svg>
);

export const IconPlus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5.5c.1 4.3.1 8.7 0 13M5.5 12.1c4.3-.1 8.7-.1 13 0" strokeWidth={2.2} />
  </Svg>
);

export const IconMinus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.5 12.1c4.3-.1 8.7-.1 13 0" strokeWidth={2.2} />
  </Svg>
);

/** A laurel sprig, for the honour board. */
export const IconLaurel = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 21c-4.6-2.4-7.2-7.4-6.3-12.9M12 21c4.6-2.4 7.2-7.4 6.3-12.9" />
    <path d="M6.6 16.3c-1.6-.1-2.8-1-3.4-2.4 1.5-.2 2.8.3 3.6 1.5M5.6 12.4C4.3 11.9 3.5 10.7 3.4 9.2c1.4.4 2.4 1.3 2.8 2.7M5.8 8.6c-1-.9-1.3-2.3-.9-3.7 1.2.8 1.8 2 1.7 3.4" />
    <path d="M17.4 16.3c1.6-.1 2.8-1 3.4-2.4-1.5-.2-2.8.3-3.6 1.5M18.4 12.4c1.3-.5 2.1-1.7 2.2-3.2-1.4.4-2.4 1.3-2.8 2.7M18.2 8.6c1-.9 1.3-2.3.9-3.7-1.2.8-1.8 2-1.7 3.4" />
  </Svg>
);
