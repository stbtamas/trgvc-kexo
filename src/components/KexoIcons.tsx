import { useId } from 'react';
import { AppTab } from '../types/studio';

interface IconProps {
  className?: string;
  active?: boolean;
}

/**
 * Unique Kexo "Aperture-K" Geometric Brand Emblem:
 * Chamfered obsidian capture frame enclosing a precision split-K prism
 * centered on a TRGVC crimson broadcast record core (#E11D48).
 */
export function KexoLogoMark({
  className = 'w-6 h-6',
  showFrame = true,
}: {
  className?: string;
  showFrame?: boolean;
}) {
  const gradId = useId();
  const bgId = useId();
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
            fill={`url(#${bgId})`}
            stroke={`url(#${gradId})`}
            strokeWidth="1.5"
          />
          {/* Precision corner lens ticks */}
          <path
            d="M7.5 6.5H10.5M21.5 6.5H24.5M7.5 25.5H10.5M21.5 25.5H24.5"
            stroke="#FB7185"
            strokeOpacity="0.4"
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
      <circle cx="14.5" cy="16" r="2.35" fill="#E11D48" />
      <circle cx="14.1" cy="15.5" r="0.7" fill="#FDA4AF" />
      <defs>
        <linearGradient id={bgId} x1="2.5" y1="2.5" x2="29.5" y2="29.5" gradientUnits="userSpaceOnUse">
          <stop stopColor="#18181F" />
          <stop offset="1" stopColor="#09090B" />
        </linearGradient>
        <linearGradient id={gradId} x1="2.5" y1="2.5" x2="29.5" y2="29.5" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="0.48" stopColor="#94A3B8" stopOpacity="0.2" />
          <stop offset="1" stopColor="#E11D48" stopOpacity="0.85" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Custom Studio Compositor Viewport Icon — Obsidian Frame + TRGVC Crimson PiP */
export function KexoStudioIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <path
        d="M2.5 5L4.5 3H13.5L15.5 5V13L13.5 15H4.5L2.5 13V5Z"
        fill={active ? 'rgba(225, 29, 72, 0.14)' : 'rgba(255, 255, 255, 0.03)'}
        stroke={active ? '#FAFAFA' : '#A1A1AA'}
        strokeWidth="1.5"
      />
      <rect
        x="9.5"
        y="8.5"
        width="3.75"
        height="3.25"
        rx="0.65"
        fill={active ? '#FB7185' : '#E11D48'}
        fillOpacity={active ? 1 : 0.78}
      />
      <path
        d="M5 6.5H8"
        stroke={active ? '#FAFAFA' : '#71717A'}
        strokeWidth="1.4"
        strokeLinecap="square"
      />
    </svg>
  );
}

/** Custom Go Live Broadcast Beacon Icon — TRGVC Crimson Signal Core & Waves */
export function KexoLiveIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <circle
        cx="9"
        cy="9"
        r="2.35"
        fill={active ? '#FB7185' : '#E11D48'}
        fillOpacity={active ? 1 : 0.85}
      />
      <path
        d="M5.4 5.8A4.8 4.8 0 0 0 5.4 12.2M12.6 5.8A4.8 4.8 0 0 1 12.6 12.2"
        stroke={active ? '#F43F5E' : '#FB7185'}
        strokeOpacity={active ? 1 : 0.68}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M3.1 3.7A7.8 7.8 0 0 0 3.1 14.3M14.9 3.7A7.8 7.8 0 0 1 14.9 14.3"
        stroke={active ? '#FDA4AF' : '#A1A1AA'}
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeOpacity={active ? 0.8 : 0.45}
      />
    </svg>
  );
}

/** Custom Presets & Hardware Tuning Matrix Icon — Broadcast Cyan Telemetry Sliders */
export function KexoPresetsIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <path
        d="M3 5H15M3 9H15M3 13H15"
        stroke={active ? '#E4E4E7' : '#71717A'}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <rect
        x="5"
        y="3.5"
        width="3"
        height="3"
        rx="0.85"
        fill={active ? '#38BDF8' : '#38BDF8'}
        fillOpacity={active ? 1 : 0.72}
      />
      <rect
        x="10.5"
        y="7.5"
        width="3"
        height="3"
        rx="0.85"
        fill={active ? '#FAFAFA' : '#A1A1AA'}
      />
      <rect
        x="6.5"
        y="11.5"
        width="3"
        height="3"
        rx="0.85"
        fill={active ? '#7DD3FC' : '#38BDF8'}
        fillOpacity={active ? 0.95 : 0.55}
      />
    </svg>
  );
}

