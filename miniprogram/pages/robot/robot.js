const { PaddleKeyer, playCode, setAudioEnabled, activateAudio, DEFAULT_WPM, setWordGapUnits, getWordGapUnits, codeToText, textToCode, generateRandomCallsign } = require('../../utils/cw.js')

const STATUS = {
  IDLE: { key: 'IDLE', text: '等待开始' },
  USER_CQ_SENT: { key: 'USER_CQ_SENT', text: '已发起 CQ，等待机器人回复' },
  ROBOT_CQ_SENT: { key: 'ROBOT_CQ_SENT', text: '机器人已发 CQ，请抄收呼号' },
  QSO_ACTIVE: { key: 'QSO_ACTIVE', text: '通联中，可继续发送' }
}

const RESPONSE_TEMPLATES = {
  cqReply: ['{LOCAL} DE {ROBOT} UR RST 599 BK', '{LOCAL} DE {ROBOT} FB ON UR 599 BK'],
  callsignConfirm: ['{LOCAL} DE {ROBOT} R UR RST 599 BK', '{LOCAL} DE {ROBOT} FB UR 599 BK'],
  rstQuestion: ['{LOCAL} DE {ROBOT} UR RST 599 BK', '{LOCAL} DE {ROBOT} RST 599 BK'],
  nameQuestion: ['{LOCAL} DE {ROBOT} NAME IS BOB BK', '{LOCAL} DE {ROBOT} OP IS BOB BK'],
  qthQuestion: ['{LOCAL} DE {ROBOT} QTH IS BEIJING BK', '{LOCAL} DE {ROBOT} QTH BEIJING BK'],
  rigQuestion: ['{LOCAL} DE {ROBOT} RIG IS ICOM 7300 BK'],
  ack: ['{LOCAL} DE {ROBOT} R BK', '{LOCAL} DE {ROBOT} FB BK', '{LOCAL} DE {ROBOT} OK BK'],
  notHeard: ['AGN PSE', '{LOCAL} DE {ROBOT} QSB PSE AGN BK', '{LOCAL} DE {ROBOT} SRY AGN PSE BK'],
  close: ['73 TU ES GB', 'QSL TU 73']
}

