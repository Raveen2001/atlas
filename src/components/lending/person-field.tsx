import { useState } from "react"
import { Input } from "@/components/ui/input"
import { countLabel, findPerson, normalizeName } from "@/lib/lending-utils"
import type { Lending, LendingPerson } from "@/types/lending"

const MAX_MATCHES = 5

const optionClass =
  "flex w-full justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"

/**
 * Name field for the person being lent to. Typing lists the people already
 * known; a name that is not on the list will be added as a new person.
 */
export function PersonField({
  value,
  onChange,
  people,
  lendings,
}: {
  value: string
  onChange: (name: string) => void
  people: LendingPerson[]
  lendings: Lending[]
}) {
  const [listOpen, setListOpen] = useState(false)

  const typed = normalizeName(value)
  const exact = typed ? findPerson(people, typed) : undefined
  const matches = people
    .filter((person) => person.name.toLowerCase().includes(typed.toLowerCase()))
    .slice(0, MAX_MATCHES)
  const canCreate = typed !== "" && !exact
  const lendingCount = (person: LendingPerson) =>
    lendings.filter((lending) => lending.person_id === person.id).length

  const pick = (name: string) => {
    onChange(name)
    setListOpen(false)
  }

  return (
    <div className="grid gap-1.5">
      <label htmlFor="lending-person" className="text-sm font-medium">
        Person
      </label>
      <div className="relative">
        <Input
          id="lending-person"
          type="text"
          autoComplete="off"
          placeholder="Type a name"
          value={value}
          onChange={(e) => {
            onChange(e.target.value)
            setListOpen(true)
          }}
          onFocus={() => setListOpen(true)}
          onBlur={() => setListOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && listOpen) {
              // Close the list only, not the dialog around it.
              e.stopPropagation()
              setListOpen(false)
            }
          }}
        />
        {listOpen && (matches.length > 0 || canCreate) && (
          <div
            className="absolute top-full right-0 left-0 z-10 mt-1 max-h-56 overflow-auto rounded-lg bg-popover p-1 shadow-lg ring-1 ring-foreground/10"
            // Keep focus in the field, so a tap picks the name before blur hides the list.
            onMouseDown={(e) => e.preventDefault()}
          >
            {matches.map((person) => (
              <button
                key={person.id}
                type="button"
                tabIndex={-1}
                className={optionClass}
                onClick={() => pick(person.name)}
              >
                <span className="truncate">{person.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {countLabel(lendingCount(person), "lending")}
                </span>
              </button>
            ))}
            {canCreate && (
              <button
                type="button"
                tabIndex={-1}
                className={`${optionClass} font-medium text-primary`}
                onClick={() => pick(typed)}
              >
                <span className="truncate">Create "{typed}"</span>
              </button>
            )}
          </div>
        )}
      </div>
      <p className="min-h-4 text-xs text-muted-foreground">
        {!typed
          ? ""
          : exact
            ? `Existing person, ${countLabel(lendingCount(exact), "lending")} so far`
            : "New person, will be added to your list"}
      </p>
    </div>
  )
}
