// Run with node scripts/test_banks.js. No WeChat or external services required.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const root = path.resolve(__dirname, '..')
const clone = value => JSON.parse(JSON.stringify(value))
const catalog = require('../miniprogram/data/banks')
const oldQuestions = catalog.load(catalog.defaultId)
const newQuestions = catalog.load('quyun-primary')
assert.deepEqual(oldQuestions, JSON.parse(fs.readFileSync(path.join(root, 'data/questions.json'), 'utf8')))
assert.equal(oldQuestions.length, 1662)
assert.ok(oldQuestions.every(q => q.explanation.trim()), '反假题库缺少离线解析')
assert.deepEqual(newQuestions, JSON.parse(fs.readFileSync(path.join(root, 'data/banks/quyun-primary/questions.json'), 'utf8')))
assert.equal(newQuestions.length, 507)
assert.equal(new Set(newQuestions.map(q => q.id)).size, 507)
const report = JSON.parse(fs.readFileSync(path.join(root, 'data/banks/quyun-primary/parse_report.json'), 'utf8'))
assert.equal(report.answerMarkers, 507)
assert.equal(report.explanationsFromSource, 4)
assert.equal(report.inferredTypes.length, 5)
assert.deepEqual(report.issues, [])
const oldRecord = { selected: ['B'], submitted: true, correct: true }
const legacy = {
  stats: { done: 1, correct: 1 }, questionRecords: { 'q-0001': oldRecord },
  wrongIds: ['q-0002'], favoriteIds: ['q-0003'], questionNotes: { 'q-0004': { content: '旧笔记', updatedAt: 1 } },
  practicePositions: { [oldQuestions[0].chapter]: 3 }, practiceMode: 'answer'
}
const db = clone(legacy)
let app, pageDefinition, relaunches = 0, lastUrl = ''
const stack = []
let maxUpdate = 0
const wx = {
  getStorageSync: key => key in db ? clone(db[key]) : '',
  setStorageSync: (key, value) => { db[key] = clone(value) },
  showToast() {}, setNavigationBarTitle() {},
  showModal: options => options.success({ confirm: true }),
  reLaunch: options => { relaunches++; lastUrl = options.url },
  navigateBack: () => { stack.pop() },
  navigateTo: options => { lastUrl = options.url }, switchTab: options => { lastUrl = options.url }
}
function run(file, extra = {}) {
  vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), {
    wx, getApp: () => app, getCurrentPages: () => stack.slice(), App: value => { app = value }, Page: value => { pageDefinition = value },
    require: name => name.includes('storage') ? storage : require(path.resolve(root, path.dirname(file), name)), ...extra
  }, { filename: file })
}
const storageModule = { exports: {} }
run('miniprogram/utils/storage.js', { module: storageModule })
const storage = storageModule.exports
function boot() { run('miniprogram/app.js'); app.onLaunch() }
function page(name, options) {
  run(`miniprogram/pages/${name}/${name}.js`)
  const p = pageDefinition
  p.data = clone(p.data)
  p.route = 'pages/' + name + '/' + name
  p.setData = update => {
    const serialized = JSON.stringify(update)
    maxUpdate = Math.max(maxUpdate, Buffer.byteLength(serialized))
    for (const [key, value] of Object.entries(JSON.parse(serialized))) {
      const match = /^items\[(\d+)\]$/.exec(key)
      if (match) p.data.items[Number(match[1])] = value
      else p.data[key] = value
    }
  }
  if (p.onLoad) p.onLoad(options || {})
  if (p.onShow) p.onShow()
  return p
}
function assertLegacy() { for (const key of Object.keys(legacy)) assert.deepEqual(db[key], legacy[key]) }
boot()
assert.equal(app.globalData.bankId, catalog.defaultId)
assert.equal(storage.get('stats').done, 1)
assert.equal(page('home').data.total, 1662)
const home = page('home')
home.switchBank({ detail: { value: '1' } })
assert.equal(relaunches, 1)
assert.equal(lastUrl, '/pages/home/home')
assert.equal(page('home').data.total, 507)
assert.equal(page('home').data.done, 0)
for (const key of Object.keys(legacy)) assert.equal(storage.get(key, null), null)
assert.equal(page('chapters').data.chapters.length, 9)
let practice = page('practice', { mode: 'chapter', chapter: encodeURIComponent(newQuestions[0].chapter) })
practice.select({ currentTarget: { dataset: { key: 'A' } } })
practice.submit()
practice.toggleFavorite()
practice.data.noteDraft = '新题库笔记'
practice.saveNote()
practice.savePosition(2)
assert.equal(storage.get('stats').done, 1)
assert.equal(storage.get('stats').correct, 0)
assert.deepEqual(clone(storage.get('wrongIds')), ['quyun-0001'])
assert.equal(page('wrong').data.total, 1)
assert.equal(page('favorites').data.total, 1)
assert.equal(page('notes').data.total, 1)
assert.equal(page('answer-card').data.done, 1)
assertLegacy()
boot()
assert.equal(app.globalData.bankId, 'quyun-primary')
assert.equal(page('practice', { mode: 'chapter', chapter: encodeURIComponent(newQuestions[0].chapter) }).data.current, 2)
page('home').switchBank({ detail: { value: 0 } })
assert.equal(page('home').data.done, 1)
assert.deepEqual(clone(storage.get('questionRecords')), legacy.questionRecords)
assert.equal(page('practice', { mode: 'chapter', chapter: encodeURIComponent(oldQuestions[0].chapter) }).data.current, 3)
page('home').switchBank({ detail: { value: 1 } })
page('stats').reset()
assert.equal(page('home').data.done, 0)
assert.equal(page('chapters').data.chapters[0].done, 0)
assert.equal(page('answer-card').data.done, 0)
assert.equal(page('practice', { mode: 'all' }).data.submitted, false)
assert.equal(page('wrong').data.total, 0)
assert.equal(page('favorites').data.total, 1)
assert.equal(page('notes').data.total, 1)
assertLegacy()
// Every imported question can be rendered and correctly scored in the real page logic.
practice = page('practice', { mode: 'all' })
const trueFalseIndex = newQuestions.findIndex(question => question.type === 'true_false')
const trueFalseQuestion = newQuestions[trueFalseIndex]
const incorrectTrueFalseAnswer = trueFalseQuestion.answer[0] === '正确' ? '错误' : '正确'
let records = storage.get('questionRecords', {})
records[trueFalseQuestion.id] = { selected: [incorrectTrueFalseAnswer], submitted: true, correct: false }
storage.set('questionRecords', records)
practice.render(trueFalseIndex)
assert.equal(incorrectTrueFalseAnswer === '正确' ? practice.data.trueWrongClass : practice.data.falseWrongClass, 'wrong')
practice.practiceMode = 'recite'
practice.render(trueFalseIndex)
assert.equal(incorrectTrueFalseAnswer === '正确' ? practice.data.trueWrongClass : practice.data.falseWrongClass, 'wrong')
practice.practiceMode = 'answer'
records = storage.get('questionRecords', {})
delete records[trueFalseQuestion.id]
storage.set('questionRecords', records)
for (let index = 0; index < newQuestions.length; index++) {
  practice.render(index)
  assert.equal(practice.data.question.id, newQuestions[index].id)
  for (const key of newQuestions[index].answer) practice.select({ currentTarget: { dataset: { key } } })
  practice.submit()
  assert.equal(storage.get('questionRecords')[newQuestions[index].id].correct, true)
  if (newQuestions[index].type === 'true_false') {
    assert.equal(practice.data.trueWrongClass, '')
    assert.equal(practice.data.falseWrongClass, '')
  }
}
assert.equal(storage.get('stats').done, 507)
assert.equal(storage.get('stats').correct, 507)
assertLegacy()
const newSnapshot = clone(db['bank:quyun-primary:questionRecords'])
app.selectBank(catalog.defaultId)
page('stats').reset()
assert.deepEqual(db['bank:quyun-primary:questionRecords'], newSnapshot)
assert.deepEqual(db.favoriteIds, legacy.favoriteIds)
assert.deepEqual(db.questionNotes, legacy.questionNotes)
assert.equal(app.selectBank('missing-bank'), false)
assert.equal(app.globalData.bankId, catalog.defaultId)
db.activeBankId = 'missing-bank'
boot()
assert.equal(app.globalData.bankId, catalog.defaultId)
// Keep approved samples, their IDs and their local records after promotion.
const full = catalog.load('cfa-l1')
const approved = require('./fixtures/cfa-l1-sample')
const sample = approved.map(s => full.find(q => q.id === 'cfa-l1-' + s.code + '-' + s.number))
const sources = require('../data/banks/cfa-l1/questions.json')
assert.equal(sources.length, 1000)
const unpackModule = { exports: {} }
run('miniprogram/utils/unpack.js', { module: unpackModule, Uint8Array })
wx.base64ToArrayBuffer = value => Uint8Array.from(Buffer.from(value, 'base64')).buffer
const unicode = Buffer.from(JSON.stringify(['现金流 📈', '€', 'μ', '1%']))
assert.deepEqual(clone(unpackModule.exports(require('node:zlib').deflateRawSync(unicode).toString('base64'), unicode.length)), JSON.parse(unicode))
delete wx.base64ToArrayBuffer
for (const s of approved) {
  const { stemZh, optionsZh, ...original } = sources.find(q => q.code === s.code && q.number === s.number)
  assert.deepEqual(original, clone(s))
  assert(stemZh && stemZh.includes('？'))
  assert.equal(full.find(q => q.id === 'cfa-l1-' + s.code + '-' + s.number).stemZh, stemZh)
}
for (const q of full) {
  assert(q.stemZh && /[\u4e00-\u9fff]/.test(q.stemZh) && q.stemZh.includes('？'), q.id)
  const source = sources.find(s => s.code === q.meta.code && s.number === q.meta.sourceNumber)
  assert.equal(q.stemZh, source.stemZh)
  assert.deepEqual(q.options.map(o => o.text), source.options)
  assert.deepEqual(q.options.map(o => o.textZh), source.optionsZh)
  for (const opt of q.options) {
    if (!/[a-z]/i.test(opt.text)) assert.equal(opt.textZh, opt.text.replace(/\.$/, ''), q.id)
  }
}
const counts = [130, 67, 154, 106, 76, 61, 93, 65, 148, 100]
assert.equal(full.length, 1000)
assert.equal(new Set(full.map(q => q.id)).size, 1000)
assert.equal(full.filter(q => q.table).length, 184)
assert.equal(full.filter(q => q.meta.repair).length, 10)
const audited = Object.fromEntries(sources.map(s => [s.code + '-' + s.number, s]))
assert.deepEqual(audited['fsa-23'].optionsZh, ['存货增加', '应付账款增加', '应收账款增加'])
assert.equal(audited['fsa-47'].optionsZh[1], '营业收入净额')
assert.deepEqual(audited['ci-23'].optionsZh, ['8,500 万美元', '1.16 亿美元', '1.75 亿美元'])
assert.equal(audited['ci-52'].optionsZh[2], '与发行新股相比，更倾向于内部融资')
assert.equal(audited['fi-98'].optionsZh[0], '票面利率')
// System-wide contagion and priced portfolio risk must remain distinguishable.
for (const q of sources) {
  q.options.forEach((en, i) => {
    if (en === 'systemic risk.') assert.match(q.optionsZh[i], /系统性金融风险/)
    if (en === 'systematic risk.') assert.match(q.optionsZh[i], /系统性风险/)
  })
}
assert.deepEqual(audited['eq-128'].optionsZh, ['市净率（P/B）', '市盈率（P/E）', '市现率（P/CF）'])
assert.equal(audited['eco-62'].optionsZh[2], '增加基础设施公共支出')
assert.equal(audited['fsa-35'].table.rows[0][1], '$210,000')
assert.equal(audited['fsa-53'].table.rows[0][1], '2,000')
assert.deepEqual(audited['qm-19'].table.rows.slice(1).map(row => row[2]), ['15%', '6%', '8%'])
assert.match(audited['fsa-63'].zh[0], /周转率.*上升/)
assert.match(audited['eq-72'].zh[0], /可回售/)
assert.match(audited['der-64'].zh[1], /买方.*卖出/)
assert.match(audited['pm-82'].zh[2], /换手率/)
assert.match(audited['eth-80'].zh[0], /组合群.*5 年/)
assert(audited['eco-76'].en[0].includes('1/M)'))
assert(audited['eco-76'].zh[0].includes(String.raw`\frac{1}{M}`))
for (const s of sources) {
  assert.deepEqual(s.en.map(t => /^Correct\b/i.test(t)), ['A', 'B', 'C'].map(k => k === s.answer))
  assert(!/también|非无追索权|复合信托关系|复合材料|期限价值|等权加权/.test(s.zh.join(' ')))
}
assert.equal(sample.map(q => q.answer[0]).join(''), 'BBAACBAAAA')
assert.equal(sample[9].options[2].text, 'Procedure 2 and Procedure 3')
const config = require('../miniprogram/app.json')
assert.equal(config.subPackages.filter(p => p.root.startsWith('original/')).length, 10)
const mathCss = fs.readFileSync(path.join(root, 'miniprogram/data/cfa-l1/math.wxss'), 'utf8')
assert(!mathCss.includes('https:'))
assert.equal(mathCss.match(/data:font\/woff2/g).length, 4)
const previous = clone(db)
db.activeBankId = 'cfa-l1-preview'
db['bank:cfa-l1-preview:favoriteIds'] = [sample[0].id]
boot()
assert.equal(app.globalData.bankId, 'cfa-l1')
assert.equal(page('favorites').data.items[0].id, sample[0].id)
storage.set('favoriteIds', [])
assert.equal(page('home').data.total, 1000)
const chapters = page('chapters').data.chapters
assert.deepEqual(clone(chapters.map(c => c.total)), counts)
// Optionally test real WXML output from WeChat's wcc.exe, in the compiler's VM realm.
const context = vm.createContext({ window: {}, console })
const compiled = process.env.CFA_WXML
if (compiled) vm.runInContext(fs.readFileSync(compiled, 'utf8'), context)
const template = compiled && context.$gwx('./pages/practice/practice.wxml')
function checkSolution(q, language) {
  const { solution } = practice.data
  assert.equal(practice.data.language, language)
  assert.equal(solution.rows.length, 3)
  assert.deepEqual(solution.rows.filter(x => x.correct).map(x => x.key), q.answer)
  const serialized = JSON.stringify(solution)
  assert(!/\\\\(frac|sigma|sum)|katex-error|https?:/.test(serialized))
  assert.equal(serialized.includes('katex-display'), q.solutions[language].flat().some(line => line.display))
  assert.equal(solution.note.length > 0, !!q.supplement && language === 'zh')
  if (template) {
    context.data = JSON.stringify(practice.data)
    const tree = template(vm.runInContext('JSON.parse(data)', context))
    const nodes = []
    function walkTree(n) {
      if (!n.tag) return
      nodes.push(n)
      n.children.forEach(walkTree)
    }
    walkTree(tree)
    const titles = nodes.filter(n => n.attr?.class === 'reason-option')
    const verdicts = nodes.filter(n => n.attr?.class === 'reason-verdict')
    assert.equal(titles.length, language === 'zh' ? 3 : 0)
    assert.equal(verdicts.length, titles.length)
    titles.forEach((title, i) => {
      const opt = q.options[i]
      assert.equal(title.children.join(''), opt.key + '. ' + opt.textZh)
      assert.equal(verdicts[i].children.join(''), q.answer.includes(opt.key) ? '正确' : '错误')
    })
    assert.equal(nodes.filter(x => x.attr && x.attr.bindtap === 'select').length, 3)
    assert.equal(nodes.filter(x => x.attr?.class?.startsWith('case-row')).length, q.table ? q.table.rows.length : 0)
    const translated = language === 'zh' && !!q.stemZh
    assert.equal(nodes.some(x => x.attr?.bindtap === 'toggleTranslation'), translated)
    const showStem = translated && !practice.data.translationCollapsed
    assert.equal(nodes.some(x => x.attr?.class === 'stem-translation'), showStem)
    if (q.stemZh) assert.equal(JSON.stringify(tree).includes(JSON.stringify(q.stemZh).slice(1, -1)), showStem)
    const rich = nodes.filter(x => x.tag === 'wx-rich-text')
    assert.equal(rich.length, solution.rows.reduce((total, row) => total + row.lines.length, solution.note.length))
    assert(rich.every(x => x.attr.nodes && x.attr.nodes.length))
    assert.equal(JSON.stringify(tree).includes(JSON.stringify(q.objective).slice(1, -1)), language === 'en')
  }
}
const chapterPage = page('chapters')
assert(!('previewCount' in chapterPage.data))
if (compiled) {
  const renderChapters = context.$gwx('./pages/chapters/chapters.wxml')
  context.data = JSON.stringify(chapterPage.data)
  assert(!/题干翻译试读|mode=translated/.test(JSON.stringify(renderChapters(vm.runInContext('JSON.parse(data)', context)))))
}
const originalModule = { exports: {} }
run('miniprogram/utils/original.js', { module: originalModule })
for (const { name, total } of chapters) {
  practice = page('practice', { mode: 'chapter', chapter: encodeURIComponent(name) })
  assert.equal(practice.data.list.length, total)
  assert.equal(practice.data.language, 'zh')
  for (const [i, q] of full.filter(q => q.chapter === name).entries()) {
    assert.equal(q.meta.sourceNumber, i + 1)
    assert(q.question.trim() && q.options.every(o => o.text.trim()))
    practice.onChange({ detail: { current: i } })
    assert.equal(practice.data.question.id, q.id)
    assert.deepEqual(clone(practice.data.options.map(o => o.text)), q.options.map(o => o.text))
    if (template) {
      context.data = JSON.stringify(practice.data)
      const hidden = template(vm.runInContext('JSON.parse(data)', context))
      assert(!JSON.stringify(hidden).includes('reason-option'), q.id)
    }
    if (i === 0) {
      practice.togglePracticeMode({ currentTarget: { dataset: { mode: 'recite' } } })
      checkSolution(q, 'zh')
      practice.togglePracticeMode({ currentTarget: { dataset: { mode: 'answer' } } })
    }
    assert.equal(practice.data.solution, null)
    practice.toggleAnswer()
    assert.equal(practice.data.translationCollapsed, false)
    checkSolution(q, 'zh')
    practice.toggleTranslation()
    assert.equal(practice.data.translationCollapsed, true)
    checkSolution(q, 'zh')
    practice.toggleTranslation()
    assert.equal(practice.data.translationCollapsed, false)
    practice.changeLanguage({ currentTarget: { dataset: { language: 'en' } } })
    checkSolution(q, 'en')
    practice.openOriginal()
    const dir = 'original/' + q.meta.code
    assert.equal(lastUrl, '/' + dir + '/source?n=' + (i + 1))
    assert(config.subPackages.some(p => p.root === dir && p.pages.includes('source')))
    run('miniprogram/' + dir + '/source.js', { require: file => {
      assert.equal(file, '../../utils/original')
      return originalModule.exports
    } })
    const original = pageDefinition
    original.setData = update => Object.assign(original.data, update)
    original.onLoad({ n: String(i + 1) })
    assert.equal(original.data.src, '/' + dir + '/' + (i + 1) + '.png')
    assert(fs.statSync(path.join(root, 'miniprogram', original.data.src)).size > 1000)
    original.toggleZoom()
    assert.equal(original.data.zoom, true)
    practice.toggleAnswer()
    assert.equal(practice.data.solution, null)
    practice.select({ currentTarget: { dataset: { key: q.answer[0] } } })
    practice.submit()
    assert.equal(practice.data.resultText, '回答正确')
    practice.changeLanguage({ currentTarget: { dataset: { language: 'zh' } } })
    assert.equal(practice.data.solution.rows.length, 3)
  }
  assert.equal(page('answer-card', { chapter: encodeURIComponent(name) }).data.correct, total)
}
assert.equal(storage.get('stats').correct, 1000)
practice.toggleFavorite()
practice.data.noteDraft = 'CFA 试读'
practice.saveNote()
boot()
assert.equal(app.globalData.bankId, 'cfa-l1')
assert.equal(page('notes').data.total, 1)
assert.equal(page('favorites').data.total, 1)
assert.equal(page('practice', { mode: 'chapter', chapter: encodeURIComponent(chapters[9].name) }).data.current, 99)
page('stats').reset()
assert.equal(page('home').data.done, 0)
for (const key of Object.keys(previous)) {
  if (key !== 'activeBankId') assert.deepEqual(db[key], previous[key])
}
console.log('PASS: CFA 1000 translated stems and 3000 translated options across 10 chapters, 2 languages, formulas, scoring, progress and storage isolation' + (compiled ? ', compiled WXML' : ''))
// Exercise the real card -> practice -> card loop, including a stale parent page.
const tap = dataset => ({ currentTarget: { dataset } })
const first = full[0]
const params = { mode: 'chapter', chapter: encodeURIComponent(first.chapter) }
const parent = page('practice', params)
stack.push(parent)
parent.openAnswerCard()
const card = page('answer-card', params)
stack.push(card)
for (let i = 0; i < 15; i++) {
  card.openQuestion(tap({ index: i }))
  assert(lastUrl.endsWith('&index=' + i))
  const child = page('practice', { ...params, index: String(i) })
  stack.push(child)
  assert.equal(child.data.question.id, full[i].id)
  assert.equal(storage.get('practicePositions')[first.chapter], i)
  if (!i) {
    child.select(tap({ key: first.answer[0] }))
    child.submit()
    child.data.noteDraft = '返回时同步'
    child.saveNote()
  }
  child.openAnswerCard()
  assert.equal(stack.length, 2)
  card.onShow()
  assert.equal(card.data.correct, 1)
}
wx.navigateBack()
parent.onShow()
assert.equal(parent.data.submitted, true)
assert.equal(parent.data.noteText, '返回时同步')
parent.select(tap({ key: first.options.find(o => !first.answer.includes(o.key)).key }))
parent.submit()
assert.deepEqual(storage.get('questionRecords')[first.id].selected, first.answer)
assert.deepEqual(storage.get('stats'), { done: 1, correct: 1 })
parent.next()
parent.next()
parent.onChange({ detail: { source: '', current: 1 } })
assert.equal(parent.data.question.id, full[2].id)
parent.previous()
assert.equal(parent.data.question.id, full[1].id)
parent.onChange({ detail: { source: 'touch', current: 5 } })
assert.equal(parent.data.question.id, full[5].id)
assert.equal(page('practice', params).data.current, 5)
stack.length = 0
// A full bank of maximum-length notes must remain editable and readable.
const noteText = '笔'.repeat(1000)
for (const q of full) storage.saveNote(q.id, noteText)
assert.equal(page('home').data.noteCount, full.length)
const largestEntry = Math.max(...Object.values(db).map(value => Buffer.byteLength(JSON.stringify(value))))
assert(largestEntry < 1024 * 1024)
const library = page('notes')
assert.equal(library.data.items.length, 40)
for (let i = 40; i < full.length; i += 40) library.onReachBottom()
assert.equal(new Set(library.data.items.map(n => n.id)).size, full.length)
assert(library.data.items.every(n => n.content === noteText))
library.onShow()
assert.equal(library.data.items.length, full.length)
library.selectChapter(tap({ chapter: first.chapter }))
library.onReachBottom()
const removed = library.data.items[72]
library.removeNote(tap({ index: 72 }))
assert.equal(storage.getNote(removed.id), undefined)
assert.equal(page('home').data.noteCount, full.length - 1)
parent.openNote()
parent.data.noteDraft = '保留草稿'
const write = wx.setStorageSync
wx.setStorageSync = () => { throw new Error('storage full') }
try { parent.saveNote() } finally { wx.setStorageSync = write }
assert.equal(parent.data.noteEditorOpen, true)
assert.equal(parent.data.noteDraft, '保留草稿')
assert.equal(storage.getNote(full[5].id).content, noteText)
app.selectBank(catalog.defaultId)
assert.equal(storage.getNote('q-0004').content, '旧笔记')
storage.saveNote('q-0004', '更新旧笔记')
assert.equal(page('notes').data.items[0].content, '更新旧笔记')
storage.saveNote('q-0004', '')
assert.equal(page('home').data.noteCount, 0)
for (const bank of catalog.banks) {
  app.selectBank(bank.id)
  const questions = app.globalData.questions
  const random = page('practice', { mode: 'random' })
  assert.deepEqual(random.list.map(q => q.id).sort(), questions.map(q => q.id).sort())
  for (const q of questions) {
    const keys = q.type === 'true_false' ? ['正确', '错误'] : q.options.map(o => o.key)
    assert(q.question.trim() && q.answer.length && q.answer.every(k => keys.includes(k)), q.id)
    assert.equal(new Set(keys).size, keys.length, q.id)
  }
}
assert(maxUpdate < 1024 * 1024)
console.log('PASS: card navigation, rapid paging, random sets, legacy notes and 1000 full notes. Largest setData:', maxUpdate, 'bytes, storage entry:', largestEntry, 'bytes')
let checked = 0
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(file)
    else if (file.endsWith('.js')) { new vm.Script(fs.readFileSync(file, 'utf8'), { filename: file }); checked++ }
    else if (file.endsWith('.json')) { JSON.parse(fs.readFileSync(file, 'utf8')); checked++ }
  }
}
walk(path.join(root, 'miniprogram'))
assert.ok(fs.readFileSync(path.join(root, 'miniprogram/pages/practice/practice.wxml'), 'utf8').includes('{{question.question}}'))
console.log(`PASS: ${checked} JS/JSON files; original bank unchanged; 507 questions scored; bank switching, restart, legacy records, per-bank progress/reset/favorites/notes isolated.`)
