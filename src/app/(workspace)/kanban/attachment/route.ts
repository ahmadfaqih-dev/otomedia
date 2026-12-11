import { NextResponse } from 'next/server'
import { uuid } from '@/lib/social-plan'
import { taskContext } from '@/lib/tasks/data'
import { assetBucket } from '@/lib/tasks/model'

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const workspace = params.get('workspace') ?? ''
  const file = params.get('file') ?? ''
  if (!uuid.test(workspace) || !uuid.test(file)) return new Response('Attachment unavailable.',{ status:404 })
  const context = await taskContext(workspace)
  if (!context) return new Response('Attachment unavailable.',{ status:404 })
  const { data:attachment,error } = await context.client.from('attachments').select('object_path,file_name')
    .eq('workspace_id',workspace).eq('id',file).not('task_id','is',null).eq('upload_pending',false).is('deleted_at',null).maybeSingle()
  if (error || !attachment) return new Response('Attachment unavailable.',{ status:404 })
  const signed = await context.client.storage.from(assetBucket).createSignedUrl(attachment.object_path,60,{ download:attachment.file_name })
  if (signed.error || !signed.data) return new Response('Attachment unavailable.',{ status:404 })
  const response = NextResponse.redirect(signed.data.signedUrl)
  response.headers.set('Cache-Control','private, no-store')
  return response
}
