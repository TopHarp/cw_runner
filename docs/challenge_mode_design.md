# 闯关模式（Challenge Mode）设计方案

## 1. 功能概述

在主页面“模式”菜单中新增**闯关模式**入口。进入闯关页面后，用户选择关卡，点击开始，程序随机播放一段 CW 音频，用户听后输入答案，答对加分，分数达到目标后提示通关。

## 2. 关卡规则

| 关卡 | 每次字符数 | 播放遍数 | 示例 |
|------|------------|----------|------|
| 第 1 关 | 1 个 | 2 遍 | 随机字母/数字 `A` |
| 第 2 关 | 2 个 | 1 遍 | 随机字母/数字 `AB` |
| 第 3 关 | 3 个 | 1 遍 | 随机字母/数字 `AB9` |
| ...  | ...        | ...      | ... |
| 第 10 关 | 10 个 | 1 遍 | 随机字母/数字 `AB9CDE...` |

- 字符来源：A–Z 26 个字母 + 0–9 10 个数字，共 36 个。
- 每关目标分数：**50 分**答对即可通关。
- 全部关卡默认开放，用户可随时通过下拉菜单选择任意关卡。

## 3. 页面流程

```
主页面 → 点击“模式” → 选择“闯关模式”
        ↓
    闯关页面
        ↓
    选择关卡（1-10）
        ↓
    点击“开始”
        ↓
    播放 CW 音频（第 1 关 2 遍，其它 1 遍）
        ↓
    用户在答案框输入字符 → 删除
        ↓
    点击底部“回答”提交答案
        ↓
    答对：加分 + 显示正确提示 + 自动进入下一题
    答错：提示错误 + 自动重播当前题目
        ↓
    分数达到关卡目标 → 提示通关
```

## 4. 交互细节

- **回放**：播放完一遍后，用户可点击“回放”重新听当前题目（仍可继续输入答案）。
- **删除**：删除答案框最后一个字符，可多次删除。
- **回答**：点击底部“回答”按钮提交答案并判分。
- **正确反馈**：答对后显示“正确”提示，自动进入下一题。
- **错误重播**：答错后提示错误并自动重播当前题目。
- **切换关卡**：通过下拉菜单选择任意关卡。

## 5. 状态管理

`challenge.js` 中的 `data`：

```js
{
  // 当前关卡 1~10
  level: 1,
  // 下拉选项
  levelOptions: ['第 1 关', '第 2 关', ...],
  // 当前题目字符串，如 'A'
  currentQuestion: '',
  // 用户当前输入
  answer: '',
  // 当前关卡得分
  score: 0,
  // 目标分数
  targetScore: 50,
  // 游戏状态: idle / playing / answered / levelComplete
  gameStatus: 'idle',
  // 播放状态
  isPlaying: false,
  // 各关卡最高分（持久化）
  highScores: {},
  // 提示文本
  message: '',
  // WPM 设置
  wpm: 15
}
```

持久化使用 `wx.setStorageSync('cw_challenge_state', {...})`，记录当前关卡和各关最高分。

## 6. 音频实现

复用 `utils/cw.js` 已有能力：

```js
const { textToCode, playCode, activateAudio } = require('../../utils/cw.js')

async function playQuestion(text, wpm) {
  const code = textToCode(text) // 例如 'AB' → '.-/-...'
  await activateAudio()         // 必须由用户手势触发
  await playCode(code, wpm)
}
```

播放流程：
1. 生成题目文本 `currentQuestion`。
2. 点击“开始”后调用 `playQuestion(currentQuestion, wpm)`。
3. 第 1 关播放 2 遍：可在 `playCode` 完成后再次调用（中间加 500ms 间隔）。
4. 第 2~10 关播放 1 遍。
5. “回放”按钮重新播放当前题目。

## 7. 答案输入设计

使用自定义键盘作为答案输入方式。

- 键盘按标准电脑键盘布局排列，第一行为数字 0–9，下面是 QWERTY 字母区。
- 点击字符键，将对应字符追加到答案中。
- 答案长度达到当前题目长度后，不再响应字符输入。
- 保留“删除”键（⌫）用于删除最后一个字符。
- 提交答案通过底部“回答”按钮完成，键盘不再设确认键。
- 答案显示区仅作展示，不可直接编辑。

## 8. UI 布局（深色主题）

参考现有页面配色：背景 `#16213e`，导航 `#1a1a2e`，强调色 `#e94560`。

页面结构：

```
----------------------------------
标题：闯关模式
----------------------------------
关卡选择器：下拉菜单选择关卡
----------------------------------
状态区：当前关卡、得分/目标、最高分
----------------------------------
题目显示区：
  - 播放状态动画/图标
  - 回放按钮
----------------------------------
答案显示区：展示当前输入
----------------------------------
提示信息：A 正确 / 正确答案是 A
----------------------------------
自定义键盘：标准键盘布局（数字第一行） / 删除
----------------------------------
底部：开始 / 回答 / 回放 按钮
```

## 9. 需要新增/修改的文件

### 新增页面

```
miniprogram/pages/challenge/
├── challenge.js
├── challenge.wxml
├── challenge.wxss
└── challenge.json
```

