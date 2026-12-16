<template>
  <view class="page">
    <image class="logo" src="/static/logo.png"></image>
    <text class="title">uni-app x demo</text>
    <text class="subtitle">unh + HBuilder V · 蒸汽模式</text>
    <view class="card">
      <text class="count">{{ count }}</text>
      <text class="count-label">点击次数</text>
    </view>
    <button class="button" @click="increment">点我 +1</button>
    <text class="tip">使用 pnpm dev 通过 HBuilder V CLI 启动</text>
  </view>
</template>

<script setup>
  const count = ref(0)

  function increment() {
    count.value++
  }
</script>

<style>
  .page {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 80px 24px 24px 24px;
  }

  .logo {
    width: 120px;
    height: 120px;
    margin-bottom: 24px;
  }

  .title {
    font-size: 28px;
    font-weight: bold;
    color: #1f2937;
  }

  .subtitle {
    margin-top: 8px;
    font-size: 14px;
    color: #6b7280;
  }

  .card {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 200px;
    margin-top: 32px;
    padding: 20px;
    background-color: #f3f4f6;
    border-radius: 12px;
  }

  .count {
    font-size: 40px;
    font-weight: bold;
    color: #2563eb;
  }

  .count-label {
    margin-top: 8px;
    font-size: 14px;
    color: #6b7280;
  }

  .button {
    margin-top: 24px;
  }

  .tip {
    margin-top: 32px;
    font-size: 12px;
    color: #9ca3af;
  }
</style>
