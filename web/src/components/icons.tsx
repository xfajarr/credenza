import type * as React from "react";

type IconProps = React.SVGProps<SVGSVGElement>;

function Glyph({ children, ...props }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={24}
      height={24}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      aria-hidden={props["aria-label"] || props["aria-labelledby"] ? undefined : true}
      role={props["aria-label"] || props["aria-labelledby"] ? "img" : undefined}
      {...props}
    >
      {children}
    </svg>
  );
}

export function Recruiter(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M4 8V4h4m8 0h4v4M4 16v4h4m8 0h4v-4M9 7l3-1.5L15 7v5l-3 1.5L9 12zM7 17l2-2h3m5-2v4m-2-2h4" />
    </Glyph>
  );
}

export function Agent(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M5 10l3-3h8l3 3v7l-2 2H7l-2-2zM12 7V4h3M2.5 11v4m19-4v4M9 13h.01m6 0h.01m-5 3h4" />
    </Glyph>
  );
}

export function Underwriter(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M12 3l8 3v6l-2 5-6 4-6-4-2-5V6zM8.5 12l2.5 2.5 4.5-5" />
    </Glyph>
  );
}

export function TestCore(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M8 3h8m-8 18h8M8 3v2L5 8v8l3 3v2m8-18v2l3 3v8l-3 3v2M12 7l3 5-3 5-3-5z" />
    </Glyph>
  );
}

export function Spread(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M4 20h16M6 17v-7h3v7m6 0V5h3v12M11 7h2m-2 7h2" />
    </Glyph>
  );
}

export function Job(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M4 9l2-2h12l2 2v9l-2 2H6l-2-2zM9 7V4h6v3M4 12l6 2h4l6-2m-10 0v3m4-3v3" />
    </Glyph>
  );
}

export function HcsLog(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M6 3h9l4 4v12l-2 2H5V4zM14 3v5h5M8 11h1m3 0h4m-8 3h1m3 0h4m-8 3h1m3 0h4" />
    </Glyph>
  );
}

export function Ens(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M4 7l2-2h12l2 2v10l-2 2H6l-2-2zM7.5 14.5h.01M10 10h6.5M10 14.5h6.5M2 10h2m16 4h2" />
    </Glyph>
  );
}

export function Lock(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M7 10V7l3-3h4l3 3v3M5 10h14v8l-2 2H7l-2-2zM12 14v2.5" />
    </Glyph>
  );
}

export function Payout(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M12 3v9m-3-3 3 3 3-3M4 12v6l2 2h12l2-2v-6m-12 4h8" />
    </Glyph>
  );
}

export function Withdraw(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M11 13l9-9m-6 0h6v6M10 6H6L4 8v10l2 2h10l2-2v-4" />
    </Glyph>
  );
}

export function Live(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M3 12h4l2.5-5 4 10 2.5-5h5" />
      <circle cx="21" cy="12" r="1.25" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

export function Panel(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M4 7l2-2h12l2 2v10l-2 2H6l-2-2zM14 5v14m-4-9-2 2 2 2" />
    </Glyph>
  );
}

export function Close(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M4 8V4h4m8 0h4v4M4 16v4h4m8 0h4v-4M9 9l6 6m0-6-6 6" />
    </Glyph>
  );
}

export function Logo(props: IconProps) {
  return (
    <Glyph {...props}>
      <path d="M12 2.5l8 4.75v9.5l-8 4.75-8-4.75v-9.5zM16 9.5 12 7l-4 2.5v5l4 2.5 4-2.5" />
      <path d="m12 10.25 1.75 1.75L12 13.75 10.25 12z" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

/** ENS brand mark (the two folded diamonds), in ENS blue. */
export function EnsMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 202 231" aria-label="ENS">
      <path fill="#0080BC" d="M98.36 1.1 22.9 125.2c-.6 1-2.1.9-2.5-.2C17.1 116.9 4.4 81.2 22.4 53.6 39.1 28.2 95.7 1.6 98.4.4c.1 0 .1.4 0 .7Z" />
      <path fill="#0080BC" d="M15.6 145.3c1.4 19.9 12.7 39 30.4 50.5l54.8 33.9s-34.3-49.5-63.2-98.7c-2.9-5-6.4-12.1-8.5-15.2-.8-1.4-2-1.2-2.1.3-.6 9.4-2.1 19.1-11.4 29.2Z" />
      <path fill="#0080BC" d="M103.6 229.9 179.1 105.8c.6-1 2.1-.9 2.5.2 3.3 8.1 16 43.8-2 71.4-16.7 25.4-73.3 52-76 53.2-.1 0-.1-.4 0-.7Z" />
      <path fill="#0080BC" d="M186.4 85.7c-1.4-19.9-12.7-39-30.4-50.5L101.2 1.3s34.3 49.5 63.2 98.7c2.9 5 6.4 12.1 8.5 15.2.8 1.4 2 1.2 2.1-.3.6-9.4 2.1-19.1 11.4-29.2Z" />
    </svg>
  );
}
