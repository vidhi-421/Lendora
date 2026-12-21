'use client'
import { MessageSquareText } from 'lucide-react'
import { useApp } from '../lib/store'
import { Button } from './ui'

export function AskButton({ prompt, label = 'Ask Lendora about this' }: { prompt: string; label?: string }) {
  const { openAssistant, settings } = useApp()
  if (!settings.assistantEnabled) return null
  return <Button variant="secondary" size="sm" icon={MessageSquareText} onClick={() => openAssistant(prompt)}>{label}</Button>
}
