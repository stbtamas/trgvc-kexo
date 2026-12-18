import { useId } from 'react';
import { AppTab } from '../types/studio';

interface IconProps {
  className?: string;
  active?: boolean;
}

/**
 * Unique Kexo "Aperture-K" Geometric Brand Emblem:
 * Chamfered obsidian capture frame enclosing a precision split-K prism
 * centered on a crimson broadcast record core (#E11D48).
 */
export function KexoLogoMark({
  className = 'w-6 h-6',
  showFrame = true,
}: {
  className?: string;
  showFrame?: boolean;
}) {
  const gradId = useId();
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {showFrame && (
        <>
          <path
            d="M7 2.5H25L29.5 7V25L25 29.5H7L2.5 25V7L7 2.5Z"
            fill="#111115"
            stroke={`url(#${gradId})`}
            strokeWidth="1.5"
          />
          {/* Precision corner lens ticks */}
          <path
            d="M7.5 6.5H10.5M21.5 6.5H24.5M7.5 25.5H10.5M21.5 25.5H24.5"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.2"
            strokeLinecap="square"
          />
        </>
      )}
      {/* Left vertical spine of the geometric K */}
      <path d="M9.5 8.5H13V23.5H9.5V8.5Z" fill="#FAFAFA" />
      {/* Upper diagonal prism blade */}
      <path d="M19.2 8.5H23.2L16.4 15.6L13.5 13.8L19.2 8.5Z" fill="#FAFAFA" />
      {/* Lower diagonal prism blade */}
      <path d="M16.4 16.4L23.4 23.5H19.1L13.5 18.2L16.4 16.4Z" fill="#D4D4D8" />
      {/* Crimson broadcast aperture core */}
      <circle cx="14.5" cy="16" r="2.25" fill="#E11D48" />
      <defs>
        <linearGradient id={gradId} x1="2.5" y1="2.5" x2="29.5" y2="29.5" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.12" />
          <stop offset="1" stopColor="#E11D48" stopOpacity="0.6" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Custom Studio Compositor Viewport Icon */
export function KexoStudioIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <path
        d="M2.5 5L4.5 3H13.5L15.5 5V13L13.5 15H4.5L2.5 13V5Z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="9.5"
        y="8.5"
        width="3.75"
        height="3.25"
        rx="0.6"
        fill={active ? '#E11D48' : 'currentColor'}
      />
      <path d="M5 6.5H8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
    </svg>
  );
}

/** Custom Go Live Broadcast Beacon Icon */
export function KexoLiveIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <circle cx="9" cy="9" r="2.2" fill={active ? '#E11D48' : 'currentColor'} />
      <path
        d="M5.4 5.8A4.8 4.8 0 0 0 5.4 12.2M12.6 5.8A4.8 4.8 0 0 1 12.6 12.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M3.1 3.7A7.8 7.8 0 0 0 3.1 14.3M14.9 3.7A7.8 7.8 0 0 1 14.9 14.3"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeOpacity="0.65"
      />
    </svg>
  );
}

/** Custom Presets & Hardware Tuning Matrix Icon */
export function KexoPresetsIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <path d="M3 5H15M3 9H15M3 13H15" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <rect x="5" y="3.5" width="3" height="3" rx="0.8" fill={active ? '#E11D48' : 'currentColor'} />
      <rect x="10.5" y="7.5" width="3" height="3" rx="0.8" fill="currentColor" />
      <rect x="6.5" y="11.5" width="3" height="3" rx="0.8" fill="currentColor" />
    </svg>
  );
}

/** Custom Squad / Friends Nodes Icon */
export function KexoFriendsIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <circle cx="6.8" cy="6.2" r="2.4" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M2.5 14.2C2.5 11.9 4.4 10.4 6.8 10.4C9.2 10.4 11.1 11.9 11.1 14.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="13" cy="6.8" r="1.8" fill={active ? '#E11D48' : 'currentColor'} />
      <path
        d="M12.2 10.7C13.9 10.9 15.3 12.1 15.5 13.8"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Custom OBS Plugins Modular Hex Block Icon */
export function KexoPluginsIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <path
        d="M9 2.3L14.8 5.6V12.4L9 15.7L3.2 12.4V5.6L9 2.3Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M9 9V15.5M9 9L14.5 5.8M9 9L3.5 5.8" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.65" />
      <circle cx="9" cy="9" r="1.8" fill={active ? '#E11D48' : 'currentColor'} />
    </svg>
  );
}

/** Custom Recordings Vault Reel Icon */
export function KexoRecordingsIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <rect x="2.5" y="3.5" width="13" height="11" rx="2.2" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M7.5 6.8L11.7 9L7.5 11.2V6.8Z"
        fill={active ? '#E11D48' : 'currentColor'}
      />
    </svg>
  );
}

/** Custom Precision Settings Gear-Octagon Icon */
export function KexoSettingsIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <path
        d="M7.3 2.5H10.7L11.4 4.4L13.2 5.4L15.1 4.9L16.3 7.8L14.8 9.2V10.8L16.3 12.2L15.1 15.1L13.2 14.6L11.4 15.6L10.7 17.5H7.3L6.6 15.6L4.8 14.6L2.9 15.1L1.7 12.2L3.2 10.8V9.2L1.7 7.8L2.9 4.9L4.8 5.4L6.6 4.4L7.3 2.5Z"
        transform="scale(0.86) translate(1.4 0.4)"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinejoin="round"
      />
      <circle cx="9" cy="9" r="2.1" fill={active ? '#E11D48' : 'none'} stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function KexoNavIcon({
  tab,
  active,
  className = 'w-3.5 h-3.5 shrink-0',
}: {
  tab: AppTab;
  active?: boolean;
  className?: string;
}) {
  switch (tab) {
    case 'studio':
      return <KexoStudioIcon className={className} active={active} />;
    case 'live':
      return <KexoLiveIcon className={className} active={active} />;
    case 'presets':
      return <KexoPresetsIcon className={className} active={active} />;
    case 'friends':
      return <KexoFriendsIcon className={className} active={active} />;
    case 'plugins':
      return <KexoPluginsIcon className={className} active={active} />;
    case 'recordings':
      return <KexoRecordingsIcon className={className} active={active} />;
    case 'settings':
      return <KexoSettingsIcon className={className} active={active} />;
  }
}