Page({
  data: {
    localCallsign: '',
    robotCallsign: '',
    status: 'IDLE',
    statusText: '等待开始',
    messages: [],
    timingText: '',
    wpm: DEFAULT_WPM,
    isLeftPressed: false,
    isRightPressed: false,
    flashDit: false,
    flashDah: false,
    audioEnabled: false,
    vibrateEnabled: false,
    wordGapUnits: getWordGapUnits(),
    lastRobotCode: '',
    audioReady: false
  },

  paddleKeyer: null,
  audioActivated: false,

  async onLoad() {
    // 读取保存的本机呼号
    const savedCallsign = wx.getStorageSync('cw_local_callsign')
    let localCallsign = savedCallsign || generateRandomCallsign()

    this.setData({ localCallsign })

    try {
      this.paddleKeyer = new PaddleKeyer({
        unitMs: Math.round(1200 / this.data.wpm),
        insertLetterGap: true,
        insertWordGap: false,
        wordGapUnits: 6,
        onTimingUpdate: (text) => {
          this.setData({ timingText: text })
        },
        onToneStart: (element) => {
          this.setData({
            isLeftPressed: element === 'dit',
            isRightPressed: element === 'dah',
            flashDit: element === 'dit',
            flashDah: element === 'dah'
          })
        },
        onToneEnd: (element) => {
          this.setData({
            isLeftPressed: false,
            isRightPressed: false,
            flashDit: false,
            flashDah: false
          })
        },
        onVibrate: (element) => {
          if (this.data.vibrateEnabled) {
            wx.vibrateShort()
          }
        }
      })

      await this.paddleKeyer.init()
      setAudioEnabled(false)
      this.setData({ audioReady: true })
    } catch (err) {
      console.error('PaddleKeyer 初始化失败', err)
      wx.showToast({ title: '音频加载失败', icon: 'none' })
    }
  },

  onUnload() {
    if (this.paddleKeyer) {
      this.paddleKeyer.clear()
    }
  },

  // ==================== 呼号设置 ====================

  onLocalCallsignInput(e) {
    let value = e.detail.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
    this.setData({ localCallsign: value })
    wx.setStorageSync('cw_local_callsign', value)
  },

  onRandomLocalCallsign() {
    const callsign = generateRandomCallsign()
    this.setData({ localCallsign: callsign })
    wx.setStorageSync('cw_local_callsign', callsign)
  },

  _generateRobotCallsign() {
    return generateRandomCallsign()
  },

  _validateCallsign(callsign) {
    return /^[A-Z]{2}\d[A-Z]{3}$/.test(callsign)
  },

  // ==================== 启动流程 ====================

  async onCqCall() {
    const local = this._ensureLocalCallsign()
    if (!local) return

    const robot = this._generateRobotCallsign()
    this.setData({ robotCallsign: robot })

    const text = `CQ CQ DE ${local} K`
    this._addMessage('local', text)
    this._setStatus('USER_CQ_SENT')

    // 播放本机 CQ 后机器人回复
    const code = textToCode(text)
    await this._playCode(code)
    this._robotReply('cqReply')
    this._setStatus('QSO_ACTIVE')
  },

  onReceiveCall() {
    const local = this._ensureLocalCallsign()
    if (!local) return

    const robot = this._generateRobotCallsign()
    this.setData({ robotCallsign: robot })

    this._setStatus('ROBOT_CQ_SENT')
    this._sendRobotMessage(this._fillTemplate('CQ CQ DE {ROBOT} K'))
  },

  onRepeat() {
    if (this.data.lastRobotCode) {
      this._playCode(this.data.lastRobotCode)
    }
  },

  _ensureLocalCallsign() {
    let local = this.data.localCallsign.trim().toUpperCase()
    if (!local) {
      local = generateRandomCallsign()
      this.setData({ localCallsign: local })
      wx.setStorageSync('cw_local_callsign', local)
    }
    return local
  },

  _ensureRobotCallsign() {
    let robot = this.data.robotCallsign
    if (!robot) {
      robot = this._generateRobotCallsign()
      this.setData({ robotCallsign: robot })
    }
    return robot
  },

  _setStatus(statusKey) {
    const status = STATUS[statusKey]
    if (status) {
      this.setData({ status: statusKey, statusText: status.text })
    }
  },

  // ==================== 发送与解析 ====================

  onSend() {
    const { timingText } = this.data
    if (!timingText || timingText.length === 0) {
      wx.showToast({ title: '请先输入电码', icon: 'none' })
      return
    }

    const text = codeToText(timingText)
    if (!text) {
      wx.showToast({ title: '无法识别当前电码', icon: 'none' })
      return
    }

    this._addMessage('local', text, timingText)
    this.paddleKeyer.clear()

    // 机器人决策
    this._robotThinkAndReply(text)
  },

  onDelete() {
    const { timingText } = this.data
    if (!timingText || timingText.length === 0) {
      return
    }
    const newText = timingText.slice(0, -1)
    if (this.paddleKeyer) {
      this.paddleKeyer._cancelGapTimer()
      this.paddleKeyer.restoreTiming(newText)
    }
    this.setData({ timingText: newText })
  },

  onDeleteLongPress() {
    this._startFastDelete()
  },

  onDeleteLongEnd() {
    this._stopFastDelete()
  },

  _startFastDelete() {
    if (this._fastDeleteTimer) return
    this._doFastDeleteTick()
    this._fastDeleteTimer = setInterval(() => {
      this._doFastDeleteTick()
    }, 120)
  },

  _stopFastDelete() {
    if (this._fastDeleteTimer) {
      clearInterval(this._fastDeleteTimer)
      this._fastDeleteTimer = null
    }
  },

  _doFastDeleteTick() {
    const { timingText } = this.data
    if (!timingText || timingText.length === 0) {
      this._stopFastDelete()
      return
    }
    const newText = timingText.slice(0, -1)
    if (this.paddleKeyer) {
      this.paddleKeyer._cancelGapTimer()
      this.paddleKeyer.restoreTiming(newText)
    }
    this.setData({ timingText: newText })
  },

  _robotThinkAndReply(userText) {
    // 确保机器人呼号已生成（用户可能直接通过电键发报，未点击启动按钮）
    const robot = this._ensureRobotCallsign()
    const upper = userText.toUpperCase()

    // 优先从用户报文中提取呼号，并同步更新页面上的本机呼号
    const messageLocal = this._extractUserCallsign(upper, robot)
    if (messageLocal && messageLocal !== this.data.localCallsign) {
      this.setData({ localCallsign: messageLocal })
      wx.setStorageSync('cw_local_callsign', messageLocal)
    }
    const local = messageLocal || this.data.localCallsign

    // 1. 简单确认/结束语（R、RR、TU、QSL、OK、K、73）
    if (/^(R|RR|TU|QSL|OK|K|73)$/.test(upper)) {
      this._robotReply(upper === '73' ? 'close' : 'ack', local)
      return
    }

    // 2. 呼叫了机器人呼号（优先级最高，避免呼号中含 CQ 时误判）
    if (robot && upper.includes(robot)) {
      this._setStatus('QSO_ACTIVE')
      this._robotReply('callsignConfirm', local)
      return
    }

    // 3. 主动 CQ（必须以 CQ 开头）
    if (this._hasCQ(upper, local)) {
      this._setStatus('QSO_ACTIVE')
      this._robotReply('cqReply', local)
      return
    }

    // 4. 在"机器人已发 CQ"状态下，用户回复任意呼号即视为抄收成功
    if (this.data.status === 'ROBOT_CQ_SENT' && robot) {
      if (this._hasCallsign(upper)) {
        this._setStatus('QSO_ACTIVE')
        this._robotReply('callsignConfirm', local)
        return
      }
      this._sendRobotMessage(this._fillTemplate('CQ CQ DE {ROBOT} K'))
      return
    }

    // 5. 用户只发本机呼号或呼号+K，视为结束/确认
    const localUpper = local.toUpperCase()
    if (localUpper && (upper === localUpper || upper === `${localUpper}K` || upper === `${localUpper} K`)) {
      this._robotReply('close', local)
      this._setStatus('IDLE')
      return
    }

    // 6. 多意图分析
    const intents = this._extractIntents(upper)

    // 7. 信号报告回复（结束语，优先级高于普通问答）
    if (intents.includes('rstAnswer')) {
      this._robotReply('close', local)
      this._setStatus('IDLE')
      return
    }

    // 8. 多意图问答组合
    const combinedText = this._buildCombinedResponse(intents, local)
    if (combinedText) {
      this._sendRobotMessage(combinedText)
      return
    }

    // 9. 没听清 / 疑问 / 未知内容
    if (intents.includes('notHeard') || upper.includes('?') || upper.includes('QRZ') || upper.includes('AGN')) {
      this._robotReply('notHeard', local)
      return
    }

    // 10. 完全未知
    this._robotReply('notHeard', local)
  },

  // ==================== 意图识别辅助方法 ====================

  _hasCQ(text, local) {
    return text.startsWith('CQ')
  },

  _hasCallsign(text) {
    return /[A-Z]{2}\d[A-Z]{3}/.test(text)
  },

  // 从用户报文中提取呼号，返回不是机器人呼号的那个
  _extractUserCallsign(text, robot) {
    const matches = text.match(/[A-Z]{2}\d[A-Z]{3}/g) || []
    return matches.find(c => c !== robot) || null
  },

  _extractIntents(text) {
    const intents = []

    // RST：含 599/5NN 视为回答；只有 RST 则判断是问还是答
    if (text.includes('599') || text.includes('5NN')) {
      intents.push('rstAnswer')
    } else if (text.includes('RST')) {
      intents.push(this._isQuestion(text, 'RST') ? 'rstQuestion' : 'rstAnswer')
    }

    // NAME
    if (text.includes('NAME')) {
      intents.push(this._isQuestion(text, 'NAME') ? 'nameQuestion' : 'nameAnswer')
    }

    // QTH
    if (text.includes('QTH')) {
      intents.push(this._isQuestion(text, 'QTH') ? 'qthQuestion' : 'qthAnswer')
    }

    // RIG
    if (text.includes('RIG')) {
      intents.push(this._isQuestion(text, 'RIG') ? 'rigQuestion' : 'rigAnswer')
    }

    // 强疑问词
    if (text.includes('?') || text.includes('QRZ') || text.includes('AGN')) {
      intents.push('notHeard')
    }

    return intents
  },

  // 判断某个关键词在文本中是"问"还是"答"
  _isQuestion(text, keyword) {
    const idx = text.indexOf(keyword)
    if (idx === -1) return false
    const after = text.slice(idx + keyword.length)
    // 后面紧跟 ? 是疑问
    if (after.startsWith('?')) return true
    // 后面为空或只有结尾标志 K / DE 等，视为疑问
    if (!after || /^[KDE]*$/.test(after)) return true
    // 否则视为回答/陈述
    return false
  },

  _buildCombinedResponse(intents, localOverride) {
    const parts = []
    let hasAck = false

    // 回答类：需要确认
    if (intents.includes('nameAnswer') || intents.includes('qthAnswer') || intents.includes('rigAnswer')) {
      hasAck = true
    }

    // 疑问类：提供信息
    if (intents.includes('nameQuestion')) parts.push('NAME IS BOB')
    if (intents.includes('qthQuestion')) parts.push('QTH IS BEIJING')
    if (intents.includes('rigQuestion')) parts.push('RIG IS ICOM 7300')
    if (intents.includes('rstQuestion')) parts.push('UR RST 599')

    if (parts.length === 0) {
      // 只有回答类（如 NAMEBOB），回复 R
      if (hasAck) {
        return this._fillTemplate('{LOCAL} DE {ROBOT} R BK', localOverride)
      }
      return null
    }

    // 组合：确认 + 信息
    const prefix = hasAck ? 'R' : ''
    const body = parts.join(' ')
    if (prefix) {
      return this._fillTemplate(`{LOCAL} DE {ROBOT} ${prefix} ${body} BK`, localOverride)
    }
    return this._fillTemplate(`{LOCAL} DE {ROBOT} ${body} BK`, localOverride)
  },

  // ==================== 机器人回复 ====================

  _robotReply(templateKey, localOverride) {
    const templates = RESPONSE_TEMPLATES[templateKey] || RESPONSE_TEMPLATES.notHeard
    const template = templates[Math.floor(Math.random() * templates.length)]
    const text = this._fillTemplate(template, localOverride)
    this._sendRobotMessage(text)
  },

  _fillTemplate(template, localOverride) {
    return template
      .replace(/{LOCAL}/g, localOverride || this.data.localCallsign)
      .replace(/{ROBOT}/g, this.data.robotCallsign)
  },

  _sendRobotMessage(text) {
    const code = textToCode(text)
    console.log('[机器人发送]', { text, code, wpm: this.data.wpm })
    this._addMessage('robot', text, code)
    this.setData({ lastRobotCode: code })
    this._playCode(code)
  },

  async _playCode(code) {
    if (!code || code.length === 0) {
      console.warn('机器人回复电码为空，跳过播放')
      return
    }
    await this._ensureAudioActivated()
    return playCode(code, this.data.wpm).catch(err => {
      console.error('播放失败', err)
      wx.showToast({ title: '播放失败', icon: 'none' })
    })
  },

  async _ensureAudioActivated() {
    if (this.audioActivated) return
    this.audioActivated = true
    try {
      await activateAudio()
    } catch (err) {
      console.error('音频激活失败', err)
      this.audioActivated = false
    }
  },

  onFirstTouch() {
    this._ensureAudioActivated()
  },

  // ==================== 对话记录 ====================

  _addMessage(role, text, code) {
    const id = Date.now().toString()
    const message = {
      id,
      role,
      text,
      code: code || textToCode(text),
      showDetail: false
    }
    this.setData({
      messages: [...this.data.messages, message],
      lastMessageId: `msg-${id}`
    })
  },

  onMessageTap(e) {
    const id = e.currentTarget.dataset.id
    const message = this.data.messages.find(m => m.id === id)
    if (message && message.code) {
      this._playCode(message.code)
    }
  },

  onToggleDetail(e) {
    const id = e.currentTarget.dataset.id
    const messages = this.data.messages.map(m => {
      if (m.id === id) {
        return { ...m, showDetail: !m.showDetail }
      }
      return m
    })
    this.setData({ messages })
  },

  // ==================== Paddle 事件 ====================

  onLeftPress() {
    if (!this.paddleKeyer || !this.paddleKeyer.isReady()) return
    this._ensureAudioActivated()
    this.paddleKeyer.pressLeft()
  },

  onLeftRelease() {
    if (!this.paddleKeyer) return
    this.paddleKeyer.releaseLeft()
  },

  onRightPress() {
    if (!this.paddleKeyer || !this.paddleKeyer.isReady()) return
    this._ensureAudioActivated()
    this.paddleKeyer.pressRight()
  },

  onRightRelease() {
    if (!this.paddleKeyer) return
    this.paddleKeyer.releaseRight()
  },

  // ==================== 设置开关 ====================

  onWpmChange(e) {
    const newWpm = e.detail.value
    this.setData({ wpm: newWpm })
    if (this.paddleKeyer) {
      this.paddleKeyer.updateWpm(newWpm)
    }
  },

  onWordGapChange(e) {
    const units = parseInt(e.detail.value)
    this.setData({ wordGapUnits: units })
    setWordGapUnits(units)
  },

  onAudioToggle() {
    const newState = !this.data.audioEnabled
    setAudioEnabled(newState)
    this.setData({ audioEnabled: newState })
  },

  onVibrateToggle() {
    const newState = !this.data.vibrateEnabled
    this.setData({ vibrateEnabled: newState })
    if (newState) {
      wx.vibrateShort()
    }
  }
})
