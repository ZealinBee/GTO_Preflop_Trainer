interface Props<T extends string> {
  label: string
  options: readonly T[]
  /** What to show for each option, when it is not the option itself. */
  names?: Record<T, string>
  value: T
  onChange: (value: T) => void
}

export function Segmented<T extends string>({ label, options, names, value, onChange }: Props<T>) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col rounded-xl bg-surface p-1">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className={`h-11 rounded-[9px] text-[15px] ${option === value ? 'bg-raised font-[650] inset-ring inset-ring-edge' : 'font-medium text-muted'}`}
        >
          {names?.[option] ?? option}
        </button>
      ))}
    </div>
  )
}
