/// <reference types="node" />
import assert from "node:assert/strict"
import { test } from "node:test"
import type { ChatSummaryResponse } from "dante-server/contract"
import { chatTimestamp, daysAgoOf, groupByDate } from "./chat-dates.ts"

const chat = (id: string, date: Date): ChatSummaryResponse => ({
  id,
  title: id,
  updatedAt: date.toISOString(),
  running: false,
})

const localNoon = (daysAgo: number) => {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() - daysAgo)
  return date
}

test("daysAgoOf counts calendar days", () => {
  assert.equal(daysAgoOf(localNoon(0).toISOString()), 0)
  assert.equal(daysAgoOf(localNoon(1).toISOString()), 1)
  assert.equal(daysAgoOf(localNoon(6).toISOString()), 6)
})

test("groupByDate keeps order and labels days", () => {
  const groups = groupByDate([
    chat("today-1", localNoon(0)),
    chat("today-2", localNoon(0)),
    chat("yesterday", localNoon(1)),
  ])
  assert.deepEqual(
    groups.map((group) => group.label),
    ["Heute", "Gestern"]
  )
  assert.deepEqual(
    groups[0]?.chats.map((item) => item.id),
    ["today-1", "today-2"]
  )
})

test("chatTimestamp shows relative time recently and clock time later", () => {
  const minutesAgo = new Date(Date.now() - 5 * 60 * 1000)
  assert.match(chatTimestamp(minutesAgo.toISOString()), /vor 5 Minuten/)
  const old = localNoon(10)
  assert.match(chatTimestamp(old.toISOString()), /^\d{2}:\d{2}$/)
})
