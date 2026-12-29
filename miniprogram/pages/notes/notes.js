const s = require('../../utils/storage')
const PAGE_SIZE = 40

function formatTime(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const pad = value => ('0' + value).slice(-2)
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}

Page({
  data: { chapters: [], activeChapter: '全部', items: [], total: 0 },

  onShow() {
    const questions = getApp().globalData.questions
    const notes = s.getNotes()
    const chapterIndexes = {}
    const chapterCounts = {}
    questions.forEach(question => {
      const index = chapterCounts[question.chapter] || 0
      chapterIndexes[question.id] = index
      chapterCounts[question.chapter] = index + 1
    })
    this.allItems = questions.filter(question => notes[question.id] && notes[question.id].content).map(question => {
      return {
        id: question.id,
        chapter: question.chapter,
        section: question.section,
        question: question.question,
        content: notes[question.id].content,
        updatedAt: notes[question.id].updatedAt || 0,
        updatedText: formatTime(notes[question.id].updatedAt),
        chapterIndex: chapterIndexes[question.id]
      }
    }).sort((a, b) => b.updatedAt - a.updatedAt)
    const names = []
    this.allItems.forEach(item => { if (names.indexOf(item.chapter) < 0) names.push(item.chapter) })
    const activeChapter = this.data.activeChapter !== '全部' && names.indexOf(this.data.activeChapter) < 0 ? '全部' : this.data.activeChapter
    this.setData({ chapters: ['全部'].concat(names), activeChapter, total: this.allItems.length })
    this.applyFilter(activeChapter, this.data.items.length)
  },

  selectChapter(event) {
    const activeChapter = event.currentTarget.dataset.chapter
    this.setData({ activeChapter })
    this.applyFilter(activeChapter)
  },

  applyFilter(chapter, restoreCount = 0) {
    this.filtered = chapter === '全部' ? this.allItems : this.allItems.filter(item => item.chapter === chapter)
    this.setData({ items: this.filtered.slice(0, PAGE_SIZE) })
    // Restore a previously loaded list in bounded updates when returning from practice.
    for (let i = PAGE_SIZE; i < Math.min(restoreCount, this.filtered.length); i += PAGE_SIZE) {
      this.appendPage(i)
    }
  },

  appendPage(start) {
    const update = {}
    this.filtered.slice(start, start + PAGE_SIZE).forEach((item, index) => {
      update['items[' + (start + index) + ']'] = item
    })
    this.setData(update)
  },

  onReachBottom() {
    if (this.data.items.length < this.filtered.length) this.appendPage(this.data.items.length)
  },

  openQuestion(event) {
    const item = this.data.items[event.currentTarget.dataset.index]
    wx.navigateTo({ url: '/pages/practice/practice?mode=chapter&chapter=' + encodeURIComponent(item.chapter) + '&index=' + item.chapterIndex })
  },

  removeNote(event) {
    const item = this.data.items[event.currentTarget.dataset.index]
    wx.showModal({
      title: '删除笔记',
      content: '确定删除这条笔记吗？',
      success: result => {
        if (!result.confirm) return
        try {
          s.saveNote(item.id, '')
        } catch (error) {
          return wx.showToast({ title: '笔记删除失败，请重试', icon: 'none' })
        }
        this.onShow()
      }
    })
  }
})
