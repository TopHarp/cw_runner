---
name: challenge-mode-input-decision
description: 闯关模式使用自定义键盘而非原生 input
type: feedback
---

用户决定：闯关模式不使用原生 input，改用自定义键盘。

**Why:** 测试后发现原生 input 输入体验不好，自定义键盘更沉浸、更符合 CW 练习场景。

**How to apply:**
- 页面中使用 `<view>` 自定义键盘，包含 A–Z、0–9、删除、确认。
- 键盘按标准电脑键盘布局排列：第一行为数字 0–9，下面是 QWERTY 字母区。
- 点击字符键将字符追加到答案中，答案达到当前题目长度后不再响应输入。
- 删除键删除最后一个字符，确认键提交答案判分。
- 答案使用只读显示区展示当前输入。

相关设计文档：`docs/challenge_mode_design.md`。
