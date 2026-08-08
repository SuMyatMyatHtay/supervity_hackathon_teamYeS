'use client'

import { useEffect, useState } from 'react'

type Policy = {
  exception_type: string
  action: string | null
  updated_by: string | null
  updated_ts: string | null
  status: string | null
  created_by: string | null
  description: string | null
  merged_into: string | null
}

export default function PoliciesPage() {
  const [policies, setPolicies] = useState<Policy[]>([])
  const [loading, setLoading] = useState(true)
  const [savingPolicy, setSavingPolicy] = useState<string | null>(null)
  const [message, setMessage] = useState('')

  const loadPolicies = async () => {
    try {
      setLoading(true)
      setMessage('')

      const response = await fetch(
        'http://localhost:8001/api/ap/policies'
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Failed to load policies'
        )
      }

      setPolicies(data.policies ?? [])
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Failed to load policies'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadPolicies()
  }, [])

  const updatePolicy = async (
    exceptionType: string,
    action: 'ESCALATE_HUMAN' | 'AUTO_REJECT'
  ) => {
    try {
      setSavingPolicy(exceptionType)
      setMessage('')

      const response = await fetch(
        `http://localhost:8001/api/ap/policies/${encodeURIComponent(
          exceptionType
        )}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            action,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail || 'Policy update failed'
        )
      }

      setPolicies((current) =>
        current.map((policy) =>
          policy.exception_type === exceptionType
            ? {
                ...policy,
                action,
                updated_by: 'Command Center',
                updated_ts: new Date().toISOString(),
              }
            : policy
        )
      )

      setMessage(
        `${exceptionType} updated to ${
          action === 'ESCALATE_HUMAN'
            ? 'Human Review'
            : 'Auto Reject'
        }.`
      )
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Policy update failed'
      )
    } finally {
      setSavingPolicy(null)
    }
  }

  const prettyName = (value: string) => {
    return value
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/\b\w/g, (letter) =>
        letter.toUpperCase()
      )
  }

  return (
    <main className='p-8'>
      <div>
        <h1 className='text-3xl font-semibold'>
          AI Policies
        </h1>

        <p className='mt-2 text-muted-foreground'>
          Configure live AP governance rules without changing code.
        </p>
      </div>

      {message && (
        <div className='mt-6 rounded-lg border bg-white p-4 text-sm'>
          {message}
        </div>
      )}

      <div className='mt-8 space-y-5'>
        {loading ? (
          <p className='text-sm text-muted-foreground'>
            Loading policies...
          </p>
        ) : policies.length === 0 ? (
          <p className='text-sm text-muted-foreground'>
            No policies found.
          </p>
        ) : (
          policies.map((policy) => (
            <div
              key={policy.exception_type}
              className='rounded-xl border bg-white p-6 shadow-sm'
            >
              <div className='flex items-start justify-between gap-6'>
                <div>
                  <div className='flex items-center gap-3'>
                    <h2 className='text-lg font-semibold'>
                      {prettyName(policy.exception_type)}
                    </h2>

                    {policy.status && (
                      <span className='rounded-full bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700'>
                        {policy.status.toUpperCase()}
                      </span>
                    )}
                  </div>

                  {policy.description && (
                    <p className='mt-2 max-w-2xl text-sm text-muted-foreground'>
                      {policy.description}
                    </p>
                  )}

                  <div className='mt-3 flex gap-4 text-xs text-muted-foreground'>
                    {policy.updated_by && (
                      <span>
                        Updated by: {policy.updated_by}
                      </span>
                    )}

                    {policy.updated_ts && (
                      <span>
                        {new Date(
                          policy.updated_ts
                        ).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>

                <span
                  className={
                    policy.action?.toUpperCase() === 'AUTO_REJECT'
                      ? 'rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700'
                      : policy.action?.toUpperCase() === 'ESCALATE_HUMAN'
                      ? 'rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-700'
                      : 'rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600'
                  }
                >
                  {policy.action?.toUpperCase() === 'ESCALATE_HUMAN'
                    ? 'HUMAN REVIEW'
                    : policy.action?.toUpperCase() === 'AUTO_REJECT'
                    ? 'AUTO REJECT'
                    : policy.action ?? 'NOT CONFIGURED'}
              </span>
              </div>

              <div className='mt-6 flex gap-3'>
                <button
                  type='button'
                  disabled={savingPolicy === policy.exception_type}
                  onClick={() =>
                    updatePolicy(
                      policy.exception_type,
                      'ESCALATE_HUMAN'
                    )
                  }
                  className={
                    policy.action?.toUpperCase() === 'ESCALATE_HUMAN'
                      ? 'rounded-lg bg-indigo-950 px-5 py-2.5 text-sm font-semibold text-white shadow-sm'
                      : 'rounded-lg border border-gray-200 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50'
                  }
                >
                  {policy.action?.toUpperCase() === 'ESCALATE_HUMAN'
                    ? '✓ Human Review'
                    : 'Human Review'}
                </button>

                <button
                  type='button'
                  disabled={savingPolicy === policy.exception_type}
                  onClick={() =>
                    updatePolicy(
                      policy.exception_type,
                      'AUTO_REJECT'
                    )
                  }
                  className={
                    policy.action?.toUpperCase() === 'AUTO_REJECT'
                      ? 'rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm'
                      : 'rounded-lg border border-gray-200 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50'
                  }
                >
                  {policy.action?.toUpperCase() === 'AUTO_REJECT'
                    ? '✓ Auto Reject'
                    : 'Auto Reject'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </main>
  )
}