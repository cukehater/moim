'use client'

import { Check, Link2, Share2 } from 'lucide-react'
import { type ComponentProps, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from './button'

type Props = {
  path: string
  className?: string
  variant?: ComponentProps<typeof Button>['variant']
  /** 주면 '공유하기': OS 공유창(navigator.share)을 띄우고, 지원 안 하면 링크 복사 */
  shareTitle?: string
}

export function CopyLinkButton({ path, className, variant, shareTitle }: Props) {
  const [copied, setCopied] = useState(false)
  // 복사했다는 표시는 토스트 대신 버튼 자리에서 잠깐만
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(t)
  }, [copied])

  const copy = async () => {
    const url = new URL(path, location.origin).href
    if (shareTitle && navigator.share) {
      try {
        await navigator.share({ title: shareTitle, url })
        return
      } catch (e) {
        // 사용자가 공유창을 닫은 건 실패가 아님. 그 외 실패는 복사로 대체
        if (e instanceof DOMException && e.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      toast.error('복사하지 못했어요. 주소창의 링크를 직접 복사해 주세요')
    }
  }
  return (
    <Button type="button" variant={variant} onClick={copy} className={className}>
      {/* key로 바뀔 때마다 아이콘이 톡 튀어나옴 */}
      <span key={String(copied)} className="flex items-center gap-1.5 animate-in fade-in zoom-in-90 duration-200">
        {copied ? <Check strokeWidth={3} aria-hidden /> : shareTitle ? <Share2 aria-hidden /> : <Link2 aria-hidden />}
        {copied ? '복사했어요' : shareTitle ? '공유하기' : '링크 복사'}
      </span>
    </Button>
  )
}
