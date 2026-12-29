const s = require('../../utils/storage')
Page({
  data: { banks: [], bankIndex: 0, bankName: '', bankDescription: '', total: 0, done: 0, accuracy: 0, progress: 0, wrongCount: 0, favoriteCount: 0, noteCount: 0 },
  onShow() {
    const app = getApp().globalData
    const st = s.get('stats', { done: 0, correct: 0 })
    const total = app.questions.length
    this.setData({ banks: app.banks, bankIndex: app.banks.findIndex(bank => bank.id === app.bankId), bankName: app.bank.name, bankDescription: app.bank.description, total, done: st.done, accuracy: st.done ? Math.round(st.correct / st.done * 100) : 0, progress: total ? Math.min(100, Math.round(st.done / total * 100)) : 0, wrongCount: s.get('wrongIds', []).length, favoriteCount: s.get('favoriteIds', []).length, noteCount: Object.keys(s.getNotes()).length })
    wx.setNavigationBarTitle({ title: '刷题 · ' + app.bank.shortName })
  },
  switchBank(event) {
    const bank = this.data.banks[Number(event.detail.value)]
    if (!bank || bank.id === getApp().globalData.bankId) return
    if (getApp().selectBank(bank.id)) {
      // Discard old pages so their callbacks cannot write into the new bank.
      wx.reLaunch({ url: '/pages/home/home' })
    }
  },
  start() { wx.navigateTo({ url: '/pages/chapters/chapters' }) },
  random() { wx.navigateTo({ url: '/pages/practice/practice?mode=random' }) },
  openAnswerCard() { wx.navigateTo({ url: '/pages/answer-card/answer-card' }) },
  openFavorites() { wx.navigateTo({ url: '/pages/favorites/favorites' }) },
  openNotes() { wx.navigateTo({ url: '/pages/notes/notes' }) },
  openWrong() { wx.switchTab({ url: '/pages/wrong/wrong' }) }
})
