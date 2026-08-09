'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { CardWatermark } from '@/components/ui/card-watermark'
import { Icons } from '@/components/ui/icons'
import { InsightCard, type Insight } from '@/components/ai/insights/InsightCard'
import { PatternCluster, type Pattern } from '@/components/ai/insights/PatternCluster'
import { ActionCard, type ActionItem } from '@/components/ai/insights/ActionCard'

// ============================================================================
// Demo Data — Replace with your own API integration
// ============================================================================

const DEMO_INSIGHTS: Insight[] = [
  {
    id: 'demo-insight-001',
    type: 'pattern',
    severity: 'info',
    title: 'Peak Usage Pattern Detected',
    description: 'Most user activity occurs between 9 AM and 11 AM on weekdays. Tuesday shows 23% higher engagement than other days.',
    data: { peak_hours: '9:00 - 11:00', peak_day: 'Tuesday', avg_daily_sessions: 156, tuesday_increase: '23%' },
    suggested_action: 'Schedule system maintenance outside peak hours (before 8 AM or after 6 PM)',
    action_type: 'schedule_maintenance',
    confidence: 0.92,
    created_at: new Date(Date.now() - 2 * 3600000).toISOString(),
    is_demo: true,
  },
  {
    id: 'demo-insight-002',
    type: 'anomaly',
    severity: 'warning',
    title: 'Unusual API Activity Spike',
    description: 'API requests spiked 340% at 3:15 AM, significantly outside normal usage patterns. Source traced to 3 IP addresses.',
    data: { spike_time: '03:15 AM', normal_avg_requests: 45, spike_requests: 198, increase_percent: '340%', source_ips: 3 },
    suggested_action: 'Review API access logs and verify source IP addresses',
    action_type: 'investigate',
    confidence: 0.95,
    created_at: new Date(Date.now() - 6 * 3600000).toISOString(),
    is_demo: true,
  },
  {
    id: 'demo-insight-003',
    type: 'recommendation',
    severity: 'info',
    title: 'Policy Optimization Opportunity',
    description: '23 transactions were manually reviewed that match the Auto-Approve Low Value policy criteria. Creating a supporting policy could save ~3.5 hours per week.',
    data: { manual_reviews: 23, matching_criteria: 'amount < $50, status = pending', potential_savings_hours: 3.5 },
    suggested_action: 'Create a complementary policy for amounts under $50',
    action_type: 'create_policy',
    confidence: 0.88,
    created_at: new Date(Date.now() - 12 * 3600000).toISOString(),
    is_demo: true,
  },
  {
    id: 'demo-insight-004',
    type: 'anomaly',
    severity: 'warning',
    title: 'Duplicate Transaction Detected',
    description: 'Two transactions with identical amounts, timestamps, and vendor details submitted within 2 seconds. Potential duplicate entry.',
    data: { transaction_1_id: 'TXN-2024-001234', transaction_2_id: 'TXN-2024-001235', amount: 4750.0, vendor: 'TechSupply Inc', time_difference_seconds: 1.8 },
    suggested_action: 'Review and potentially void duplicate transaction',
    action_type: 'review_duplicate',
    confidence: 0.97,
    created_at: new Date(Date.now() - 30 * 60000).toISOString(),
    is_demo: true,
  },
]

const DEMO_PATTERNS: Pattern[] = [
  { name: 'Peak Business Hours', frequency: 'daily', confidence: 0.92, sample_size: 2500, description: 'Activity peaks between 9-11 AM and 2-4 PM on weekdays', is_demo: true },
  { name: 'Weekend Activity Drop', frequency: 'weekly', confidence: 0.96, sample_size: 8400, description: 'Weekend activity drops to 12% of weekday average', is_demo: true },
  { name: 'Month-End Surge', frequency: 'monthly', confidence: 0.89, sample_size: 15000, description: 'Last 3 days of month show 45% higher transaction volume', is_demo: true },
  { name: 'Vendor Preference Clustering', frequency: 'ongoing', confidence: 0.78, sample_size: 1200, description: 'Top 5 vendors account for 67% of all transactions', is_demo: true },
]

const DEMO_ACTIONS: ActionItem[] = [
  { title: 'Create policy for sub-$50 auto-approval', priority: 'high', estimated_impact: 'Save 3.5 hours/week', action_type: 'create_policy', action_config: { template: 'auto_approve', threshold: 50 }, is_demo: true },
  { title: 'Investigate 3 AM API spike', priority: 'high', estimated_impact: 'Security improvement', action_type: 'investigate', action_config: { log_type: 'api_access', time_range: '02:00-04:00' }, is_demo: true },
  { title: 'Review duplicate transaction pair', priority: 'critical', estimated_impact: 'Prevent $4,750 overpayment', action_type: 'review_transaction', action_config: { transaction_ids: ['TXN-2024-001234', 'TXN-2024-001235'] }, is_demo: true },
]

interface _InsightsResponse {
  insights: Insight[]
  patterns: Pattern[]
  actions: ActionItem[]
}

// Tab configuration
interface Tab {
  id: string
  label: string
  icon: React.ElementType
}

const tabs: Tab[] = [
  { id: 'summary', label: 'Summary', icon: Icons.activity },
  { id: 'patterns', label: 'Patterns', icon: Icons.layers },
  { id: 'actions', label: 'Actions', icon: Icons.zap },
]

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.1 },
  },
}

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
}

