import React from 'react';

type P = { size?: number; className?: string };

const base = (size: number) => ({
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
});

export const IconShift = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <rect x="3.2" y="4.6" width="17.6" height="15.4" rx="4" />
    <path d="M3.2 9.2h17.6M8 4.6V2.9M16 4.6V2.9" />
    <path d="M7.6 13h3M13.4 13h3M7.6 16.4h3" />
</svg>;

export const IconBell = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M18 15.6V10a6 6 0 1 0-12 0v5.6L4.6 18h14.8L18 15.6Z" />
    <path d="M9.7 20.4a2.4 2.4 0 0 0 4.6 0" />
</svg>;

export const IconPalette = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M12 3.4a8.6 8.6 0 0 0 0 17.2c1.3 0 1.9-.8 1.9-1.7 0-1.4-1.2-1.9-1.2-2.9 0-.9.7-1.5 1.7-1.5h1.5a4.7 4.7 0 0 0 4.7-4.7c0-3.5-3.6-6.4-8.6-6.4Z" />
    <circle cx="8.4" cy="10.2" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="12" cy="7.7" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="15.6" cy="10" r="1.1" fill="currentColor" stroke="none" />
</svg>;

export const IconPulse = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M3 12.4h3.6l2.2-5.2 3.4 10 2.4-6.2 1.6 3.4H21" />
</svg>;

export const IconGear = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M4 7h16M4 12h16M4 17h16" />
    <circle cx="9" cy="7" r="2" />
    <circle cx="15" cy="12" r="2" />
    <circle cx="8" cy="17" r="2" />
</svg>;

export const IconChevron = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M14.5 6.5 9 12l5.5 5.5" />
</svg>;

export const IconPlus = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M12 5.4v13.2M5.4 12h13.2" />
</svg>;

export const IconMinus = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M5.4 12h13.2" />
</svg>;

export const IconCheck = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M5 12.8 9.6 17.4 19 6.6" />
</svg>;

export const IconClock = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <circle cx="12" cy="12" r="8.4" />
    <path d="M12 7.6V12l3 1.9" />
</svg>;

export const IconBattery = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <rect x="2.6" y="7.4" width="16" height="9.2" rx="2.6" />
    <path d="M21.4 10.6v2.8" />
    <path d="M6 10.6h4.4v2.8H6z" fill="currentColor" stroke="none" />
</svg>;

export const IconShield = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M12 3.2 5 6v6c0 4 3 6.7 7 8.8 4-2.1 7-4.8 7-8.8V6l-7-2.8Z" />
    <path d="M9 12.2l2.1 2.1 4-4.2" />
</svg>;

export const IconLock = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <rect x="4.6" y="10.4" width="14.8" height="9.4" rx="3" />
    <path d="M8.2 10.4V8a3.8 3.8 0 0 1 7.6 0v2.4" />
</svg>;

export const IconPhone = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <rect x="6.6" y="2.8" width="10.8" height="18.4" rx="3.2" />
    <path d="M10.6 18.4h2.8" />
</svg>;

export const IconTrash = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M4.8 7.2h14.4M9.6 7.2V5.4a1.6 1.6 0 0 1 1.6-1.6h1.6a1.6 1.6 0 0 1 1.6 1.6v1.8" />
    <path d="M6.8 7.2 7.6 19a1.8 1.8 0 0 0 1.8 1.6h5.2A1.8 1.8 0 0 0 16.4 19l.8-11.8" />
</svg>;

export const IconPencil = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M4.6 19.4h3.6L19 8.6a2.1 2.1 0 0 0-3-3L5.2 16.4l-.6 3Z" />
    <path d="M14.8 6.8l2.6 2.6" />
</svg>;

export const IconSun = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.8v2.4M12 18.8v2.4M4.4 12H2M22 12h-2.4M6.4 6.4 4.7 4.7M19.3 19.3l-1.7-1.7M17.6 6.4l1.7-1.7M4.7 19.3l1.7-1.7" />
</svg>;

export const IconMoon = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M20 14.4A8.4 8.4 0 0 1 9.6 4 8.4 8.4 0 1 0 20 14.4Z" />
</svg>;

export const IconCoffee = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M4.4 8.6h12v5.6a4 4 0 0 1-4 4H8.4a4 4 0 0 1-4-4V8.6Z" />
    <path d="M16.4 9.6h1.8a2.2 2.2 0 0 1 0 4.4h-1.8" />
    <path d="M4.4 21h12" />
</svg>;

export const IconInfo = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <circle cx="12" cy="12" r="8.6" />
    <path d="M12 11v5.4M12 7.8v.6" />
</svg>;

export const IconShare = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <path d="M12 3.6v10.2" />
    <path d="M8.2 7.2 12 3.6l3.8 3.6" />
    <path d="M6.2 11.4H5.4a1.8 1.8 0 0 0-1.8 1.8v5.4a1.8 1.8 0 0 0 1.8 1.8h13.2a1.8 1.8 0 0 0 1.8-1.8v-5.4a1.8 1.8 0 0 0-1.8-1.8h-.8" />
</svg>;

export const IconQr = ({ size = 24, className }: P) => <svg {...base(size)} className={className}>
    <rect x="3.6" y="3.6" width="6.4" height="6.4" rx="1.6" />
    <rect x="14" y="3.6" width="6.4" height="6.4" rx="1.6" />
    <rect x="3.6" y="14" width="6.4" height="6.4" rx="1.6" />
    <path d="M14 14h2.6v2.6H14zM17.8 17.8h2.6v2.6h-2.6zM14 20.4h1.4M20.4 14v1.4" />
</svg>;
