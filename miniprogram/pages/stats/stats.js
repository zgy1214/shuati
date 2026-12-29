const s = require('../../utils/storage')
Page({
  data: { stats: { done: 0, correct: 0 }, accuracy: 0, wrong: 0, bankName: '' },
  onShow() {
    const st = s.get('stats', { done: 0, correct: 0 })
    this.setData({ stats: st, accuracy: st.done ? Math.round(st.correct / st.done * 100) : 0, wrong: s.get('wrongIds', []).length, bankName: getApp().globalData.bank.name })
  },
  reset() {
    wx.showModal({ title: '重置当前题库进度', content: '将清空当前题库的答题记录、章节进度和错题，保留收藏和笔记。其他题库不受影响。', success: result => {
      if (result.confirm) {
        s.set('stats', { done: 0, correct: 0 })
        s.set('wrongIds', [])
        s.set('questionRecords', {})
        s.set('practicePositions', {})
        this.onShow()
      }
    } })
  }
})
