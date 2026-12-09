'use client'

import Link from 'next/link'
import { GripVertical } from 'lucide-react'
import { useRef, useState, useTransition } from 'react'
import { socialBoardStages, stages, type Option, type Stage } from '@/lib/social-plan'
import { saveSocial } from './actions'
import { ScheduleDialog } from './schedule-dialog'

export type KanbanCard = {
  id: string
  tenant: string
  stage: Stage
  title: string
  href: string
  project?: string
  platforms: string
  description: string
  deadline: string | null
  overdue: boolean
  destinations: Stage[]
  schedule?: { platforms: Option[]; preferredPlatform?: string }
}

const cardDragType = 'application/x-otomedia-social-card'

export function Kanban({ cards, returnTo, tableHref, today }: { cards: KanbanCard[]; returnTo: string; tableHref: string; today: string }) {
  const [pending, startTransition] = useTransition()
  const [dragged, setDragged] = useState<KanbanCard | null>(null)
  const activeDrag = useRef<KanbanCard | null>(null)
  const hasVisibleDestination = (card: KanbanCard) => card.destinations.some(stage => socialBoardStages.includes(stage))

  function clearDrag() {
    activeDrag.current = null
    setDragged(null)
  }

  function move(card: KanbanCard, stage: Stage) {
    if (pending || !card.destinations.includes(stage)) return

    const data = new FormData()
    for (const [key, value] of Object.entries({
      tenant: card.tenant, return: returnTo, operation: 'transition', id: card.id, stage,
    })) data.set(key, value)
    startTransition(() => saveSocial(data))
  }

  return <div className="social-section" aria-busy={pending}>
    {cards.some(card => socialBoardStages.includes(card.stage) && hasVisibleDestination(card)) && <p>Use the grip beside the title to drag a card to a highlighted status.</p>}
    {cards.some(card => !socialBoardStages.includes(card.stage)) && <p>
      Find Revision, Approved, and Evaluated content in the <Link className="text-link" href={tableHref}>Table view</Link>.
    </p>}
    <div className="social-scroll"><div className="social-board">
      {socialBoardStages.map(stage => {
        const items = cards.filter(card => card.stage === stage)
        const acceptsDrop = !pending && dragged?.destinations.includes(stage)
        return <section key={stage} aria-label={stages[stage]} className="card panel social-column"
          data-drop-target={acceptsDrop || undefined}
          onDragOver={event => {
            if (pending || !activeDrag.current?.destinations.includes(stage)) return
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
          }}
          onDrop={event => {
            const card = activeDrag.current
            if (!card || pending || !card.destinations.includes(stage)) return
            event.preventDefault()
            clearDrag()
            move(card, stage)
          }}>
          <h2>{stages[stage]}</h2>
          {items.length ? items.map(card => <article className="card social-tile" key={card.id}
            draggable={!pending && hasVisibleDestination(card)}
            onDragStart={event => {
              if (pending || !hasVisibleDestination(card)) {
                event.preventDefault()
                return
              }
              event.dataTransfer.setData(cardDragType, card.id)
              event.dataTransfer.effectAllowed = 'move'
              activeDrag.current = card
              setDragged(card)
            }}
            onDragEnd={clearDrag}>
            <div className="social-card-heading">
              {hasVisibleDestination(card) && <span className="social-drag-handle" title="Drag to change status">
                <GripVertical size={18} aria-hidden="true"/>
              </span>}
              <h3><Link className="text-link" href={card.href} draggable={false}>{card.title}</Link></h3>
            </div>
            {card.project && <small>{card.project}</small>}
            <p>{card.platforms}</p>
            <small>{card.description}</small>
            {card.deadline && <small className={card.overdue ? 'social-overdue' : undefined}>
              {card.overdue ? 'Overdue' : 'Scheduled publish'} · <time dateTime={card.deadline}>{card.deadline}</time>
            </small>}
            {card.schedule && <ScheduleDialog id={card.id} title={card.title} tenant={card.tenant}
              today={today} returnTo={returnTo} platforms={card.schedule.platforms}
              preferredPlatform={card.schedule.preferredPlatform}/>}
            {!card.schedule && !hasVisibleDestination(card) && card.destinations.length > 0 && <small>
              Open the card to update its status.
            </small>}
          </article>) : <small>No items on this page</small>}
        </section>
      })}
    </div></div>
    {pending && <p role="status">Updating content status…</p>}
  </div>
}
