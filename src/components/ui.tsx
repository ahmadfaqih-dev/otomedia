'use client'
import { Select } from 'radix-ui'
import { Check, ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

export function FilterSelect({ label, value, onChange, options, icon }: {
  label: string; value: string; onChange: (value: string) => void;
  options: readonly { value: string; label: string }[]; icon?: ReactNode
}) {
  return <Select.Root value={value} onValueChange={onChange}>
    <Select.Trigger className="button select-trigger" aria-label={label}>
      {icon}<Select.Value /><Select.Icon asChild><ChevronDown size={14} /></Select.Icon>
    </Select.Trigger>
    <Select.Portal><Select.Content position="popper" align="end" sideOffset={6} className="select-content">
      <Select.Viewport>{options.map((option) => <Select.Item className="select-option" value={option.value} key={option.value}>
        <Select.ItemText>{option.label}</Select.ItemText><Select.ItemIndicator><Check size={14} /></Select.ItemIndicator>
      </Select.Item>)}</Select.Viewport>
    </Select.Content></Select.Portal>
  </Select.Root>
}

export function Panel({ title, description, action, children }: {
  title: string; description?: string; action?: ReactNode; children: ReactNode
}) {
  return <section className="card panel">
    <div className="panel-head"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>
    {children}
  </section>
}

export function Empty({ message = 'No records for these filters.' }: { message?: string }) {
  return <p className="state empty">{message}</p>
}
