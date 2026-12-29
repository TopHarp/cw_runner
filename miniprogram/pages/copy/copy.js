const { playCode, initAudioFiles, isAudioReady, activateAudio, DEFAULT_WPM, textToCode, generateRandomCallsign } = require('../../utils/cw.js')

const PHRASE_TEMPLATES = [
  { label: 'CQ CQ CQ DE {CALLSIGN} K', hasCallsign: true },
  { label: 'DE {CALLSIGN} GM UR RST 599', hasCallsign: true },
  { label: 'DE {CALLSIGN} FB ON UR 599', hasCallsign: true },
  { label: 'R RPT UR NAME IS', hasCallsign: false },
  { label: 'UR RST IS 599', hasCallsign: false },
  { label: 'MY QTH IS BEIJING', hasCallsign: false },
  { label: 'MY NAME IS LILY', hasCallsign: false },
  { label: 'RIG IS ICOM 7300', hasCallsign: false },
  { label: 'ANT IS DIPOLE', hasCallsign: false },
  { label: 'PWR IS 100W', hasCallsign: false },
  { label: 'QSL PSE', hasCallsign: false },
  { label: '73 TU ES GB', hasCallsign: false },
  { label: 'QRZ', hasCallsign: false },
  { label: 'QTH?', hasCallsign: false },
  { label: 'NAME?', hasCallsign: false },
  { label: 'AGN PSE', hasCallsign: false },
  { label: 'UR CALL?', hasCallsign: false },
  { label: 'GM ES TNX FER QSO', hasCallsign: false }
]

Page({
  data: {
    currentText: '',
    currentCode: '',
    wpm: DEFAULT_WPM,
    isPlaying: false,
    audioReady: false,
    selectedIndex: -1,
    showAnswer: false,
    phrases: []
  },

  audioActivated: false,

  async onLoad() {
    try {
      await initAudioFiles()
      this.setData({ audioReady: true })
    } catch (err) {
      console.error('音频加载失败', err)
      wx.showToast({ title: '音频加载失败', icon: 'none' })
    }

    // 页面打开时自动生成一个呼号及对应的常用语句，但暂不播放
    this._generateCallsign(false)
  },

  onUnload() {
    this._stopPlayState()
  },

  // ==================== 音频控制 ====================

  _ensureAudioActivated() {
    if (this.audioActivated) return
    this.audioActivated = true
    activateAudio().catch(err => {
      console.error('音频激活失败', err)
      this.audioActivated = false
    })
  },

  _stopPlayState() {
    this.setData({ isPlaying: false })
  },

  async _play(code) {
    if (!code) return

    if (!isAudioReady()) {
      wx.showToast({ title: '音频未就绪', icon: 'none' })
      return
    }

    this._ensureAudioActivated()
    this.setData({ isPlaying: true })

    try {
      await playCode(code, this.data.wpm)
    } catch (err) {
      console.error('播放失败', err)
      wx.showToast({ title: '播放失败', icon: 'none' })
    } finally {
      this.setData({ isPlaying: false })
    }
  },

  // ==================== 呼号生成与回放 ====================

  _buildPhrases(callsign) {
    return PHRASE_TEMPLATES.map(template => {
      const text = template.hasCallsign
        ? template.label.replace('{CALLSIGN}', callsign)
        : template.label
      return { label: text, text }
    })
  },

  _generateCallsign(shouldPlay = true) {
    const callsign = generateRandomCallsign()
    const code = textToCode(callsign)
    const phrases = this._buildPhrases(callsign)

    this.setData({
      currentText: callsign,
      currentCode: code,
      selectedIndex: -1,
      phrases
    })

    if (shouldPlay) {
      this._play(code)
    }
  },

  onGenerate() {
    this._generateCallsign(true)
  },

  onReplay() {
    const { currentCode } = this.data
    if (!currentCode) {
      wx.showToast({ title: '请先生成呼号', icon: 'none' })
      return
    }
    this._play(currentCode)
  },

  onWpmChange(e) {
    const wpm = parseInt(e.detail.value) || DEFAULT_WPM
    this.setData({ wpm })
  },

  onToggleAnswer() {
    this.setData({ showAnswer: !this.data.showAnswer })
  },

  // ==================== 常用语句 ====================

  onPhraseTap(e) {
    const index = e.currentTarget.dataset.index
    const phrase = this.data.phrases[index]
    if (!phrase) return

    const code = textToCode(phrase.text)
    this.setData({
      selectedIndex: index,
      currentText: phrase.text,
      currentCode: code
    })

    this._play(code)
  }
})