/** Custom Squad / Friends Nodes Icon — Emerald Signal Presence */
export function KexoFriendsIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <circle
        cx="6.8"
        cy="6.2"
        r="2.4"
        fill={active ? 'rgba(52, 211, 153, 0.14)' : 'none'}
        stroke={active ? '#FAFAFA' : '#A1A1AA'}
        strokeWidth="1.5"
      />
      <path
        d="M2.5 14.2C2.5 11.9 4.4 10.4 6.8 10.4C9.2 10.4 11.1 11.9 11.1 14.2"
        stroke={active ? '#E4E4E7' : '#8B8B96'}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle
        cx="13"
        cy="6.8"
        r="1.9"
        fill={active ? '#34D399' : '#10B981'}
        fillOpacity={active ? 1 : 0.78}
      />
      <path
        d="M12.2 10.7C13.9 10.9 15.3 12.1 15.5 13.8"
        stroke={active ? '#6EE7B7' : '#34D399'}
        strokeOpacity={active ? 0.95 : 0.55}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Custom OBS Plugins Modular Hex Block Icon — Studio Violet Core */
export function KexoPluginsIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <path
        d="M9 2.3L14.8 5.6V12.4L9 15.7L3.2 12.4V5.6L9 2.3Z"
        fill={active ? 'rgba(167, 139, 250, 0.14)' : 'rgba(167, 139, 250, 0.04)'}
        stroke={active ? '#FAFAFA' : '#A1A1AA'}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M9 9V15.5M9 9L14.5 5.8M9 9L3.5 5.8"
        stroke={active ? '#C4B5FD' : '#8B8B96'}
        strokeWidth="1.3"
        strokeOpacity={active ? 0.85 : 0.55}
      />
      <circle
        cx="9"
        cy="9"
        r="2"
        fill={active ? '#A78BFA' : '#8B5CF6'}
        fillOpacity={active ? 1 : 0.8}
      />
    </svg>
  );
}

/** Custom Recordings Vault Reel Icon — Warm Studio Amber Play Prism */
export function KexoRecordingsIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <rect
        x="2.5"
        y="3.5"
        width="13"
        height="11"
        rx="2.2"
        fill={active ? 'rgba(251, 191, 36, 0.12)' : 'rgba(255, 255, 255, 0.03)'}
        stroke={active ? '#FAFAFA' : '#A1A1AA'}
        strokeWidth="1.5"
      />
      <path
        d="M7.5 6.8L11.7 9L7.5 11.2V6.8Z"
        fill={active ? '#FBBF24' : '#F59E0B'}
        fillOpacity={active ? 1 : 0.78}
      />
    </svg>
  );
}

/** Custom Precision Settings Gear-Octagon Icon — Platinum Steel + Crimson Bearing */
export function KexoSettingsIcon({ className = 'w-3.5 h-3.5', active }: IconProps) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <path
        d="M7.3 2.5H10.7L11.4 4.4L13.2 5.4L15.1 4.9L16.3 7.8L14.8 9.2V10.8L16.3 12.2L15.1 15.1L13.2 14.6L11.4 15.6L10.7 17.5H7.3L6.6 15.6L4.8 14.6L2.9 15.1L1.7 12.2L3.2 10.8V9.2L1.7 7.8L2.9 4.9L4.8 5.4L6.6 4.4L7.3 2.5Z"
        transform="scale(0.86) translate(1.4 0.4)"
        fill={active ? 'rgba(255, 255, 255, 0.08)' : 'none'}
        stroke={active ? '#FAFAFA' : '#A1A1AA'}
        strokeWidth="1.55"
        strokeLinejoin="round"
      />
      <circle
        cx="9"
        cy="9"
        r="2.1"
        fill={active ? '#E11D48' : 'rgba(225, 29, 72, 0.35)'}
        stroke={active ? '#FB7185' : '#D4D4D8'}
        strokeWidth="1.35"
      />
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
