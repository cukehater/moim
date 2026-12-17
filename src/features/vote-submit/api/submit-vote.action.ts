'use server'

import { and, eq, ne } from 'drizzle-orm'
import { z } from 'zod'
import { getMeetingStatus } from '@/entities/meeting'
import { getMeeting, revalidateMeeting } from '@/entities/meeting/index.server'
import { selectionSchema, voterNameSchema } from '@/entities/vote'
import { db, voteSelections, votes } from '@/shared/db'
import { createId, type ActionResult } from '@/shared/lib'
import { ensureVoterToken } from '@/shared/lib/voter-token'

const NAME_TAKEN = '이미 사용 중인 이름이에요'

export async function submitVote(
  meetingId: string,
  input: { optionIds: string[]; name?: string; claim?: boolean },
): Promise<ActionResult> {
  const meeting = await getMeeting(meetingId)
  if (!meeting) return { ok: false, message: '모임을 찾을 수 없어요' }
  if (getMeetingStatus(meeting, new Date()) !== 'open') {
    revalidateMeeting(meetingId)
    return { ok: false, message: '투표가 마감됐어요' }
  }

  const selection = selectionSchema(meeting.allowMultiple).safeParse(input.optionIds)
  if (!selection.success) return { ok: false, message: selection.error.issues[0].message }
  const optionIds = selection.data
  if (!optionIds.every((id) => meeting.options.some((o) => o.id === id))) {
    // 페이지를 연 사이 운영자가 후보 날짜를 바꾼 경우: 화면을 갱신해 지워진 날짜를 걷어냄
    revalidateMeeting(meetingId)
    return { ok: false, message: '후보 날짜가 바뀌었어요. 다시 골라 주세요' }
  }

  let name: string | undefined
  if (!meeting.isAnonymous) {
    const parsed = voterNameSchema.safeParse(input.name ?? '')
    if (!parsed.success) return { ok: false, fieldErrors: { name: z.flattenError(parsed.error).formErrors } }
    name = parsed.data
  }

  const token = await ensureVoterToken()
  const [existing] = await db
    .select({ id: votes.id })
    .from(votes)
    .where(and(eq(votes.meetingId, meetingId), eq(votes.voterToken, token)))

  let claimedId: string | undefined
  if (name) {
    const [taken] = await db
      .select({ id: votes.id })
      .from(votes)
      .where(and(eq(votes.meetingId, meetingId), eq(votes.name, name), ne(votes.voterToken, token)))
    // 이어받기: 다른 브라우저에서 같은 이름으로 낸 투표를 이 브라우저로 가져옴. 이 브라우저에 투표가 없을 때만
    // shortcut: 이름만 맞으면 넘어가 사칭은 못 막음. 문제가 되면 PIN 확인 추가
    if (taken && !(input.claim && !existing)) return { ok: false, fieldErrors: { name: [NAME_TAKEN] } }
    claimedId = taken?.id
  }
  const voteId = claimedId ?? existing?.id ?? createId()

  try {
    // neon-http는 대화형 트랜잭션이 없어 batch(단일 트랜잭션)로 upsert → 선택 전량 교체
    const upsert = [
      db
        .insert(votes)
        .values({ id: voteId, meetingId, voterToken: token, name })
        // 익명 모임에서는 기존 이름을 보존 (name 미변경)
        .onConflictDoUpdate({
          target: [votes.meetingId, votes.voterToken],
          set: name ? { name, updatedAt: new Date() } : { updatedAt: new Date() },
        }),
      db.delete(voteSelections).where(eq(voteSelections.voteId, voteId)),
      db.insert(voteSelections).values(optionIds.map((optionId) => ({ voteId, optionId }))),
    ] as const
    // 이어받기면 먼저 그 투표의 주인을 이 브라우저로 바꿔 위 upsert가 그 행을 갱신하게
    await db.batch(
      claimedId ? [db.update(votes).set({ voterToken: token }).where(eq(votes.id, claimedId)), ...upsert] : upsert,
    )
  } catch (e) {
    // 동시 제출로 이름 중복 검사를 통과한 경우
    if (String((e as { cause?: unknown }).cause ?? e).includes('votes_meeting_id_name_unique')) {
      return { ok: false, fieldErrors: { name: [NAME_TAKEN] } }
    }
    // 저장 도중 후보 날짜가 지워지는 등 경합: 에러 화면 대신 다시 시도 안내 (화면도 갱신)
    console.error(e)
    revalidateMeeting(meetingId)
    return { ok: false, message: '투표하지 못했어요. 다시 시도해 주세요' }
  }

  revalidateMeeting(meetingId)
  return { ok: true, data: undefined }
}
