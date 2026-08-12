import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function LinkIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>;
}

export function PlayIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="m7 4 13 8-13 8Z"/></svg>;
}

export function ArrowRightIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>;
}

export function VolumeIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="M11 5 6 9H2v6h4l5 4Z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>;
}

export function VolumeOffIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="M11 5 6 9H2v6h4l5 4Z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>;
}

export function ShareIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 10.51 6.83-3.98"/><path d="m8.59 13.49 6.83 3.98"/></svg>;
}

export function RotateIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>;
}

export function UsersIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
}

export function LockIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>;
}

export function HammerIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="m15 12-8.5 8.5a2.12 2.12 0 0 1-3-3L12 9"/><path d="m17.64 15 4.24-4.24"/><path d="m20.66 7.88-4.24-4.24a2 2 0 0 0-2.83 0l-1.41 1.41 7.07 7.07 1.41-1.41a2 2 0 0 0 0-2.83Z"/></svg>;
}

export function GhostIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="M9 10h.01"/><path d="M15 10h.01"/><path d="M12 2a8 8 0 0 0-8 8v10l3-2 2 2 3-2 3 2 2-2 3 2V10a8 8 0 0 0-8-8Z"/></svg>;
}

export function DoorIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="M13 4.5V21H5V3h7Z"/><path d="M13 21h6V3h-6"/><path d="M9 12h.01"/></svg>;
}

export function BlocksIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/><path d="M14 17.5h7"/></svg>;
}

export function FlagIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="M4 22V4"/><path d="M4 4h12l-2 4 2 4H4"/></svg>;
}

export function CheckIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="m5 12 4 4L19 6"/></svg>;
}

export function ChevronLeftIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="m15 18-6-6 6-6"/></svg>;
}

export function ChevronRightIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="m9 18 6-6-6-6"/></svg>;
}

export function UpIcon(props: IconProps) {
  return <svg {...iconProps} {...props}><path d="m18 15-6-6-6 6"/></svg>;
}