type GeneratedInsight = {
  title: string
  category: string
  severity: string
  confidence: number
  summary: string
  evidence: string
  recommendation: string

  // optional metrics because different insights have different fields
  [key: string]: string | number | null | undefined
}

type InsightResponse = {
  success: boolean
  period: string
  count: number
  generated_at?: string
  records_analyzed?: number
  insights: GeneratedInsight[]
}

type Period = string


export default function AIInsightsPage() {
  const [period, setPeriod] =
    useState<Period>('7d')

  const [insights, setInsights] =
    useState<GeneratedInsight[]>([])

  const [recordsAnalyzed, setRecordsAnalyzed] =
    useState<number | null>(null)

  const [generatedAt, setGeneratedAt] =
    useState<string | null>(null)

  const [loading, setLoading] =
    useState(false)

  const [error, setError] =
    useState('')

  const generateInsight = async () => {
    try {
      setLoading(true)
      setError('')

      const response = await fetch(
        'http://localhost:8001/api/ap/insights',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            period,
          }),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          data.detail ||
          'Failed to generate insight'
        )
      }

      const result: InsightResponse =
        data.insight ?? data

      const insightArray = result.insights ?? []

      setInsights(insightArray)
      setRecordsAnalyzed(
        result.records_analyzed ?? null
      )
      setGeneratedAt(
        result.generated_at ?? null
      )

    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : 'Failed to generate insight'
      )
    } finally {
      setLoading(false)
    }
  }

  const severityClass = (
    severity: string
  ) => {
    switch (severity?.toUpperCase()) {
      case 'CRITICAL':
      case 'HIGH':
        return 'bg-red-100 text-red-700'

      case 'WARNING':
      case 'MEDIUM':
        return 'bg-amber-100 text-amber-700'

      case 'LOW':
      case 'INFO':
        return 'bg-green-100 text-green-700'

      default:
        return 'bg-gray-100 text-gray-700'
    }
  }

  return (
  <main className='p-8'>
    <div>
      <h1 className='text-3xl font-semibold'>
        AI Insights
      </h1>

      <p className='mt-2 text-muted-foreground'>
        Generate operational insights from recent AP activity.
      </p>
    </div>

    <div className='mt-8 rounded-xl border bg-white p-6 shadow-sm'>
      <div className='flex flex-wrap items-end gap-4'>

        <div className='flex-1 min-w-[220px]'>
          <label className='mb-2 block text-sm font-medium'>
            Analysis Period
          </label>

          <input
            type='text'
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            placeholder='e.g. 7d, 12h, 30m'
            className='w-full rounded-lg border px-3 py-2'
          />

          <p className='mt-2 text-xs text-muted-foreground'>
            Enter a number followed by d, h or m.
            Example: 7d, 12h, 30m.
          </p>
        </div>

        <Button
          onClick={generateInsight}
          disabled={loading || !period}
        >
          {loading ? 'Generating...' : 'Generate Insights'}
        </Button>

      </div>
    </div>

    {error && (
      <div className='mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700'>
        {error}
      </div>
    )}

    {insights.length > 0 && (
      <div className='mt-8 rounded-xl border bg-white p-5 shadow-sm'>
        <div className='flex flex-wrap items-center gap-6'>
          <div>
            <p className='text-xs text-muted-foreground'>
              Records Analyzed
            </p>
            <p className='mt-1 text-2xl font-semibold'>
              {recordsAnalyzed ?? '—'}
            </p>
          </div>

          <div>
            <p className='text-xs text-muted-foreground'>
              Insights Generated
            </p>
            <p className='mt-1 text-2xl font-semibold'>
              {insights.length}
            </p>
          </div>

          {generatedAt && (
            <div>
              <p className='text-xs text-muted-foreground'>
                Generated At
              </p>
              <p className='mt-1 text-sm font-medium'>
                {new Date(generatedAt).toLocaleString()}
              </p>
            </div>
          )}
        </div>
      </div>
    )}

    {insights.length > 0 && (
      <div className='mt-8 space-y-4'>
        {insights.map((insight, index) => (
          <div
            key={index}
            className='rounded-xl border bg-white p-6 shadow-sm'
          >
            <div className='flex items-start justify-between gap-4'>
              <div>
                <p className='text-xs font-medium uppercase tracking-wide text-muted-foreground'>
                  {insight.category || 'AI Insight'}
                </p>

                <h2 className='mt-1 text-lg font-semibold'>
                  {insight.title}
                </h2>
              </div>

              {insight.severity && (
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${severityClass(
                    insight.severity
                  )}`}
                >
                  {insight.severity}
                </span>
              )}
            </div>

            {insight.summary && (
              <p className='mt-4 text-sm text-muted-foreground'>
                {insight.summary}
              </p>
            )}

            {insight.evidence && (
              <div className='mt-4'>
                <p className='text-sm font-medium'>
                  Evidence
                </p>

                <p className='mt-1 text-sm text-muted-foreground'>
                  {insight.evidence}
                </p>
              </div>
            )}

            {insight.recommendation && (
              <div className='mt-4 rounded-lg bg-muted/50 p-4'>
                <p className='text-sm font-medium'>
                  Recommendation
                </p>

                <p className='mt-1 text-sm text-muted-foreground'>
                  {insight.recommendation}
                </p>
              </div>
            )}

            {insight.confidence !== undefined && (
              <p className='mt-4 text-xs text-muted-foreground'>
                Confidence: {Math.round(insight.confidence)}%
              </p>
            )}
          </div>
        ))}
      </div>
    )}
  </main>
)
}

