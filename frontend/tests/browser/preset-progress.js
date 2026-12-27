// 独立 Vite + 临时后端运行，会清空测试实例的记录。不调用模型。
async page => {
  const origin = new URL(page.url()).origin;
  const check = (value, message) => { if (!value) throw Error(message); };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin + '/preset');
  await page.locator('.preset-status').first().waitFor();
  await page.evaluate(async () => {
    const { createPracticeRecordWriter, clearPracticeRecords } = await import('/src/practice-records/practiceRecordStorage.ts');
    const { presetCatalogStore } = await import('/src/exercises/presetCatalogStore.ts');
    const { topics } = presetCatalogStore.getSnapshot().catalog;
    const questions = mode => topics.flatMap(topic => topic.modes.find(group => group.mode === mode)?.questions ?? []);
    const taps = questions('tapping'), dictations = topics[0].modes.find(group => group.mode === 'dictation').questions;
    const at = new Date().toISOString();
    const save = (question, mode, attempts) => createPracticeRecordWriter().save({
      id: crypto.randomUUID(), source: 'preset', exerciseId: question.id, title: question.title,
      mode, exercise: question.exercise, startedAt: at, updatedAt: at, attempts,
    });
    const tap = passed => ({
      id: crypto.randomUUID(), completedAt: at, passed, targetCount: 1, hitCount: passed ? 1 : 0,
      missCount: passed ? 0 : 1, wrongTapCount: 0, bpm: 60, timingWindows: { perfectMs: 50, hitMs: 150 },
    });
    await clearPracticeRecords();
    await save(taps[0], 'tapping', [tap(true), tap(false)]);
    await save(taps[1], 'tapping', [tap(false)]);
    await save(taps.at(-1), 'tapping', [tap(true)]);
    for (const [index, question] of dictations.entries()) {
      await save(question, 'dictation', [{
        id: crypto.randomUUID(), startedAt: at, completedAt: at, viewedAnswer: index === 0,
        measures: question.exercise.measures.map(() => ({ questionPlayCount: 1, verificationCount: 1, verdict: 'correct' })),
      }]);
    }
  });
  const rows = page.locator('.preset-library .question-link');
  const topics = page.locator('.preset-topics button');
  await rows.first().getByText('已通过').waitFor();
  check(/练习 2 次.*通过 1 次.*今天.*再次练习/.test(await rows.first().textContent()), '通过后失误仍保留成绩');
  check(/练习中.*继续练习/.test(await rows.nth(1).textContent()), '已尝试未通过');
  check(/未练习.*开始练习/.test(await rows.nth(2).textContent()), '未练习');
  const statusLefts = await rows.locator('.preset-status').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().left));
  check(Math.max(...statusLefts) - Math.min(...statusLefts) < 1, '桌面题目状态未对齐');
  check((await topics.first().textContent()).includes('1/' + await rows.count()), '按题累计');
  await topics.last().click();
  await rows.last().getByText('已通过').waitFor();
  await topics.first().click();
  await page.getByRole('button', { name: '节奏听写' }).click();
  await rows.first().getByText('已通过').waitFor();
  const count = await rows.count();
  const complete = `${count}/${count}`;
  check(count >= 2 && await rows.getByText('已通过').count() === count, '看过答案和独立完成都通过');
  check(!/独立|答案/.test(await page.locator('#preset-question-list').textContent()), '不标注完成方式');
  check(await topics.first().getByLabel('通过 ' + complete).count() === 1, '整组通过');
  check(!(await topics.allTextContents()).join('').includes('0/0'), '空主题不显示进度');
  await page.setViewportSize({ width: 375, height: 812 });
  check((await page.locator('.preset-topic-select option').first().textContent()).includes(complete), '手机主题进度');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '手机横向溢出');
  await page.route('**/api/local-data/records/progress', route => route.fulfill({ status: 503, json: {} }));
  await page.reload();
  await page.getByText('练习进度读取失败').waitFor();
  check(await rows.getByText('未练习').count() === 0, '读取失败不能显示未练习');
  await page.unroute('**/api/local-data/records/progress');
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await rows.first().getByText('已通过').waitFor();
  return '预设进度、模式切换、手机布局和失败重试通过';
}