### 修改文件

- `miniprogram/app.json`
  - 在 `pages` 数组中添加 `"pages/challenge/challenge"`。
- `miniprogram/pages/index/index.wxml`
  - 在模式菜单中新增“闯关模式”选项。
- `miniprogram/pages/index/index.js`
  - 在 `onModeSelect` 中新增跳转 `pages/challenge/challenge` 的分支。

### 无需修改

- `utils/cw.js`：已提供 `textToCode`、`playCode`、`activateAudio`，可直接复用。
- `utils/cloud.js`：闯关模式为本地游戏，无需云端交互。

## 10. 核心逻辑伪代码

```js
const { textToCode, playCode, activateAudio, DEFAULT_WPM } = require('../../utils/cw.js')

const LEVEL_CONFIG = Array.from({ length: 10 }, (_, i) => ({
  length: i + 1,
  plays: i === 0 ? 2 : 1,
  target: 50
}))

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
    level: 1,
    levelOptions: LEVEL_CONFIG.map((_, i) => `第 ${i + 1} 关`),
    currentQuestion: '',
    answer: '',
    score: 0,
    targetScore: LEVEL_CONFIG[0].target,
    gameStatus: 'idle',
    isPlaying: false,
    highScores: {},
    message: '',
    wpm: DEFAULT_WPM
  },

  loadState() {
    const saved = wx.getStorageSync('cw_challenge_state')
    if (saved) {
      const level = saved.level || 1
      this.setData({
        level,
        targetScore: LEVEL_CONFIG[level - 1].target,
        highScores: saved.highScores || {},
        wpm: saved.wpm || DEFAULT_WPM
      })
    }
  },

  saveState() {
    const { level, highScores, wpm } = this.data
    wx.setStorageSync('cw_challenge_state', { level, highScores, wpm })
  },

  onLevelChange(e) {
    const level = parseInt(e.detail.value) + 1
    this.setData({ level, score: 0, answer: '', currentQuestion: '', gameStatus: 'idle' })
    this.saveState()
  },

  onStart() {
    this.nextQuestion()
  },

  async nextQuestion() {
    const cfg = LEVEL_CONFIG[this.data.level - 1]
    const question = generateQuestion(cfg.length)
    this.setData({ currentQuestion: question, answer: '', gameStatus: 'playing', isPlaying: true })
    await this.playQuestion(question, cfg.plays)
    this.setData({ isPlaying: false })
  },

  async playQuestion(text, times) {
    await activateAudio()
    const code = textToCode(text)
    for (let i = 0; i < times; i++) {
      if (i > 0) await this.sleep(500)
      await playCode(code, this.data.wpm)
    }
  },

  onReplay() {
    if (!this.data.currentQuestion) return
    this.playQuestion(this.data.currentQuestion, 1)
  },

  onKeyInput(e) {
    const char = e.currentTarget.dataset.char
    if (!char) return
    if (this.data.answer.length >= this.data.currentQuestion.length) return
    this.setData({ answer: this.data.answer + char })
  },

  onDelete() {
    this.setData({ answer: this.data.answer.slice(0, -1) })
  },

  onConfirm() {
    const { currentQuestion, answer, score, level, highScores } = this.data
    if (answer !== currentQuestion) {
      this.setData({ message: `正确答案是 ${currentQuestion}`, gameStatus: 'answered' })
      setTimeout(() => this.nextQuestion(), 1500)
      return
    }

    const newScore = score + 1
    const newHighScores = { ...highScores, [level]: Math.max(highScores[level] || 0, newScore) }
    let message = `${currentQuestion} 正确`
    let gameStatus = 'playing'

    if (newScore >= LEVEL_CONFIG[level - 1].target) {
      message = `第 ${level} 关通关！`
      gameStatus = 'levelComplete'
    }

    this.setData({ score: newScore, highScores: newHighScores, message, gameStatus })
    this.saveState()

    if (gameStatus === 'playing') {
      setTimeout(() => this.nextQuestion(), 800)
    }
  },

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
  }
})
```

## 11. 可扩展点

1. **关卡配置外部化**：将 `LEVEL_CONFIG` 放到 `utils/config.js`，便于调整字符数、播放次数、目标分数。
2. **排行榜**：后续可将最高分到云端，展示好友/全局排行。
3. **难度选择**：在“闯关模式”内再分“简单/困难”，困难模式减少播放遍数或提高 WPM。
4. **字母 vs 数字开关**：允许用户只练习字母或只练习数字。
5. **错题本**：记录用户答错的题目，提供针对性复习。

## 12. 验收标准

- [ ] 主页面“模式”菜单出现“闯关模式”并跳转正常。
- [ ] 闯关页面可通过下拉菜单选择任意关卡。
- [ ] 点击“开始”后随机生成题目并按规则播放 CW 音频。
- [ ] “回放”可重新播放当前题目。
- [ ] 自定义键盘支持输入、删除。
- [ ] 答对加分并显示正确提示；自动进入下一题。
- [ ] 答错提示错误并自动重播当前题目。
- [ ] 退出页面后重新进入保留当前关卡和最高分。
- [ ] 界面风格与现有深色主题保持一致。
