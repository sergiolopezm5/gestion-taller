import type { SVGProps } from "react";

export function RunningTimerIcon({
  monochrome = false,
  ...props
}: SVGProps<SVGSVGElement> & { monochrome?: boolean }) {
  const arrowColor = monochrome ? "currentColor" : "#16a34a";

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M12 8v5" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 22a8.75 8.75 0 1 1 8.75-8.75"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path d="M9 2h6" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M14.9 18.5v-1.16c0-1.43 1.02-2.02 2.26-1.3l2 1.16c1.24.72 1.24 1.89 0 2.61l-2 1.16c-1.24.72-2.26.13-2.26-1.3V18.5Z"
        stroke={arrowColor}
        strokeWidth="1.8"
      />
    </svg>
  );
}
