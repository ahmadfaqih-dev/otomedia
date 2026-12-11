'use client'

import { useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Dialog } from 'radix-ui'
import { X } from 'lucide-react'
import { changeTaskAttachment, saveTask, saveTaskWithoutJs } from '@/lib/tasks/actions'
import { assetBucket, taskFileLimit, taskFileTypes } from '@/lib/tasks/model'
import { createSupabaseBrowserClient } from '@/lib/supabase/client'

export function TaskDrawer({ title, closeTo, trigger, children }: {
  title:string; closeTo:string; trigger:string; children:ReactNode
}) {
  const router=useRouter()
  return <Dialog.Root open onOpenChange={open => { if (!open) router.replace(closeTo,{ scroll:false }) }}>
    <Dialog.Portal>
      <Dialog.Overlay className="task-drawer-overlay"/>
      <Dialog.Content className="task-drawer card" onCloseAutoFocus={event => {
        event.preventDefault()
        document.getElementById(trigger)?.focus()
      }}>
        <div className="task-drawer-heading">
          <div><Dialog.Title>{title}</Dialog.Title><Dialog.Description className="sr-only">Manage task details and related work.</Dialog.Description></div>
          <Dialog.Close asChild><button className="button icon-button" aria-label="Close task details"><X size={18}/></button></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}

export function TaskForm({ operation, workspace, item, label, children, values, compact, secondary }: {
  operation:string; workspace:string; item?:string; label:string; children?:ReactNode
  values?:Record<string,string>; compact?:boolean; secondary?:boolean
}) {
  const [error,setError] = useState('')
  const [pending,start] = useTransition()
  return <form className={compact ? 'task-inline-form' : 'auth-form task-form'} action={saveTaskWithoutJs} onSubmit={event => {
    event.preventDefault()
    if (pending) return
    const fields = new FormData(event.currentTarget)
    setError('')
    start(async () => setError(await saveTask(fields)))
  }}>
    <input type="hidden" name="operation" value={operation}/>
    <input type="hidden" name="workspace" value={workspace}/>
    {item && <input type="hidden" name="id" value={item}/>}
    {Object.entries(values ?? {}).map(([name,value]) => <input key={name} type="hidden" name={name} value={value}/>)}
    {children}
    {error && <p role="alert">{error}</p>}
    <div><button className={secondary ? 'button' : 'button social-button-primary'} disabled={pending}>
      {pending ? 'Saving…' : label}
    </button></div>
  </form>
}

export function TaskUpload({ workspace, id }: { workspace:string; id:string }) {
  const [error,setError] = useState('')
  const [pending,start] = useTransition()
  const input = useRef<HTMLInputElement>(null)
  const router = useRouter()
  return <form className="auth-form task-form" onSubmit={event => {
    event.preventDefault()
    const file = input.current?.files?.[0]
    if (!file || pending) return
    if (!taskFileTypes.some(type => type===file.type) || file.size<1 || file.size>taskFileLimit) {
      setError('Choose a supported image, PDF or MP4 up to 20 MB.')
      return
    }
    setError('')
    start(async () => {
      const reservation = await changeTaskAttachment(workspace,id,'reserve',{ name:file.name,mime:file.type,size:file.size })
      if ('error' in reservation) { setError(reservation.error ?? 'Unable to reserve the upload.'); return }
      const entry = reservation.attachment
      const bucket = createSupabaseBrowserClient().storage.from(assetBucket)
      try {
        const { error:uploadError } = await bucket.upload(entry.object_path,file,{ contentType:file.type,upsert:false })
        if (uploadError) throw new Error('The file could not be uploaded.')
        const confirmation = await changeTaskAttachment(workspace,id,'confirm',{ id:entry.id })
        if ('error' in confirmation) throw new Error(confirmation.error)
        if (input.current) input.current.value = ''
        router.refresh()
      } catch (failure) {
        await bucket.remove([entry.object_path])
        await changeTaskAttachment(workspace,id,'cancel',{ id:entry.id })
        setError(failure instanceof Error ? failure.message : 'The attachment could not be saved.')
      }
    })
  }}>
    <label>File (up to 20 MB)<input ref={input} type="file" accept={taskFileTypes.join(',')} required disabled={pending}/></label>
    {error && <p role="alert">{error}</p>}
    <div><button className="button" disabled={pending}>{pending ? 'Uploading…' : 'Attach file'}</button></div>
  </form>
}
