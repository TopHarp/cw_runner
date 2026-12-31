const { playCode, initAudioFiles, isAudioReady, activateAudio, textToCode, DEFAULT_WPM } = require('../../utils/cw.js')

// ==================== 关卡配置 ====================
// 共 10 关，第 N 关播放 N 个字符；第 1 关播放 2 遍，其余 1 遍；每关目标 50 分
const LEVEL_CONFIG = Array.from({ length: 10 }, (_, i) => ({
  length: i + 1,
  plays: i === 0 ? 2 : 1,
  target: 50
}))

const STORAGE_KEY = 'cw_challenge_state'
const PLAY_DELAY = 500

function generateQuestion(length) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let result = ''
  for (let i = 0; i < length; i++) {
    result += chars[Math.floor(Math.random() * chars.length)]
  }
  return result
}

Page({
  data: {
    // 当前关卡 1-10
    level: 1,
    // 下拉选项：['第 1 关', '第 2 关', ...]
    levelOptions: LEVEL_CONFIG.map((_, i) => `第 ${i + 1} 关`),
    // 当前题目文本
    currentQuestion: '',
    // 用户输入答案
    answer: '',
    // 当前关卡得分
    score: 0,
    // 目标分数
    targetScore: LEVEL_CONFIG[0].target,
    // 游戏状态：idle / playing / answered / levelComplete
    gameStatus: 'idle',
    // 音频播放中
    isPlaying: false,
    // 各关卡最高分
    highScores: {},
    // 提示信息
    message: '',
    // 提示类型：normal / success / error
    messageType: 'normal',
    // 速度
    wpm: DEFAULT_WPM
  },

  audioActivated: false,
  _playTimer: null,

  async onLoad() {
    try {
      await initAudioFiles()
    } catch (err) {
      console.error('音频初始化失败', err)
      wx.showToast({ title: '音频加载失败', icon: 'none' })
    }

    this.loadState()
  },

  onUnload() {
    this._stopPlayState()
    if (this._playTimer) {
      clearTimeout(this._playTimer)
      this._playTimer = null
    }
  },

  // ==================== 状态持久化 ====================

  loadState() {
    try {
      const saved = wx.getStorageSync(STORAGE_KEY)
      if (saved) {
        const level = saved.level || 1
        this.setData({
          level,
          targetScore: LEVEL_CONFIG[level - 1].target,
          highScores: saved.highScores || {},
          wpm: saved.wpm || DEFAULT_WPM
        })
      }
    } catch (err) {
      console.error('读取闯关状态失败', err)
    }
  },

  saveState() {
    try {
      const { level, highScores, wpm } = this.data
      wx.setStorageSync(STORAGE_KEY, { level, highScores, wpm })
    } catch (err) {
      console.error('保存闯关状态失败', err)
    }
  },

  // ==================== 关卡选择 ====================

  onLevelChange(e) {
    const index = parseInt(e.detail.value) || 0
    const level = index + 1
    this._selectLevel(level)
  },

  _selectLevel(level) {
    this.setData({
      level,
      score: 0,
      targetScore: LEVEL_CONFIG[level - 1].target,
      answer: '',
      currentQuestion: '',
      message: '',
      messageType: 'normal',
      gameStatus: 'idle'
    })
    this.saveState()
  },

  onWpmChange(e) {
    const wpm = parseInt(e.detail.value) || DEFAULT_WPM
    this.setData({ wpm })
    this.saveState()
  },

  // ==================== 游戏控制 ====================

  onAnswer() {
    const { currentQuestion, answer, isPlaying } = this.data
    if (isPlaying) return
    if (!currentQuestion) {
      this.nextQuestion()
    } else {
      this._submitAnswer()
    }
  },

  async nextQuestion() {
    const cfg = LEVEL_CONFIG[this.data.level - 1]
    const question = generateQuestion(cfg.length)

    this.setData({
      currentQuestion: question,
      answer: '',
      message: '',
      messageType: 'normal',
      gameStatus: 'playing',
      isPlaying: true
    })

    try {
      await this._playQuestion(question, cfg.plays)
    } catch (err) {
      console.error('播放失败', err)
      wx.showToast({ title: '播放失败', icon: 'none' })
    } finally {
      this.setData({ isPlaying: false })
    }
  },

  async _playQuestion(text, times) {
    if (!isAudioReady()) {
      wx.showToast({ title: '音频未就绪', icon: 'none' })
      return
    }

    this._ensureAudioActivated()
    const code = textToCode(text)

    for (let i = 0; i < times; i++) {
      if (i > 0) {
        await this._sleep(PLAY_DELAY)
      }
      await playCode(code, this.data.wpm)
    }
  },

  _ensureAudioActivated() {
    if (this.audioActivated) return
    this.audioActivated = true
    activateAudio().catch(err => {
      console.error('音频激活失败', err)
      this.audioActivated = false
    })
  },

  onReplay() {
    const { currentQuestion, isPlaying } = this.data
    if (!currentQuestion || isPlaying) return
    this._ensureAudioActivated()
    this.setData({ isPlaying: true })
    this._playQuestion(currentQuestion, 1).finally(() => {
      this.setData({ isPlaying: false })
    })
  },

  _stopPlayState() {
    this.setData({ isPlaying: false })
  },

  _sleep(ms) {
    return new Promise(resolve => {
      this._playTimer = setTimeout(resolve, ms)
    })
  },

  // ==================== 答案输入 ====================

  onKeyInput(e) {
    const char = e.currentTarget.dataset.char
    const maxLen = this.data.currentQuestion.length || 0
    if (!char) return
    if (maxLen > 0 && this.data.answer.length >= maxLen) return
    this.setData({ answer: this.data.answer + char })
  },

  onDelete() {
    this.setData({ answer: this.data.answer.slice(0, -1) })
  },

  _submitAnswer() {
    const { currentQuestion, answer } = this.data
    if (!currentQuestion) return
    if (!answer) {
      wx.showToast({ title: '请先输入答案', icon: 'none' })
      return
    }

    const isCorrect = answer === currentQuestion
    if (isCorrect) {
      this._handleCorrect()
    } else {
      this._handleWrong()
    }
  },

  _handleCorrect() {
    const { level, score, currentQuestion, highScores } = this.data
    const cfg = LEVEL_CONFIG[level - 1]
    const newScore = score + 1
    const newHighScores = { ...highScores, [level]: Math.max(highScores[level] || 0, newScore) }
    const isLevelComplete = newScore >= cfg.target

    this.setData({
      score: newScore,
      highScores: newHighScores,
      message: `${currentQuestion} 正确`,
      messageType: 'success'
    })
    this.saveState()

    if (isLevelComplete) {
      this._handleLevelComplete()
    } else {
      wx.showToast({ title: '正确', icon: 'success', duration: 800 })
      this._playTimer = setTimeout(() => {
        this.nextQuestion()
      }, 1000)
    }
  },

  _handleLevelComplete() {
    const { level } = this.data
    const isLastLevel = level >= LEVEL_CONFIG.length

    if (isLastLevel) {
      wx.showToast({ title: '全部通关！', icon: 'success', duration: 1500 })
      this._playTimer = setTimeout(() => {
        this.setData({
          score: 0,
          answer: '',
          currentQuestion: '',
          message: '',
          messageType: 'normal',
          gameStatus: 'idle'
        })
      }, 1500)
    } else {
      wx.showToast({ title: `第 ${level} 关通关！`, icon: 'success', duration: 1500 })
      this._playTimer = setTimeout(() => {
        this.setData({
          level: level + 1,
          score: 0,
          targetScore: LEVEL_CONFIG[level].target,
          answer: '',
          currentQuestion: '',
          message: '',
          messageType: 'normal',
          gameStatus: 'idle'
        })
        this.saveState()
      }, 1500)
    }
  },

  _handleWrong() {
    this.setData({
      message: '回答错误，再听一遍',
      messageType: 'error',
      answer: '',
      gameStatus: 'playing'
    })

    // 重新播放当前题目
    this._playTimer = setTimeout(() => {
      this.onReplay()
    }, 600)
  }
})
