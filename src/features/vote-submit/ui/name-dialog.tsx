'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/shared/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog'
import { FieldError } from '@/shared/ui/field-error'
import { Input } from '@/shared/ui/input'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultName: string
  serverError?: string
  /** 에러 문구를 돌려주면 창을 닫지 않고 표시 */
  onConfirm: (name: string) => void | Promise<string | undefined>
  /** 이름이 이미 쓰일 때 그 투표를 이 브라우저로 이어받기. 에러 문구를 돌려주면 표시 */
  onClaim?: () => Promise<string | undefined>
}

export function NameDialog({ open, onOpenChange, defaultName, serverError, onConfirm, onClaim }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* 열 때마다 입력값·에러 초기화 */}
        {open && <NameForm defaultName={defaultName} serverError={serverError} onConfirm={onConfirm} onClaim={onClaim} />}
      </DialogContent>
    </Dialog>
  )
}

function NameForm({ defaultName, serverError, onConfirm, onClaim }: Omit<Props, 'open' | 'onOpenChange'>) {
  const [name, setName] = useState(defaultName)
  const [error, setError] = useState(serverError)
  // 이어받기는 겹친 그 이름 그대로일 때만
  const [claimable, setClaimable] = useState(!!onClaim)
  const [pending, startTransition] = useTransition()
  return (
    <form
      noValidate
      className="flex flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        // voterNameSchema와 같은 규칙. 투표 페이지 번들에서 zod를 빼려고 직접 검사 (서버에서 zod로 재검증)
        const trimmed = name.trim()
        if (!trimmed) return setError('이름을 입력해 주세요')
        if (trimmed.length > 20) return setError('20자 이내로 입력해 주세요')
        startTransition(async () => {
          const err = await onConfirm(trimmed)
          if (err) setError(err)
        })
      }}
    >
      <DialogHeader>
        <DialogTitle>이름을 알려주세요</DialogTitle>
        <DialogDescription>모임장이 알아볼 수 있는 이름으로 적어 주세요. 다른 참여자에게도 이 이름으로 보여요.</DialogDescription>
      </DialogHeader>
      <div className="mt-4 flex flex-col gap-2">
        <Input
          autoFocus
          className="text-input-safe"
          aria-label="이름"
          placeholder="예: 홍길동, 마케팅팀 김철수"
          aria-invalid={!!error}
          aria-describedby={error ? 'voter-name-error' : undefined}
          maxLength={20}
          autoComplete="nickname"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setError(undefined)
            setClaimable(false)
          }}
        />
        <FieldError id="voter-name-error" message={error} />
      </div>
      {claimable && onClaim && (
        <div className="mt-4 flex flex-col gap-2 rounded-lg bg-gray-50 p-3">
          <p className="text-caption text-gray-600">
            다른 브라우저에서 이 이름으로 투표했다면, 지금 고른 날짜로 이어서 수정할 수 있어요.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const err = await onClaim()
                if (err) setError(err)
              })
            }
          >
            제가 투표했어요 · 이어서 수정
          </Button>
        </div>
      )}
      <DialogFooter>
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? '저장 중…' : '확인'}
        </Button>
      </DialogFooter>
    </form>
  )
}
