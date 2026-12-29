const s = require('../../utils/storage')

Page({
  data: { chapters: [], activeChapter: '全部', items: [], total: 0 },

  onShow() {
    const questions = getApp().globalData.questions
    const favoriteIds = s.get('favoriteIds', [])
    const chapterIndexes = {}
    const chapterCounts = {}
    questions.forEach(question => {
      const index = chapterCounts[question.chapter] || 0
      chapterIndexes[question.id] = index
      chapterCounts[question.chapter] = index + 1
    })
    this.allItems = questions.filter(question => favoriteIds.indexOf(question.id) >= 0).map(question => {
      const { id, chapter, section, type } = question
      return { id, chapter, section, type, question: question.question, chapterIndex: chapterIndexes[id] }
    })
    const names = []
    this.allItems.forEach(item => { if (names.indexOf(item.chapter) < 0) names.push(item.chapter) })
    const activeChapter = this.data.activeChapter !== '全部' && names.indexOf(this.data.activeChapter) < 0 ? '全部' : this.data.activeChapter
    this.setData({ chapters: ['全部'].concat(names), activeChapter, total: this.allItems.length })
    this.applyFilter(activeChapter)
  },

  selectChapter(event) {
    const activeChapter = event.currentTarget.dataset.chapter
    this.setData({ activeChapter })
    this.applyFilter(activeChapter)
  },

  applyFilter(chapter) {
    this.setData({ items: chapter === '全部' ? this.allItems : this.allItems.filter(item => item.chapter === chapter) })
  },

  openQuestion(event) {
    const item = this.data.items[event.currentTarget.dataset.index]
    wx.navigateTo({ url: '/pages/practice/practice?mode=chapter&chapter=' + encodeURIComponent(item.chapter) + '&index=' + item.chapterIndex })
  },

  removeFavorite(event) {
    const item = this.data.items[event.currentTarget.dataset.index]
    const ids = s.get('favoriteIds', []).filter(id => id !== item.id)
    s.set('favoriteIds', ids)
    this.onShow()
  }
})
