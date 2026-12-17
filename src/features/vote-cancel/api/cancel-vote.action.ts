'use server'

import { and, eq } from 'drizzle-orm'
import { getMeetingStatus } from '@/entities/meeting'
import { getMeeting, revalidateMeeting } from '@/entities/meeting/index.server'
import { db, votes } from '@/shared/db'
import type { ActionResult } from '@/shared/lib'
import { getVoterToken } from '@/shared/lib/voter-token'

export async function cancelVote(meetingId: string): Promise<ActionResult> {
  const meeting = await getMeeting(meetingId)
  if (!meeting) return { ok: false, message: '모임을 찾을 수 없어요' }
  if (getMeetingStatus(meeting, new Date()) !== 'open') {
    revalidateMeeting(meetingId)
    return { ok: false, message: '투표가 마감됐어요' }
  }
  const token = await getVoterToken()
  const deleted = token
    ? await db
        .delete(votes)
        .where(and(eq(votes.meetingId, meetingId), eq(votes.voterToken, token)))
        .returning({ id: votes.id })
    : []
  revalidateMeeting(meetingId)
  // 이미 취소했거나 다른 브라우저가 이어받은 투표: 지운 게 없으니 성공이라 하지 않음 (화면은 위 갱신으로 맞춰짐)
  if (deleted.length === 0) return { ok: false, message: '투표한 기록이 없어요' }
  return { ok: true, data: undefined }
}
