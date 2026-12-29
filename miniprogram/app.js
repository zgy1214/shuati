const catalog = require('./data/banks')
App({
  globalData: { questions: [], bankId: catalog.defaultId, bank: catalog.banks[0], banks: catalog.banks },
  onLaunch() {
    const active = wx.getStorageSync('activeBankId')
    const saved = active === 'cfa-l1-preview' ? 'cfa-l1' : active
    this.selectBank(catalog.banks.some(bank => bank.id === saved) ? saved : catalog.defaultId)
  },
  selectBank(id) {
    const bank = catalog.banks.find(item => item.id === id)
    if (!bank) return false
    let questions = catalog.load(id)
    // Preserve the original application's optional local question-bank override.
    if (id === catalog.defaultId) {
      const stored = wx.getStorageSync('questions')
      if (Array.isArray(stored) && stored.length) questions = stored
    }
    wx.setStorageSync('activeBankId', id)
    this.globalData.bankId = id
    this.globalData.bank = bank
    this.globalData.questions = questions
    return true
  }
})
