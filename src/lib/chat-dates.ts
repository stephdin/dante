import type { ChatSummaryResponse } from "dante-server/contract"

const DAY = 24 * 60 * 60 * 1000

export type ConversationGroup = {
  label: string
  chats: ChatSummaryResponse[]
}

const weekdayFormatter = new Intl.DateTimeFormat("de-DE", { weekday: "long" })
const dateFormatter = new Intl.DateTimeFormat("de-DE", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
})

// The list arrives newest first, so consecutive runs of the same day make up
// the groups.
export function groupByDate(
  conversations: ChatSummaryResponse[]
): ConversationGroup[] {
  const groups: ConversationGroup[] = []
  for (const chat of conversations) {
    const daysAgo = daysAgoOf(chat.updatedAt)
    const label = dayLabel(daysAgo, new Date(chat.updatedAt))
    const last = groups.at(-1)
    if (last?.label === label) last.chats.push(chat)
    else groups.push({ label, chats: [chat] })
  }
  return groups
}

export function daysAgoOf(isoDate: string) {
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const date = new Date(isoDate)
  date.setHours(0, 0, 0, 0)
  // Rounded, so 23/25-hour days around a DST change still count as one day.
  return Math.round((startOfToday - date.getTime()) / DAY)
}

function dayLabel(daysAgo: number, date: Date) {
  if (daysAgo <= 0) return "Heute"
  if (daysAgo === 1) return "Gestern"
  if (daysAgo <= 7) return weekdayFormatter.format(date)
  return dateFormatter.format(date)
}

const relativeFormatter = new Intl.RelativeTimeFormat("de-DE", {
  numeric: "auto",
})

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * DAY],
  ["month", 30 * DAY],
  ["week", 7 * DAY],
  ["day", DAY],
  ["hour", 60 * 60 * 1000],
  ["minute", 60 * 1000],
]

const timeFormatter = new Intl.DateTimeFormat("de-DE", {
  hour: "2-digit",
  minute: "2-digit",
})

// Recent chats read better as "vor 5 Minuten"; older ones just show the time,
// since the group header already gives the date.
export function chatTimestamp(isoDate: string) {
  return daysAgoOf(isoDate) <= 7
    ? relativeTime(isoDate)
    : timeFormatter.format(new Date(isoDate))
}

export function relativeTime(isoDate: string) {
  const diff = new Date(isoDate).getTime() - Date.now()
  for (const [unit, ms] of UNITS) {
    if (Math.abs(diff) >= ms) {
      return relativeFormatter.format(Math.round(diff / ms), unit)
    }
  }
  return relativeFormatter.format(Math.round(diff / 1000), "second")
}
