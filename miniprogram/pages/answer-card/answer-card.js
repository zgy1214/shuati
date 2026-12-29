const s = require('../../utils/storage')

const TYPE_GROUPS = [
  { type: 'single', title: '单选题' },
  { type: 'multiple', title: '多选题' },
  { type: 'true_false', title: '判断题' }
]

Page({
  data: {
    chapters: [],
    activeIndex: 0,
    chapterName: '',
    groups: [],
    total: 0,
    done: 0,
    correct: 0,
    accuracy: 0
  },

  onLoad(options) {
    this.requestedChapter = options.chapter ? decodeURIComponent(options.chapter) : ''
  },

  onShow() {
    const all = getApp().globalData.questions
    this.chapterNames = []
    all.forEach(question => {
      const name = question.chapter || '未分类'
      if (this.chapterNames.indexOf(name) < 0) this.chapterNames.push(name)
    })
    let activeIndex = this.data.activeIndex
    if (this.requestedChapter) {
      const requestedIndex = this.chapterNames.indexOf(this.requestedChapter)
      if (requestedIndex >= 0) activeIndex = requestedIndex
      this.requestedChapter = ''
    }
    activeIndex = Math.max(0, Math.min(activeIndex, this.chapterNames.length - 1))
    const chapters = this.chapterNames.map((name, index) => ({
      name,
      shortName: name.replace(/^第[一二三四五六七八九十]+章\s*/, ''),
      activeClass: index === activeIndex ? 'active' : ''
    }))
    this.setData({ chapters, activeIndex })
    this.renderChapter(activeIndex)
  },

  selectChapter(event) {
    const activeIndex = Number(event.currentTarget.dataset.index)
    const chapters = this.data.chapters.map((chapter, index) => Object.assign({}, chapter, {
      activeClass: index === activeIndex ? 'active' : ''
    }))
    this.setData({ chapters, activeIndex })
    this.renderChapter(activeIndex)
  },

  renderChapter(activeIndex) {
    const chapterName = this.chapterNames[activeIndex]
    if (!chapterName) return
    const records = s.get('questionRecords', {})
    const questions = getApp().globalData.questions.filter(question => question.chapter === chapterName)
    const groups = TYPE_GROUPS.map(group => {
      let displayNumber = 0
      const items = []
      questions.forEach((question, chapterIndex) => {
        if (question.type !== group.type) return
        displayNumber++
        const record = records[question.id] || {}
        let statusClass = 'unanswered'
        let statusText = '未答'
        if (record.submitted) {
          statusClass = record.correct ? 'correct' : 'wrong'
          statusText = record.correct ? '正确' : '错误'
        } else if (record.selected && record.selected.length) {
          statusClass = 'pending'
          statusText = '已选择'
        }
        items.push({ id: question.id, chapterIndex, displayNumber, statusClass, statusText })
      })
      return { type: group.type, title: group.title, items, count: items.length }
    }).filter(group => group.items.length)
    const submitted = questions.filter(question => records[question.id] && records[question.id].submitted)
    const correct = submitted.filter(question => records[question.id].correct).length
    this.setData({
      chapterName,
      groups,
      total: questions.length,
      done: submitted.length,
      correct,
      accuracy: submitted.length ? Math.round(correct / submitted.length * 100) : 0
    })
  },

  openQuestion(event) {
    const chapterIndex = Number(event.currentTarget.dataset.index)
    wx.navigateTo({
      url: '/pages/practice/practice?mode=chapter&chapter=' + encodeURIComponent(this.data.chapterName) + '&index=' + chapterIndex
    })
  }
})
