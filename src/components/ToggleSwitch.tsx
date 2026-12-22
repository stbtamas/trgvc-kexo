interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  ariaLabel?: string;
  testId?: string;
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  ariaLabel,
  testId,
}: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel || label}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2.5 group focus-visible:outline-none cursor-pointer shrink-0"
    >
      <span
        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-150 ${
          checked
            ? 'bg-[#FAFAFA]'
            : 'bg-white/[0.12] group-hover:bg-white/[0.18]'
        } group-focus-visible:ring-2 group-focus-visible:ring-white/60 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-[#111114]`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full transition-transform duration-150 ${
            checked
              ? 'translate-x-[18px] bg-[#09090B]'
              : 'translate-x-[3px] bg-[#A1A1AA]'
          }`}
        />
      </span>
      {label && (
        <span className="text-xs font-medium text-[#D4D4D8] group-hover:text-[#FAFAFA] transition-colors">
          {label}
        </span>
      )}
    </button>
  );
}
