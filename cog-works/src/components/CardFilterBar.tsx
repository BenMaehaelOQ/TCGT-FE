import './CardFilterBar.css'

export type FilterChip = {
  id: string
  label: string
  active: boolean
  onClick: () => void
}

export type FilterSelect = {
  id: string
  ariaLabel: string
  value: string
  inactiveValue?: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}

export default function CardFilterBar({
  search,
  onSearch,
  searchPlaceholder = 'Search cards…',
  searchLabel = 'Search cards',
  chips = [],
  selects = [],
  sticky = false,
}: {
  search: string
  onSearch: (value: string) => void
  searchPlaceholder?: string
  searchLabel?: string
  chips?: FilterChip[]
  selects?: FilterSelect[]
  sticky?: boolean
}) {
  return (
    <div className={`card-filter-bar${sticky ? ' is-sticky' : ''}`}>
      <div className="card-filter-row">
        <input
          className="card-filter-search"
          type="search"
          placeholder={searchPlaceholder}
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          aria-label={searchLabel}
        />
        {chips.length > 0 && (
          <div className="card-filter-chips" role="group" aria-label="Card filters">
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className={`card-filter-chip${chip.active ? ' is-active' : ''}`}
                aria-pressed={chip.active}
                onClick={chip.onClick}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
        {selects.length > 0 && (
          <div className="card-filter-selects">
            {selects.map((select) => {
              const active = select.inactiveValue !== undefined && select.value !== select.inactiveValue
              return (
                <select
                  key={select.id}
                  className={`card-filter-select${active ? ' is-active' : ''}`}
                  aria-label={select.ariaLabel}
                  value={select.value}
                  onChange={(e) => select.onChange(e.target.value)}
                >
                  {select.options.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
