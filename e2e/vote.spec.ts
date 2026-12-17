import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { deleteOption, getVotes, PREFIX, seedMeeting } from './db'

const voterCookie = (value: string) => ({ name: 'voterToken', value, domain: 'localhost', path: '/' })

test.describe('투표 페이지', () => {
  test('처음 온 사람: 날짜 탭 → 이름 입력 → 투표, 새로고침해도 선택 유지', async ({ page }) => {
    const id = `${PREFIX}vote1`
    await seedMeeting({ id })
    await page.goto(`/m/${id}`)

    await expect(page.getByText('아직 아무도 투표하지 않았어요')).toBeVisible()
    await page.getByRole('checkbox', { name: /1월 9일/ }).click()
    await page.getByRole('textbox', { name: '이름' }).fill('테스터')
    await page.getByRole('button', { name: '확인' }).click()
    await page.getByRole('checkbox', { name: /1월 16일/ }).click()

    await page.getByRole('button', { name: '2개 날짜로 투표하기' }).click()
    const done = page.getByRole('dialog', { name: '투표했어요' })
    await expect(done.getByText('1월 9일 (토)')).toBeVisible()
    await done.getByRole('button', { name: '확인' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // 다시 들어오면 이미 투표했다는 안내
    await page.reload()
    const again = page.getByRole('dialog', { name: '테스터님은 이미 투표했어요' })
    await expect(again.getByText('1월 16일 (토)')).toBeVisible()
    await again.getByRole('button', { name: '수정할래요' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: /1월 9일/ })).toBeChecked()
    await expect(page.getByRole('checkbox', { name: /1월 16일/ })).toBeChecked()
    await expect(page.getByRole('button', { name: '수정하기' })).toBeDisabled()
    await expect(page.getByText('테스터님으로 투표해요')).toBeVisible()
  })

  test('모든 날짜 참석 가능: 이름 입력 후 전체 선택, 하나 빼면 전체 체크 해제', async ({ page }) => {
    const id = `${PREFIX}vote11`
    await seedMeeting({ id })
    await page.goto(`/m/${id}`)

    const all = page.getByRole('switch', { name: '모든 날짜 참석 가능해요' })
    const dates = page.getByRole('group', { name: /참석 가능한 날짜/ }).getByRole('checkbox')
    await all.click()
    await page.getByRole('textbox', { name: '이름' }).fill('테스터')
    await page.getByRole('button', { name: '확인' }).click()
    await expect(all).toBeChecked()
    for (const d of await dates.all()) await expect(d).toBeChecked()

    await dates.first().click()
    await expect(all).not.toBeChecked()
    await all.click()
    await page.getByRole('button', { name: /개 날짜로 투표하기/ }).click()
    await expect(page.getByRole('dialog')).toContainText('투표했어요')
  })

  test('이미 있는 이름은 막고, 투표한 사람의 이름 변경은 바로 저장', async ({ page, context }) => {
    const id = `${PREFIX}vote2`
    const seed = await seedMeeting({ id, votes: [['영희', [0]], ['민수', [1]]] })
    await context.addCookies([voterCookie(seed.voterToken(0))])
    await page.goto(`/m/${id}`)
    await page.getByRole('button', { name: '그대로 둘게요' }).click()

    await page.getByRole('button', { name: '이름 변경' }).click()
    await page.getByRole('textbox', { name: '이름' }).fill('민수')
    await page.getByRole('button', { name: '확인' }).click()
    await expect(page.getByText('이미 사용 중인 이름이에요')).toBeVisible()

    await page.getByRole('textbox', { name: '이름' }).fill('영희2')
    await page.getByRole('button', { name: '확인' }).click()
    await expect(page.getByText('이름을 바꿨어요')).toBeVisible()

    await page.reload()
    await expect(page.getByText('영희2님으로 투표해요')).toBeVisible()
  })

  test('다른 브라우저에서 같은 이름으로 오면 그 투표를 이어받아 수정', async ({ page, context }) => {
    const id = `${PREFIX}vote-claim`
    const seed = await seedMeeting({ id, votes: [['영희', [0]], ['민수', [1]]] })
    await page.goto(`/m/${id}`)
    await page.getByRole('checkbox', { name: /1월 16일/ }).click()
    await page.getByRole('textbox', { name: '이름' }).fill('영희')
    await page.getByRole('button', { name: '확인' }).click()
    await page.getByRole('button', { name: /투표하기/ }).click()

    await expect(page.getByText('이미 사용 중인 이름이에요')).toBeVisible()
    await page.getByRole('button', { name: '제가 투표했어요 · 이어서 수정' }).click()
    const done = page.getByRole('dialog', { name: '투표를 수정했어요' })
    await expect(done.getByText('1월 16일 (토)')).toBeVisible()

    // 이 브라우저가 영희의 투표 주인: 다시 오면 고친 날짜로 안내
    await page.reload()
    const again = page.getByRole('dialog', { name: '영희님은 이미 투표했어요' })
    await expect(again.getByText('1월 16일 (토)')).toBeVisible()
    await expect(again.getByText('1월 9일 (토)')).toHaveCount(0)

    // 원래 브라우저(영희의 옛 토큰)는 더는 주인이 아님
    await context.clearCookies()
    await context.addCookies([voterCookie(seed.voterToken(0))])
    await page.goto(`/m/${id}`)
    await expect(page.getByRole('button', { name: '날짜를 골라 주세요' })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('투표자 시트에 날짜별 투표자 이름', async ({ page }) => {
    const id = `${PREFIX}vote3`
    await seedMeeting({ id, votes: [['영희', [0, 1]], ['민수', [1]], ['지은', [1]]] })
    await page.goto(`/m/${id}`)

    await page.getByRole('button', { name: /1월 10일.*투표자 3명 보기/ }).click()
    const sheet = page.getByRole('dialog')
    for (const name of ['영희', '민수', '지은']) await expect(sheet.getByText(name)).toBeVisible()
  })

  test('익명 모임은 이름을 묻지 않고 투표자도 보여주지 않음', async ({ page }) => {
    const id = `${PREFIX}vote4`
    await seedMeeting({ id, anonymous: true, votes: [['', [0]]] })
    await page.goto(`/m/${id}`)

    await expect(page.getByRole('button', { name: /투표자/ })).toHaveCount(0)
    await page.getByRole('checkbox', { name: /1월 10일/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: '1개 날짜로 투표하기' }).click()
    await expect(page.getByRole('dialog', { name: '투표했어요' })).toBeVisible()
  })

  test('마감 + 단독 최다 득표면 자동 확정 안내', async ({ page }) => {
    const id = `${PREFIX}vote5`
    await seedMeeting({ id, closed: true, votes: [['영희', [0, 1]], ['민수', [1]]] })
    await page.goto(`/m/${id}`)

    const notice = page.getByRole('dialog')
    await expect(notice.getByRole('heading', { name: '최종 날짜가 정해졌어요' })).toBeVisible()
    await expect(notice.getByText('1월 10일 (일)')).toBeVisible()
    await expect(notice.getByText(/^D-\d+$/)).toBeVisible()

    // 확정 안내는 닫을 수 있고, 닫아도 속성 목록에 확정 날짜가 남음
    await notice.getByRole('button', { name: '확인' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('dl').getByText('1월 10일 (일)')).toBeVisible()
  })

  test('마감 + 동점이면 확정 대기 안내', async ({ page }) => {
    const id = `${PREFIX}vote6`
    await seedMeeting({ id, closed: true, votes: [['영희', [0]], ['민수', [1]]] })
    await page.goto(`/m/${id}`)
    await expect(page.getByRole('dialog').getByText('날짜 확정을 기다리고 있어요.')).toBeVisible()
    // 확정 전 마감 안내는 닫을 수 없음
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByRole('dialog').getByRole('button', { name: '닫기' })).toHaveCount(0)
  })

  test('다시 들어와 투표 취소 후 다시 투표하면 성공 모달만', async ({ page }) => {
    const id = `${PREFIX}vote9`
    await seedMeeting({ id, anonymous: true })
    await page.goto(`/m/${id}`)
    await page.getByRole('group', { name: /참석 가능한 날짜/ }).getByRole('checkbox').first().click()
    await page.getByRole('button', { name: /투표하기/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: '확인' }).click()

    // 재방문: 이미 투표했어요 안내를 닫고 취소
    await page.reload()
    await page.getByRole('button', { name: '그대로 둘게요' }).click()
    await page.getByRole('button', { name: '투표 취소' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '투표 취소' }).click()
    await expect(page.getByRole('button', { name: '날짜를 골라 주세요' })).toBeVisible()

    await page.getByRole('group', { name: /참석 가능한 날짜/ }).getByRole('checkbox').first().click()
    await page.getByRole('button', { name: /투표하기/ }).click()
    await expect(page.getByRole('dialog')).toContainText('투표했어요')
    // 투표 후 서버 갱신(revalidate)이 도착한 뒤에도 안내가 새로 뜨지 않아야 함
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(1000)
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await expect(page.getByText(/이미 투표했어요/)).toHaveCount(0)
  })

  test('페이지를 연 사이 지워진 후보 날짜는 선택에서 빠지고 화면이 갱신됨', async ({ page }) => {
    const id = `${PREFIX}vote10`
    const { optionId } = await seedMeeting({ id, anonymous: true })
    await page.goto(`/m/${id}`)
    await page.getByRole('group', { name: /참석 가능한 날짜/ }).getByRole('checkbox').nth(0).click()
    await page.getByRole('group', { name: /참석 가능한 날짜/ }).getByRole('checkbox').nth(1).click()
    await deleteOption(optionId(1))
    await page.getByRole('button', { name: /투표하기/ }).click()
    // 첫 제출은 서버가 거부하지만 화면이 갱신돼 지워진 날짜가 사라지고, 남은 선택으로 다시 투표 가능
    await expect(page.getByRole('group', { name: /참석 가능한 날짜/ }).getByRole('checkbox')).toHaveCount(2)
    await page.getByRole('button', { name: /투표하기/ }).click()
    await expect(page.getByRole('dialog')).toContainText('투표했어요')
  })

  test('공유 미리보기 메타데이터는 모임 정보', async ({ request }) => {
    const id = `${PREFIX}vote7`
    await seedMeeting({ id, title: '[E2E] 공유 모임' })
    const html = await (await request.get(`/m/${id}`, { headers: { 'user-agent': 'kakaotalk-scrap/1.0' } })).text()
    const head = html.slice(0, html.indexOf('</head>'))
    expect(head).toContain('<meta property="og:title" content="[E2E] 공유 모임"/>')
    expect(head).toMatch(/og:description" content="모임장님의 모임 · .+ 마감"/)
    expect(head).toContain('og:image')
  })

  test('모임 설명이 있으면 공유 미리보기 설명은 모임 설명', async ({ request }) => {
    const id = `${PREFIX}vote8`
    await seedMeeting({ id, description: '집들이에 초대합니다\n\n편하게 오세요' })
    const html = await (await request.get(`/m/${id}`, { headers: { 'user-agent': 'kakaotalk-scrap/1.0' } })).text()
    const head = html.slice(0, html.indexOf('</head>'))
    expect(head).toContain('<meta property="og:description" content="집들이에 초대합니다 편하게 오세요"/>')
    expect(head).toContain('<meta name="twitter:description" content="집들이에 초대합니다 편하게 오세요"/>')
  })

  // 스트리밍 중(Suspense 안) notFound라 상태 코드는 200, 대신 not-found 화면 + noindex
  test('없는 모임은 not-found 화면', async ({ page }) => {
    await page.goto(`/m/${PREFIX}nope`)
    await expect(page.getByText('모임을 찾을 수 없어요')).toBeVisible()
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached()
  })
})

test.describe('다른 브라우저에서 이어받은 투표', () => {
  const day = (page: Page, label: string) => page.getByRole('checkbox', { name: new RegExp(label) })
  const tokenOf = async (context: BrowserContext) => (await context.cookies()).find((c) => c.name === 'voterToken')!.value
  // DB 정렬(collation)과 무관하게 이름 코드포인트 순
  const votesOf = async (id: string) => (await getVotes(id)).sort((a, b) => (a.name < b.name ? -1 : 1))

  /** 수정하기 → 완료 모달에 고른 날짜 확인 후 닫기 */
  async function save(page: Page, dates: string[]) {
    await page.getByRole('button', { name: '수정하기' }).click()
    const done = page.getByRole('dialog', { name: '투표를 수정했어요' })
    for (const d of dates) await expect(done.getByText(d)).toBeVisible()
    await expect(done.locator('li')).toHaveCount(dates.length)
    await done.getByRole('button', { name: '확인' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }

  /** 새 브라우저: 1월 16일을 골라 '영희'로 투표 → 이름 겹침 → 이어받기 */
  async function claim(page: Page, id: string) {
    await page.goto(`/m/${id}`)
    await day(page, '1월 16일').click()
    await page.getByRole('textbox', { name: '이름' }).fill('영희')
    await page.getByRole('button', { name: '확인' }).click()
    await page.getByRole('button', { name: /투표하기/ }).click()
    await expect(page.getByText('이미 사용 중인 이름이에요')).toBeVisible()
    await page.getByRole('button', { name: '제가 투표했어요 · 이어서 수정' }).click()
    await page.getByRole('dialog', { name: '투표를 수정했어요' }).getByRole('button', { name: '확인' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }

  test('추가 선택·선택 해제·이름 변경·투표 취소가 이어받은 투표에 그대로 반영', async ({ page, context }) => {
    const id = `${PREFIX}claim1`
    const { optionId: o, voterToken } = await seedMeeting({ id, votes: [['영희', [0]], ['민수', [1]]] })
    const minsu = { name: '민수', token: voterToken(1), optionIds: [o(1)] }

    await claim(page, id)
    const token = await tokenOf(context)
    expect(token).not.toBe(voterToken(0))
    expect(await votesOf(id)).toEqual([minsu, { name: '영희', token, optionIds: [o(2)] }])

    // 새로고침 없이 바로 이어서: 이어받은 투표가 '내 투표'로 잡혀 수정 모드
    await expect(page.getByRole('button', { name: '수정하기' })).toBeDisabled()
    await expect(page.getByText('영희님으로 투표해요')).toBeVisible()

    // 날짜 추가
    await day(page, '1월 9일').click()
    await save(page, ['1월 9일 (토)', '1월 16일 (토)'])
    expect(await votesOf(id)).toEqual([minsu, { name: '영희', token, optionIds: [o(0), o(2)] }])

    // 날짜 해제
    await day(page, '1월 16일').click()
    await save(page, ['1월 9일 (토)'])
    expect(await votesOf(id)).toEqual([minsu, { name: '영희', token, optionIds: [o(0)] }])

    // 다시 들어와도 이 브라우저가 주인
    await page.reload()
    const again = page.getByRole('dialog', { name: '영희님은 이미 투표했어요' })
    await expect(again.getByText('1월 9일 (토)')).toBeVisible()
    await expect(again.getByText('1월 16일 (토)')).toHaveCount(0)
    await again.getByRole('button', { name: '수정할래요' }).click()
    await expect(day(page, '1월 9일')).toBeChecked()
    await expect(day(page, '1월 16일')).not.toBeChecked()

    // 이름 변경
    await page.getByRole('button', { name: '이름 변경' }).click()
    await page.getByRole('textbox', { name: '이름' }).fill('영희B')
    await page.getByRole('button', { name: '확인' }).click()
    await expect(page.getByText('이름을 바꿨어요')).toBeVisible()
    await expect(page.getByText('영희B님으로 투표해요')).toBeVisible()
    expect(await votesOf(id)).toEqual([minsu, { name: '영희B', token, optionIds: [o(0)] }])

    // 이미 투표한 사람은 남의 이름으로 바꾸거나 이어받지 못함
    await page.getByRole('button', { name: '이름 변경' }).click()
    await page.getByRole('textbox', { name: '이름' }).fill('민수')
    await page.getByRole('button', { name: '확인' }).click()
    await expect(page.getByText('이미 사용 중인 이름이에요')).toBeVisible()
    await expect(page.getByRole('button', { name: /이어서 수정/ })).toHaveCount(0)
    await page.keyboard.press('Escape')
    expect(await votesOf(id)).toEqual([minsu, { name: '영희B', token, optionIds: [o(0)] }])

    // 투표 취소: 내 투표만 지워짐
    await page.getByRole('button', { name: '투표 취소' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '투표 취소' }).click()
    await expect(page.getByText('투표를 취소했어요')).toBeVisible()
    await expect(page.getByRole('button', { name: '날짜를 골라 주세요' })).toBeVisible()
    expect(await votesOf(id)).toEqual([minsu])
  })

  test('원래 브라우저에 열려 있던 화면은 이어받은 투표를 바꾸거나 지우지 못함', async ({ page, context, browser, baseURL }) => {
    const id = `${PREFIX}claim2`
    const { optionId: o, voterToken } = await seedMeeting({ id, votes: [['영희', [0]], ['민수', [1]]] })

    // 원래 브라우저: 영희로 투표한 화면을 열어 둔 채
    const old = await browser.newContext({ baseURL })
    await old.addCookies([voterCookie(voterToken(0))])
    const oldPage = await old.newPage()
    await oldPage.goto(`/m/${id}`)
    await oldPage.getByRole('button', { name: '그대로 둘게요' }).click()

    await claim(page, id)
    const claimed = [
      { name: '민수', token: voterToken(1), optionIds: [o(1)] },
      { name: '영희', token: await tokenOf(context), optionIds: [o(2)] },
    ]
    expect(await votesOf(id)).toEqual(claimed)

    // 날짜 수정: 이름이 이미 새 브라우저 것이라 막힘
    await day(oldPage, '1월 10일').click()
    await oldPage.getByRole('button', { name: '수정하기' }).click()
    await expect(oldPage.getByText('이미 사용 중인 이름이에요')).toBeVisible()
    await oldPage.keyboard.press('Escape')

    // 이름 변경: 이 브라우저엔 투표가 없음
    await oldPage.getByRole('button', { name: '이름 변경' }).click()
    await oldPage.getByRole('textbox', { name: '이름' }).fill('영희2')
    await oldPage.getByRole('button', { name: '확인' }).click()
    await expect(oldPage.getByText('투표한 기록이 없어요')).toBeVisible()
    await oldPage.keyboard.press('Escape')

    // 투표 취소: 지울 내 투표가 없어 실패로 안내하고, 화면은 투표 안 한 상태로 갱신
    await oldPage.getByRole('button', { name: '투표 취소' }).click()
    await oldPage.getByRole('alertdialog').getByRole('button', { name: '투표 취소' }).click()
    await expect(oldPage.getByText('투표한 기록이 없어요')).toBeVisible()
    await expect(oldPage.getByText('투표를 취소했어요')).toHaveCount(0)
    await expect(oldPage.getByRole('button', { name: '투표 취소' })).toHaveCount(0)

    expect(await votesOf(id)).toEqual(claimed)
    await old.close()
  })
})
