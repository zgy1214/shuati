const s = require('../../utils/storage')
const buildSolution = require('../../utils/solution')
Page({
  data: { translationCollapsed: false, list: [], current: 0, question: null, options: [], selected: [], submitted: false, showAnswer: false, answerText: '', explanationText: '', explanationSource: '', explanationNotice: '', resultText: '', typeLabel: '', progressText: '', trueClass: '', falseClass: '', trueWrongClass: '', falseWrongClass: '', favoriteClass: '', favoriteIcon: '☆', noteText: '', noteEditorOpen: false, noteDraft: '', practiceMode: 'answer' },
  onLoad(o) {
    const all = getApp().globalData.questions
    const wrong = s.get('wrongIds', [])
    this.mode = o.mode || 'all'; this.chapter = o.chapter ? decodeURIComponent(o.chapter) : ''; this.answerVisibility = {}
    this.practiceMode = s.get('practiceMode', 'answer') === 'recite' ? 'recite' : 'answer'
    let list = all
    if (this.mode === 'random') {
      list = all.slice()
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        const temp = list[i]
        list[i] = list[j]
        list[j] = temp
      }
    }
    if (this.mode === 'wrong') list = all.filter(q => wrong.indexOf(q.id) >= 0)
    if (this.mode === 'chapter') list = all.filter(q => q.chapter === this.chapter)
    this.list = list
    const positions = s.get('practicePositions', {})
    const requestedIndex = Number(o.index)
    const savedIndex = this.mode === 'chapter' ? Number(positions[this.chapter]) : 0
    const index = Number.isInteger(requestedIndex) ? requestedIndex : savedIndex
    const current = Number.isInteger(index) ? Math.max(0, Math.min(index, list.length - 1)) : 0
    if (list.length && Number.isInteger(requestedIndex)) this.savePosition(current)
    this.setData({ list: list.map(q => ({ id: q.id })), current, language: 'zh' }); this.render(current)
  },
  onShow() {
    // A second practice page opened via the answer card can change this question.
    if (!this.refreshAfterCard) return
    this.refreshAfterCard = false
    this.practiceMode = s.get('practiceMode', 'answer') === 'recite' ? 'recite' : 'answer'
    this.render(this.data.current)
  },
  render(i) {
    const q = this.list[i]; if (!q) return
    const records = s.get('questionRecords', {}); const r = records[q.id] || {}; const selected = r.selected || []
    const favorite = s.get('favoriteIds', []).indexOf(q.id) >= 0; const note = s.getNote(q.id)
    const recite = this.practiceMode === 'recite'
    const options = q.options.map(x => ({ key: x.key, text: x.text, selectedClass: selected.indexOf(x.key) >= 0 ? 'selected' : '', correctClass: (r.submitted || recite) && q.answer.indexOf(x.key) >= 0 ? 'correct' : '', wrongClass: r.submitted && selected.indexOf(x.key) >= 0 && q.answer.indexOf(x.key) < 0 ? 'wrong' : '' }))
    const isAiExplanation = q.meta && q.meta.explanationSource === 'ai'
    const answerVisible = recite || !!r.submitted || !!this.answerVisibility[q.id]
    const trueCorrect = answerVisible && q.answer.indexOf('正确') >= 0
    const falseCorrect = answerVisible && q.answer.indexOf('错误') >= 0
    const markIncorrectTfOption = answerVisible && (recite || !r.submitted || !r.correct)
    const solution = q.solutions && answerVisible ? buildSolution(q, this.data.language) : null
    this.setData({ question: q, solution, current: i, selected, submitted: !!r.submitted, showAnswer: answerVisible, options, answerText: q.answer.join('、'), explanationText: q.explanation || '暂无解析', explanationSource: isAiExplanation ? 'AI生成解析' : '', explanationNotice: isAiExplanation ? '内容仅供学习参考，可能存在遗漏或偏差，请以正式规定和人工核对结果为准。' : '', resultText: r.submitted ? (r.correct ? '回答正确' : '回答错误') : '', typeLabel: ({ single: '单选题', multiple: '多选题', true_false: '判断题' })[q.type] || '题目', progressText: (i + 1) + ' / ' + this.list.length, trueClass: trueCorrect ? 'correct' : (selected.indexOf('正确') >= 0 ? 'selected' : ''), falseClass: falseCorrect ? 'correct' : (selected.indexOf('错误') >= 0 ? 'selected' : ''), trueWrongClass: markIncorrectTfOption && !trueCorrect ? 'wrong' : '', falseWrongClass: markIncorrectTfOption && !falseCorrect ? 'wrong' : '', favoriteClass: favorite ? 'active' : '', favoriteIcon: favorite ? '★' : '☆', noteText: note ? note.content : '', practiceMode: this.practiceMode })
  },
  onChange(e) {
    // Button navigation has already rendered the target before swiper acknowledges it.
    if (e.detail.source !== '') this.goTo(e.detail.current)
  },
  goTo(i) {
    if (!this.list[i] || i === this.data.current) return
    this.savePosition(i)
    this.render(i)
  },
  savePosition(i) { if (this.mode !== 'chapter') return; const positions = s.get('practicePositions', {}); positions[this.chapter] = i; s.set('practicePositions', positions) },
  select(e) {
    if (this.data.submitted || this.practiceMode === 'recite') return
    const key = e.currentTarget.dataset.key; let selected = this.data.selected.slice()
    if (this.data.question.type === 'multiple') selected = selected.indexOf(key) >= 0 ? selected.filter(x => x !== key) : selected.concat(key); else selected = [key]
    const records = s.get('questionRecords', {})
    const id = this.data.question.id
    if (records[id] && records[id].submitted) return this.render(this.data.current)
    records[id] = { selected }
    s.set('questionRecords', records)
    this.render(this.data.current)
  },
  submit() {
    if (this.data.submitted || this.practiceMode === 'recite') return
    const selected = this.data.selected; if (!selected.length) return wx.showToast({ title: '请选择答案', icon: 'none' })
    const q = this.data.question; const correct = selected.slice().sort().join('') === q.answer.slice().sort().join(''); const records = s.get('questionRecords', {}); const wasSubmitted = records[q.id] && records[q.id].submitted
    if (wasSubmitted) return this.render(this.data.current)
    records[q.id] = { selected, submitted: true, correct }; s.set('questionRecords', records)
    const st = s.get('stats', { done: 0, correct: 0 })
    st.done++
    if (correct) st.correct++
    s.set('stats', st)
    let wrong = s.get('wrongIds', []); if (correct) wrong = wrong.filter(id => id !== q.id); else if (wrong.indexOf(q.id) < 0) wrong.push(q.id); s.set('wrongIds', wrong)
    this.render(this.data.current)
  },
  previous() { if (this.data.current > 0) this.goTo(this.data.current - 1) },
  next() { if (this.data.current < this.list.length - 1) this.goTo(this.data.current + 1) },
  toggleAnswer() {
    const visible = !this.data.showAnswer
    this.answerVisibility[this.data.question.id] = visible
    const q = this.data.question
    this.setData({ showAnswer: visible, solution: visible && q.solutions ? buildSolution(q, this.data.language) : null })
  },
  openOriginal() {
    const meta = this.data.question.meta
    wx.navigateTo({
      url: '/original/' + meta.code + '/source?n=' + meta.sourceNumber,
      fail: () => wx.showToast({ title: '原页加载失败，请检查网络后重试', icon: 'none' })
    })
  },
  changeLanguage(e) {
    const language = e.currentTarget.dataset.language
    if (!this.data.question.solutions || language === this.data.language) return
    this.setData({ language, solution: buildSolution(this.data.question, language) })
  },
  toggleTranslation() {
    this.setData({ translationCollapsed: !this.data.translationCollapsed })
  },
  togglePracticeMode(e) {
    this.practiceMode = e.currentTarget.dataset.mode
    s.set('practiceMode', this.practiceMode)
    this.answerVisibility = {}
    this.render(this.data.current)
  },
  toggleFavorite() {
    const id = this.data.question.id
    let ids = s.get('favoriteIds', [])
    const favorite = ids.indexOf(id) >= 0
    ids = favorite ? ids.filter(item => item !== id) : ids.concat(id)
    s.set('favoriteIds', ids)
    this.setData({ favoriteClass: favorite ? '' : 'active', favoriteIcon: favorite ? '☆' : '★' })
    wx.showToast({ title: favorite ? '已取消收藏' : '已收藏', icon: 'none' })
  },
  openNote() { this.setData({ noteEditorOpen: true, noteDraft: this.data.noteText }) },
  closeNote() { this.setData({ noteEditorOpen: false }) },
  stopPropagation() {},
  onNoteInput(e) { this.setData({ noteDraft: e.detail.value }) },
  saveNote() {
    const id = this.data.question.id
    const content = this.data.noteDraft.trim()
    try {
      s.saveNote(id, content)
    } catch (error) {
      return wx.showToast({ title: '笔记未保存，请检查存储空间后重试', icon: 'none' })
    }
    this.setData({ noteText: content, noteEditorOpen: false })
    wx.showToast({ title: content ? '笔记已保存' : '笔记已删除', icon: 'none' })
  },
  openAnswerCard() {
    const chapter = this.data.question ? this.data.question.chapter : this.chapter
    const pages = getCurrentPages()
    const previous = pages[pages.length - 2]
    if (previous && previous.route === 'pages/answer-card/answer-card') {
      previous.requestedChapter = chapter
      return wx.navigateBack()
    }
    this.refreshAfterCard = true
    wx.navigateTo({ url: '/pages/answer-card/answer-card?chapter=' + encodeURIComponent(chapter || '') })
  }
})
