'use client'

import { useEffect, useState } from 'react'

type ActivityItem = {
  id: string
  stepName: string
  status: string
  kind?: string
}

type InvoiceRow = {
  id: number
  xblnr: string | null
  lifnr: string | null
  ebeln: string | null
  invoice_date: string | null
  amount: number | null
  currency: string | null
  po_or_nonpo: string | null
  match_result: string | null
  risk_flags: string | null
  verdict: string | null
  approver: string | null
  processed_at: string | null
}


export default function InvoicesPage() {
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState('')
  const [workflowStatus, setWorkflowStatus] = useState('')
  const [workflowRunId, setWorkflowRunId] = useState('')
  const [activities, setActivities] = useState<ActivityItem[]>([])
  const [invoices, setInvoices] = useState<InvoiceRow[]>([])
  const [loadingInvoices, setLoadingInvoices] = useState(true)  
  const [invoiceError, setInvoiceError] = useState('')

  const loadInvoices = async () => {
    try {
      setLoadingInvoices(true)
      setInvoiceError('')

      const response = await fetch(
        'http://localhost:8001/api/ap/invoices'
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Failed to load invoices'
        )
      }

      setInvoices(data.invoices ?? [])
    } catch (error) {
      console.error('Failed to load invoices:', error)

      setInvoiceError(
        error instanceof Error
          ? error.message
          : 'Failed to load invoices'
      )
    } finally {
      setLoadingInvoices(false)
    }
  }

  const handleUpload = async () => {
    if (!file) {
      setMessage('Please select a PDF invoice first.')
      return
    }

    setUploading(true)
    setMessage('')
    setActivities([])
    setWorkflowStatus('Starting...')
    setWorkflowRunId('')

    try {
      const formData = new FormData()
      formData.append('file', file)

      const response = await fetch(
        'http://localhost:8001/api/ap/upload-invoice-stream',
        {
          method: 'POST',
          body: formData,
        }
      )

      if (!response.ok || !response.body) {
        throw new Error('Failed to start workflow')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()

      let buffer = ''

      while (true) {
        const { value, done } = await reader.read()

        if (done) break

        buffer += decoder.decode(value, { stream: true })

        const chunks = buffer.split('\n\n')
        buffer = chunks.pop() ?? ''

        for (const chunk of chunks) {
          const lines = chunk.split('\n')

          let eventType = ''
          let dataText = ''

          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventType = line.replace('event:', '').trim()
            }

            if (line.startsWith('data:')) {
              dataText += line.replace('data:', '').trim()
            }
          }

          if (!eventType || !dataText) continue

          try {
            const parsed = JSON.parse(dataText)

            if (eventType === 'workflow-run') {
              const content = parsed.content

              if (content?.workflowRunId) {
                setWorkflowRunId(content.workflowRunId)
              }

              if (content?.status) {
                setWorkflowStatus(content.status)
              }
            }

            if (eventType === 'activity-run') {
              const content = parsed.content

              const activityId =
                content.activityRunId ??
                `${content.stepId}-${content.status}`

              setActivities((current) => {
                const existingIndex = current.findIndex(
                  (item) => item.id === activityId
                )

                const updatedItem: ActivityItem = {
                  id: activityId,
                  stepName:
                    content.stepName ??
                    content.stepId ??
                    'Workflow Step',
                  status: content.status ?? 'unknown',
                  kind: content.kind,
                }

                if (existingIndex >= 0) {
                  const copy = [...current]
                  copy[existingIndex] = updatedItem
                  return copy
                }

                return [...current, updatedItem]
              })
            }

            if (eventType === 'result') {
              setWorkflowStatus('completed')
              setMessage('Workflow completed successfully.')

              await loadInvoices()
            }

            if (eventType === 'error') {
              setWorkflowStatus('failed')
              setMessage(
                parsed.error ??
                  parsed.message ??
                  'Workflow failed.'
              )
            }
          } catch (error) {
            console.error(
              'Failed to parse Supervity event',
              error
            )
          }
        }
      }
    } catch (error) {
      setWorkflowStatus('failed')

      setMessage(
        error instanceof Error
          ? error.message
          : 'Something went wrong'
      )
    } finally {
      setUploading(false)
    }
  }

  const statusLabel = (status: string) => {
    const upper = status.toUpperCase()

    if (upper === 'COMPLETED') return '✓'
    if (upper === 'RUNNING') return '●'
    if (upper === 'FAILED') return '✕'

    return '○'
  }

  return (
    <main className='p-8'>
      <div>
        <h1 className='text-3xl font-semibold'>
          Invoices
        </h1>

        <p className='mt-2 text-muted-foreground'>
          Upload and monitor invoices processed by the AP AI operation.
        </p>
      </div>

      <div className='mt-8 grid gap-6 lg:grid-cols-2'>
        <div className='rounded-xl border bg-white p-6 shadow-sm'>
          <h2 className='text-lg font-semibold'>
            Upload Invoice
          </h2>

          <p className='mt-1 text-sm text-muted-foreground'>
            Upload a PDF invoice to send it into the Supervity AP orchestration.
          </p>

          <div className='mt-5'>
            <input
              type='file'
              accept='application/pdf'
              onChange={(event) => {
                const selectedFile =
                  event.target.files?.[0] ?? null

                setFile(selectedFile)
                setMessage('')
              }}
              className='block w-full text-sm'
            />
          </div>

          {file && (
            <div className='mt-4 rounded-lg bg-gray-50 p-3 text-sm'>
              Selected:
              <span className='ml-2 font-medium'>
                {file.name}
              </span>
            </div>
          )}

          <button
            type='button'
            onClick={handleUpload}
            disabled={!file || uploading}
            className='mt-5 rounded-lg bg-indigo-950 px-5 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50'
          >
            {uploading
              ? 'Processing...'
              : 'Submit & Process'}
          </button>

          {message && (
            <p className='mt-4 text-sm'>
              {message}
            </p>
          )}
        </div>

        <div className='rounded-xl border bg-white p-6 shadow-sm'>
          <div className='flex items-center justify-between'>
            <div>
              <h2 className='text-lg font-semibold'>
                Live Agent Activity
              </h2>

              <p className='mt-1 text-sm text-muted-foreground'>
                Live execution updates from Supervity Auto.
              </p>
            </div>

            {workflowStatus && (
              <span className='rounded-full bg-gray-100 px-3 py-1 text-xs font-medium uppercase'>
                {workflowStatus}
              </span>
            )}
          </div>

          {workflowRunId && (
            <div className='mt-4 rounded-lg bg-gray-50 p-3'>
              <p className='text-xs text-muted-foreground'>
                Workflow Run ID
              </p>

              <p className='mt-1 break-all text-sm font-medium'>
                {workflowRunId}
              </p>
            </div>
          )}

          <div className='mt-5 space-y-3'>
            {activities.length === 0 ? (
              <p className='text-sm text-muted-foreground'>
                Upload an invoice to view live agent activity.
              </p>
            ) : (
              activities.map((activity) => (
                <div
                  key={activity.id}
                  className='flex items-center justify-between rounded-lg border p-3'
                >
                  <div className='flex items-center gap-3'>
                    <span className='w-5 text-center font-semibold'>
                      {statusLabel(activity.status)}
                    </span>

                    <div>
                      <p className='text-sm font-medium'>
                        {activity.stepName}
                      </p>

                      {activity.kind && (
                        <p className='text-xs text-muted-foreground'>
                          {activity.kind}
                        </p>
                      )}
                    </div>
                  </div>

                  <span className='text-xs font-medium uppercase text-muted-foreground'>
                    {activity.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className='mt-8 rounded-xl border bg-white p-6 shadow-sm'>
        <div className='flex items-center justify-between'>
          <div>
            <h2 className='text-lg font-semibold'>
              Recent Invoices
            </h2>

            <p className='mt-1 text-sm text-muted-foreground'>
              Live records from the Supabase invoices_log table.
            </p>
          </div>

          <button
            type='button'
            onClick={loadInvoices}
            className='rounded-lg border px-4 py-2 text-sm font-medium hover:bg-gray-50'
          >
            Refresh
          </button>
        </div>

        <div className='mt-5 overflow-x-auto'>
          {loadingInvoices ? (
            <p className='text-sm text-muted-foreground'>
              Loading invoices...
            </p>
          ) : invoices.length === 0 ? (
            <p className='text-sm text-muted-foreground'>
              No processed invoices found.
            </p>
          ) : (
            <table className='w-full min-w-[1000px] text-sm'>
              <thead>
                <tr className='border-b text-left text-muted-foreground'>
                  <th className='px-3 py-3'>Invoice</th>
                  <th className='px-3 py-3'>LIFNR</th>
                  <th className='px-3 py-3'>PO</th>
                  <th className='px-3 py-3'>Amount</th>
                  <th className='px-3 py-3'>Type</th>
                  <th className='px-3 py-3'>Match</th>
                  <th className='px-3 py-3'>Risk</th>
                  <th className='px-3 py-3'>Verdict</th>
                  <th className='px-3 py-3'>Processed</th>
                </tr>
              </thead>

              <tbody>
                {invoices.map((invoice) => (
                  <tr
                    key={invoice.id}
                    className='border-b last:border-b-0'
                  >
                    <td className='px-3 py-4 font-medium'>
                      {invoice.xblnr ?? 'N/A'}
                    </td>

                    <td className='px-3 py-4'>
                      {invoice.lifnr ?? (
                        <span className='text-amber-600'>
                          Unresolved
                        </span>
                      )}
                    </td>

                    <td className='px-3 py-4'>
                      {invoice.ebeln ?? '—'}
                    </td>

                    <td className='px-3 py-4'>
                      {invoice.currency ?? ''}{' '}
                      {invoice.amount != null
                        ? Number(invoice.amount).toLocaleString()
                        : 'N/A'}
                    </td>

                    <td className='px-3 py-4'>
                      {invoice.po_or_nonpo ?? 'N/A'}
                    </td>

                    <td className='px-3 py-4'>
                      {invoice.match_result ?? '—'}
                    </td>

                    <td className='px-3 py-4'>
                      {invoice.risk_flags ?? '—'}
                    </td>

                    <td className='px-3 py-4'>
                      {invoice.verdict ?? 'Processing'}
                    </td>

                    <td className='px-3 py-4 text-muted-foreground'>
                      {invoice.processed_at
                        ? new Date(
                            invoice.processed_at
                          ).toLocaleString()
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </main>
  )
}